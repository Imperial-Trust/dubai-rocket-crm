-- Admin-editable calling policy for outbound AI calls (campaigns and single lead calls).
--
-- Every calling rule that used to be hard-coded (calling window, weekdays, blocked periods and dates,
-- time zones, per-number caps, consent purposes, recording, disclosure wording, objection handling,
-- retention, staff bypass) now lives in the single row of public.calling_policy. Admins can update it,
-- managers can read it, and every change is kept in public.calling_policy_history.
--
-- Read by: process-campaign-calls, twilio-ai-call, openai-sip-webhook, openai-realtime-session
-- (via _shared/calling-policy.ts) and by claim_campaign_contact(), claim_manual_call() and
-- enforce_campaign_consent() below.

-- ---------- Table ----------
CREATE TABLE public.calling_policy (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  call_window_start time NOT NULL DEFAULT '09:00',
  call_window_end time NOT NULL DEFAULT '18:00', -- exclusive
  use_destination_time_zone boolean NOT NULL DEFAULT true, -- false = always use default_time_zone
  default_time_zone text NOT NULL DEFAULT 'Asia/Dubai',
  time_zone_overrides jsonb NOT NULL DEFAULT '{}', -- {"44": "Europe/London"}: calling code -> IANA zone
  allowed_weekdays smallint[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}', -- 0 = Sunday, destination local time
  blocked_periods jsonb NOT NULL DEFAULT
    '[{"label":"Friday prayer","weekdays":[5],"start":"11:30","end":"14:00","country_codes":["971"]}]',
  blocked_dates date[] NOT NULL DEFAULT '{}', -- public holidays, read in default_time_zone
  max_attempts_per_day integer DEFAULT 1, -- NULL = no limit
  max_attempts_per_week integer DEFAULT 2, -- NULL = no limit
  cap_period text NOT NULL DEFAULT 'rolling' CHECK (cap_period IN ('rolling', 'calendar')),
  consent_required_purposes text[] NOT NULL DEFAULT '{find_property,get_listing}',
  recording_enabled boolean NOT NULL DEFAULT true,
  disclosure_text text NOT NULL DEFAULT 'This is Adam, an AI assistant calling from Imperial Trust dot A E. This call is recorded.',
  objection_action text NOT NULL DEFAULT 'end_and_do_not_contact'
    CHECK (objection_action IN ('end_and_do_not_contact', 'end_call_only')),
  delete_recording_on_objection boolean NOT NULL DEFAULT true,
  recording_retention_days integer NOT NULL DEFAULT 4,
  staff_numbers_bypass boolean NOT NULL DEFAULT true, -- staff numbers skip the window and caps
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  CONSTRAINT calling_policy_window_check CHECK (call_window_start < call_window_end),
  CONSTRAINT calling_policy_day_cap_check CHECK (max_attempts_per_day IS NULL OR max_attempts_per_day BETWEEN 0 AND 50),
  CONSTRAINT calling_policy_week_cap_check CHECK (max_attempts_per_week IS NULL OR max_attempts_per_week BETWEEN 0 AND 50),
  CONSTRAINT calling_policy_retention_check CHECK (recording_retention_days BETWEEN 0 AND 365),
  CONSTRAINT calling_policy_weekdays_check CHECK (allowed_weekdays <@ '{0,1,2,3,4,5,6}'::smallint[]),
  CONSTRAINT calling_policy_overrides_check CHECK (jsonb_typeof(time_zone_overrides) = 'object'),
  CONSTRAINT calling_policy_periods_check CHECK (jsonb_typeof(blocked_periods) = 'array'),
  CONSTRAINT calling_policy_disclosure_check CHECK (length(btrim(disclosure_text)) BETWEEN 10 AND 600)
);

COMMENT ON TABLE public.calling_policy IS 'Single-row, admin-editable rules for outbound AI calls. History in calling_policy_history.';
COMMENT ON COLUMN public.calling_policy.blocked_periods IS
  'Array of {label, weekdays (0=Sun, empty=every day), start "HH:MM", end "HH:MM" (exclusive), country_codes (empty=all numbers)}, in the number''s local time.';
COMMENT ON COLUMN public.calling_policy.cap_period IS
  'rolling = last 24 hours / last 7 days; calendar = today / this week (Monday start) in default_time_zone.';

