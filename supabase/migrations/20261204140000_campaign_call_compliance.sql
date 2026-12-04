-- AI Calling compliance and reliability (used by the process-campaign-calls edge function).
--
-- 1. call_campaigns.consent_confirmed: campaigns whose purpose cold-calls property owners
--    (find_property, get_listing) cannot be set to running until someone confirms consent.
-- 2. campaign_call_attempts.phone_normalized + claim_campaign_contact(): per-number attempt caps
--    across ALL campaigns (1 per rolling 24h, 2 per rolling 7 days), checked atomically at claim time.
-- 3. job_locks + acquire_job_lock() / release_job_lock(): stops the every-minute job from overlapping itself.

-- ---------- 1. Consent gate for cold-call purposes ----------
ALTER TABLE public.call_campaigns
  ADD COLUMN IF NOT EXISTS consent_confirmed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS consent_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS consent_confirmed_by uuid;

COMMENT ON COLUMN public.call_campaigns.consent_confirmed IS
  'Must be true before a find_property / get_listing campaign (cold calls to property owners) can run: the contacts have a lawful basis to be called.';

CREATE OR REPLACE FUNCTION public.enforce_campaign_consent()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.consent_confirmed AND (TG_OP = 'INSERT' OR NOT OLD.consent_confirmed) THEN
    NEW.consent_confirmed_at := now();
    NEW.consent_confirmed_by := auth.uid();
  ELSIF NOT NEW.consent_confirmed THEN
    NEW.consent_confirmed_at := NULL;
    NEW.consent_confirmed_by := NULL;
  END IF;

  IF NEW.status = 'running'
     AND NEW.purpose IN ('find_property', 'get_listing')
     AND NOT NEW.consent_confirmed THEN
    RAISE EXCEPTION 'This campaign calls property owners (%). Confirm that the contacts consented to be called before starting it.', NEW.purpose
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_campaign_consent ON public.call_campaigns;
CREATE TRIGGER enforce_campaign_consent
  BEFORE INSERT OR UPDATE OF status, purpose, consent_confirmed ON public.call_campaigns
  FOR EACH ROW EXECUTE FUNCTION public.enforce_campaign_consent();

-- ---------- 2. Per-number attempt caps across campaigns ----------
-- The number actually dialled (digits only, like campaign_contacts.phone_normalized). A contact's
-- number can change (fallback to a secondary number), so it is stored on each attempt.
ALTER TABLE public.campaign_call_attempts ADD COLUMN IF NOT EXISTS phone_normalized text;

UPDATE public.campaign_call_attempts a
SET phone_normalized = NULLIF(regexp_replace(i.metadata->>'to_number', '[^0-9]', '', 'g'), '')
FROM public.ai_channel_interactions i
WHERE a.phone_normalized IS NULL AND i.id = a.interaction_id;

UPDATE public.campaign_call_attempts a
SET phone_normalized = c.phone_normalized
FROM public.campaign_contacts c
WHERE a.phone_normalized IS NULL AND c.id = a.contact_id;

CREATE INDEX IF NOT EXISTS campaign_call_attempts_phone_started_idx
  ON public.campaign_call_attempts (phone_normalized, started_at DESC);
CREATE INDEX IF NOT EXISTS campaign_contacts_phone_normalized_idx
  ON public.campaign_contacts (phone_normalized);

-- Claims a pending contact for dialling, or says why not:
--   'claimed'      status -> calling, attempts + 1
--   'not_pending'  someone else claimed it, or it is no longer pending
--   'number_busy'  the same number is being dialled right now by another campaign
--   'cap_day'      the number was called in the last 24 hours (any campaign)
--   'cap_week'     the number was called _max_per_week times in the last 7 days (any campaign)
-- Attempts that never rang (refused by Twilio before dialling) do not count.
CREATE OR REPLACE FUNCTION public.claim_campaign_contact(
  _contact_id uuid,
  _enforce_caps boolean DEFAULT true,
  _max_per_day integer DEFAULT 1,
  _max_per_week integer DEFAULT 2
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _phone text;
  _day integer;
  _week integer;
BEGIN
  SELECT phone_normalized INTO _phone
  FROM campaign_contacts
  WHERE id = _contact_id AND status = 'pending'
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'not_pending';
  END IF;

  -- Serialise claims for the same number (across campaigns) until this transaction ends.
  PERFORM pg_advisory_xact_lock(hashtext('campaign_phone:' || _phone));

  IF EXISTS (
    SELECT 1 FROM campaign_contacts
    WHERE phone_normalized = _phone AND id <> _contact_id AND status = 'calling'
      AND last_attempt_at > now() - interval '30 minutes'
  ) OR EXISTS (
    SELECT 1 FROM campaign_call_attempts
    WHERE phone_normalized = _phone AND state IN ('in_progress', 'finalizing')
  ) THEN
    RETURN 'number_busy';
  END IF;

  IF _enforce_caps THEN
    SELECT
      count(*) FILTER (WHERE started_at > now() - interval '24 hours'),
      count(*)
    INTO _day, _week
    FROM campaign_call_attempts
    WHERE phone_normalized = _phone
      AND started_at > now() - interval '7 days'
      AND coalesce(outcome, '') NOT IN ('skipped_country', 'could_not_dial', 'failed_to_start');
    IF _day >= _max_per_day THEN
      RETURN 'cap_day';
    END IF;
    IF _week >= _max_per_week THEN
      RETURN 'cap_week';
    END IF;
  END IF;

  UPDATE campaign_contacts
  SET status = 'calling', attempts = attempts + 1, last_attempt_at = now(),
      duplicate_approved = false, redial_requested = false
  WHERE id = _contact_id;
  RETURN 'claimed';
END;
$$;

REVOKE ALL ON FUNCTION public.claim_campaign_contact(uuid, boolean, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_campaign_contact(uuid, boolean, integer, integer) TO service_role;

-- ---------- 3. Non-overlapping scheduled job runs ----------
-- A lease rather than a session advisory lock: edge functions reach Postgres through PostgREST's
-- connection pool, so a session lock taken in one RPC could be held by a pooled connection and
-- never released by a later RPC. The lease is released explicitly, and expires on its own if
-- the function is killed (edge functions are stopped well before the lease runs out).
CREATE TABLE IF NOT EXISTS public.job_locks (
  name text PRIMARY KEY,
  holder uuid NOT NULL,
  locked_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz NOT NULL
);
GRANT SELECT ON public.job_locks TO authenticated;
GRANT ALL ON public.job_locks TO service_role;
ALTER TABLE public.job_locks ENABLE ROW LEVEL SECURITY;
-- Written only by acquire_job_lock() / release_job_lock(); admins may read it.
CREATE POLICY "Admins view job locks" ON public.job_locks FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Returns a holder token if the lock was free (or its lease expired), NULL if another run holds it.
CREATE OR REPLACE FUNCTION public.acquire_job_lock(_name text, _lease_seconds integer DEFAULT 600)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _holder uuid := gen_random_uuid();
  _got uuid;
BEGIN
  -- Two runs starting at the same instant: only one gets past here.
  IF NOT pg_try_advisory_xact_lock(hashtext('job_lock:' || _name)) THEN
    RETURN NULL;
  END IF;
  INSERT INTO job_locks AS j (name, holder, locked_at, locked_until)
  VALUES (_name, _holder, now(), now() + make_interval(secs => greatest(_lease_seconds, 30)))
  ON CONFLICT (name) DO UPDATE
    SET holder = EXCLUDED.holder, locked_at = EXCLUDED.locked_at, locked_until = EXCLUDED.locked_until
    WHERE j.locked_until < now()
  RETURNING holder INTO _got;
  RETURN _got;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_job_lock(_name text, _holder uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH d AS (DELETE FROM job_locks WHERE name = _name AND holder = _holder RETURNING 1)
  SELECT EXISTS (SELECT 1 FROM d);
$$;

REVOKE ALL ON FUNCTION public.acquire_job_lock(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_job_lock(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.acquire_job_lock(text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_job_lock(text, uuid) TO service_role;