INSERT INTO public.calling_policy (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ---------- Validation (time zones, blocked periods) ----------
CREATE OR REPLACE FUNCTION public.validate_calling_policy()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_catalog
AS $$
DECLARE
  _k text;
  _v jsonb;
  _p jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW.default_time_zone) THEN
    RAISE EXCEPTION 'Unknown time zone "%" in default_time_zone', NEW.default_time_zone USING ERRCODE = 'check_violation';
  END IF;

  FOR _k, _v IN SELECT key, value FROM jsonb_each(NEW.time_zone_overrides) LOOP
    IF _k !~ '^[0-9]{1,4}$' THEN
      RAISE EXCEPTION 'time_zone_overrides: "%" is not a country calling code (1-4 digits, no +)', _k USING ERRCODE = 'check_violation';
    END IF;
    IF jsonb_typeof(_v) <> 'string' OR NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = _v #>> '{}') THEN
      RAISE EXCEPTION 'time_zone_overrides: unknown time zone % for code %', _v, _k USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;

  FOR _p IN SELECT value FROM jsonb_array_elements(NEW.blocked_periods) LOOP
    IF jsonb_typeof(_p) <> 'object'
       OR coalesce(_p->>'start', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       OR coalesce(_p->>'end', '') !~ '^([01][0-9]|2[0-4]):[0-5][0-9]$'
       OR (_p->>'start') >= (_p->>'end') THEN
      RAISE EXCEPTION 'blocked_periods: each entry needs "start" < "end" as HH:MM (got %)', _p USING ERRCODE = 'check_violation';
    END IF;
    IF _p ? 'weekdays' AND (jsonb_typeof(_p->'weekdays') <> 'array' OR EXISTS (
         SELECT 1 FROM jsonb_array_elements(_p->'weekdays') d
         WHERE jsonb_typeof(d) <> 'number' OR (d #>> '{}')::numeric NOT IN (0, 1, 2, 3, 4, 5, 6))) THEN
      RAISE EXCEPTION 'blocked_periods: weekdays must be numbers 0-6 (got %)', _p->'weekdays' USING ERRCODE = 'check_violation';
    END IF;
    IF _p ? 'country_codes' AND (jsonb_typeof(_p->'country_codes') <> 'array' OR EXISTS (
         SELECT 1 FROM jsonb_array_elements(_p->'country_codes') c
         WHERE jsonb_typeof(c) <> 'string' OR (c #>> '{}') !~ '^[0-9]{1,4}$')) THEN
      RAISE EXCEPTION 'blocked_periods: country_codes must be calling codes like "971" (got %)', _p->'country_codes' USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE TRIGGER validate_calling_policy
  BEFORE INSERT OR UPDATE ON public.calling_policy
  FOR EACH ROW EXECUTE FUNCTION public.validate_calling_policy();

CREATE OR REPLACE FUNCTION public.stamp_calling_policy()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

CREATE TRIGGER stamp_calling_policy
  BEFORE UPDATE ON public.calling_policy
  FOR EACH ROW EXECUTE FUNCTION public.stamp_calling_policy();

-- ---------- Access ----------
REVOKE ALL ON public.calling_policy FROM anon, authenticated;
GRANT SELECT, UPDATE ON public.calling_policy TO authenticated;
GRANT ALL ON public.calling_policy TO service_role;
ALTER TABLE public.calling_policy ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins and managers view calling policy" ON public.calling_policy FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));
CREATE POLICY "Admins update calling policy" ON public.calling_policy FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
-- No INSERT or DELETE policies: the single row is created here and never removed.

-- ---------- History ----------
CREATE TABLE public.calling_policy_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  changed_at timestamptz NOT NULL DEFAULT now(),
  changed_by uuid,
  old_row jsonb NOT NULL,
  new_row jsonb NOT NULL
);
CREATE INDEX calling_policy_history_changed_at_idx ON public.calling_policy_history (changed_at DESC);
REVOKE ALL ON public.calling_policy_history FROM anon, authenticated;
GRANT SELECT ON public.calling_policy_history TO authenticated;
GRANT ALL ON public.calling_policy_history TO service_role;
ALTER TABLE public.calling_policy_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins and managers view calling policy history" ON public.calling_policy_history FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));
-- Written only by the trigger below (security definer).

CREATE OR REPLACE FUNCTION public.log_calling_policy_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO calling_policy_history (changed_by, old_row, new_row)
  VALUES (auth.uid(), to_jsonb(OLD), to_jsonb(NEW));
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.log_calling_policy_change() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER log_calling_policy_change
  AFTER UPDATE ON public.calling_policy
  FOR EACH ROW EXECUTE FUNCTION public.log_calling_policy_change();

-- ---------- Per-number caps, read from the policy ----------
-- Single AI lead calls (twilio-ai-call, ElevenLabs) are counted too. They have no campaign attempt
-- row, so they are matched by the number stored on their ai_channel_interactions row.
CREATE INDEX IF NOT EXISTS ai_channel_interactions_manual_call_phone_idx
  ON public.ai_channel_interactions ((regexp_replace(coalesce(metadata->>'to_number', ''), '[^0-9]', '', 'g')), created_at DESC)
  WHERE channel = 'voice' AND direction = 'outbound' AND ai_model = 'elevenlabs-twilio';

-- 'ok' | 'number_busy' | 'cap_day' | 'cap_week' for a number (digits only), using calling_policy.
-- _exclude_contact: the campaign contact being claimed (its own 'calling' state is not "busy").
CREATE OR REPLACE FUNCTION public.calling_number_status(_phone text, _enforce_caps boolean DEFAULT true, _exclude_contact uuid DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _day_cap integer := 1;
  _week_cap integer := 2;
  _period text := 'rolling';
  _tz text := 'Asia/Dubai';
  _local timestamp;
  _day_start timestamptz;
  _week_start timestamptz;
  _day integer;
  _week integer;
BEGIN
  SELECT max_attempts_per_day, max_attempts_per_week, cap_period, default_time_zone
    INTO _day_cap, _week_cap, _period, _tz
  FROM calling_policy WHERE id = 1;
  IF NOT FOUND THEN -- row missing: fall back to the defaults
    _day_cap := 1; _week_cap := 2; _period := 'rolling'; _tz := 'Asia/Dubai';
  END IF;

  IF EXISTS (
    SELECT 1 FROM campaign_contacts
    WHERE phone_normalized = _phone AND id IS DISTINCT FROM _exclude_contact AND status = 'calling'
      AND last_attempt_at > now() - interval '30 minutes'
  ) OR EXISTS (
    SELECT 1 FROM campaign_call_attempts
    WHERE phone_normalized = _phone AND state IN ('in_progress', 'finalizing')
  ) OR EXISTS (
    SELECT 1 FROM ai_channel_interactions
    WHERE channel = 'voice' AND direction = 'outbound' AND ai_model = 'elevenlabs-twilio'
      AND regexp_replace(coalesce(metadata->>'to_number', ''), '[^0-9]', '', 'g') = _phone
      AND status IN ('pending', 'in_progress', 'ringing') AND created_at > now() - interval '30 minutes'
  ) THEN
    RETURN 'number_busy';
  END IF;

  IF NOT _enforce_caps OR (_day_cap IS NULL AND _week_cap IS NULL) THEN
    RETURN 'ok';
  END IF;

  IF _period = 'calendar' THEN
    _local := now() AT TIME ZONE _tz;
    _day_start := date_trunc('day', _local) AT TIME ZONE _tz;
    _week_start := date_trunc('week', _local) AT TIME ZONE _tz; -- ISO week: Monday
  ELSE
    _day_start := now() - interval '24 hours';
    _week_start := now() - interval '7 days';
  END IF;

  WITH calls AS (
    SELECT started_at AS at FROM campaign_call_attempts
    WHERE phone_normalized = _phone AND started_at >= least(_day_start, _week_start)
      AND coalesce(outcome, '') NOT IN ('skipped_country', 'could_not_dial', 'failed_to_start')
    UNION ALL
    SELECT created_at FROM ai_channel_interactions
    WHERE channel = 'voice' AND direction = 'outbound' AND ai_model = 'elevenlabs-twilio'
      AND regexp_replace(coalesce(metadata->>'to_number', ''), '[^0-9]', '', 'g') = _phone
      AND created_at >= least(_day_start, _week_start) AND status <> 'failed'
  )
  SELECT count(*) FILTER (WHERE at >= _day_start), count(*) FILTER (WHERE at >= _week_start)
    INTO _day, _week FROM calls;

  IF _day_cap IS NOT NULL AND _day >= _day_cap THEN
    RETURN 'cap_day';
  END IF;
  IF _week_cap IS NOT NULL AND _week >= _week_cap THEN
    RETURN 'cap_week';
  END IF;
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.calling_number_status(text, boolean, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.calling_number_status(text, boolean, uuid) TO service_role;

-- Replaces the version from 20261204140000: callers can no longer pass their own limits.
DROP FUNCTION IF EXISTS public.claim_campaign_contact(uuid, boolean, integer, integer);

-- 'claimed' | 'not_pending' | 'number_busy' | 'cap_day' | 'cap_week'.
-- _enforce_caps = false only for staff test numbers (when calling_policy.staff_numbers_bypass).
CREATE OR REPLACE FUNCTION public.claim_campaign_contact(_contact_id uuid, _enforce_caps boolean DEFAULT true)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _phone text;
  _status text;
BEGIN
  SELECT phone_normalized INTO _phone
  FROM campaign_contacts
  WHERE id = _contact_id AND status = 'pending'
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'not_pending';
  END IF;

  -- Serialise claims for the same number (campaigns and single calls) until this transaction ends.
  PERFORM pg_advisory_xact_lock(hashtext('campaign_phone:' || _phone));

  _status := calling_number_status(_phone, _enforce_caps, _contact_id);
  IF _status <> 'ok' THEN
    RETURN _status;
  END IF;

  UPDATE campaign_contacts
  SET status = 'calling', attempts = attempts + 1, last_attempt_at = now(),
      duplicate_approved = false, redial_requested = false
  WHERE id = _contact_id;
  RETURN 'claimed';
END;
$$;
REVOKE ALL ON FUNCTION public.claim_campaign_contact(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_campaign_contact(uuid, boolean) TO service_role;

-- Single AI call to a lead (twilio-ai-call): checks the caps and creates the pending interaction in
-- one transaction, so two quick clicks can't both dial. Returns {"result": ..., "interaction_id": ...}.
CREATE OR REPLACE FUNCTION public.claim_manual_call(_lead_id uuid, _to_number text, _lead_name text DEFAULT NULL, _enforce_caps boolean DEFAULT true)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _phone text := regexp_replace(coalesce(_to_number, ''), '[^0-9]', '', 'g');
  _status text;
  _id uuid;
BEGIN
  IF length(_phone) < 7 THEN
    RETURN jsonb_build_object('result', 'invalid_number');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('campaign_phone:' || _phone));
  _status := calling_number_status(_phone, _enforce_caps, NULL);
  IF _status <> 'ok' THEN
    RETURN jsonb_build_object('result', _status);
  END IF;
  INSERT INTO ai_channel_interactions (lead_id, channel, direction, status, ai_model, metadata)
  VALUES (_lead_id, 'voice', 'outbound', 'pending', 'elevenlabs-twilio',
          jsonb_build_object('to_number', _to_number, 'lead_name', _lead_name))
  RETURNING id INTO _id;
  RETURN jsonb_build_object('result', 'claimed', 'interaction_id', _id);
END;
$$;
REVOKE ALL ON FUNCTION public.claim_manual_call(uuid, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_manual_call(uuid, text, text, boolean) TO service_role;

-- ---------- Consent gate, purposes read from the policy ----------
-- Security definer so it can read calling_policy (admin/manager-only under RLS) when an agent
-- starts a campaign. auth.uid() still reads the caller's JWT.
CREATE OR REPLACE FUNCTION public.enforce_campaign_consent()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _purposes text[];
BEGIN
  IF NEW.consent_confirmed AND (TG_OP = 'INSERT' OR NOT OLD.consent_confirmed) THEN
    NEW.consent_confirmed_at := now();
    NEW.consent_confirmed_by := auth.uid();
  ELSIF NOT NEW.consent_confirmed THEN
    NEW.consent_confirmed_at := NULL;
    NEW.consent_confirmed_by := NULL;
  END IF;

  SELECT consent_required_purposes INTO _purposes FROM calling_policy WHERE id = 1;
  IF NOT FOUND THEN
    _purposes := ARRAY['find_property', 'get_listing'];
  END IF;

  IF NEW.status = 'running' AND NEW.purpose = ANY (_purposes) AND NOT NEW.consent_confirmed THEN
    RAISE EXCEPTION 'This campaign''s purpose (%) needs consent. Confirm that the contacts consented to be called before starting it.', NEW.purpose
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_campaign_consent() FROM PUBLIC, anon, authenticated;
