-- Email pipeline hardening:
--  1. Atomic claiming of email_queue rows (no double sends from overlapping runs) and a
--     sweep that retries rows stuck in 'sending', giving up after 3 attempts.
--  2. email_suppressions: addresses that must never be emailed again (unsubscribe,
--     hard bounce, complaint, manual), plus a lookup that also honours leads.do_not_contact.
--  3. Tighter email_queue RLS: users may only queue pending rows from their own sender
--     address, and may not move rows into sending/sent/failed.

-- 1. Queue claiming ------------------------------------------------------------------

ALTER TABLE public.email_queue ADD COLUMN IF NOT EXISTS claimed_at timestamptz;
ALTER TABLE public.email_queue ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_email_queue_sending_claimed
  ON public.email_queue (claimed_at) WHERE status = 'sending';

-- Returns rows stuck in 'sending' for over 15 minutes (a crashed or timed-out run) to
-- 'pending', or marks them 'failed' once they have been claimed 3 times.
CREATE OR REPLACE FUNCTION public.sweep_stale_email_queue()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _count integer;
BEGIN
  UPDATE public.email_queue
  SET status = CASE WHEN attempts >= 3 THEN 'failed' ELSE 'pending' END,
      error_message = CASE
        WHEN attempts >= 3 THEN 'Gave up after 3 attempts (send did not complete)'
        ELSE error_message
      END,
      claimed_at = NULL
  WHERE status = 'sending'
    AND coalesce(claimed_at, created_at) < now() - interval '15 minutes';
  GET DIAGNOSTICS _count = ROW_COUNT;
  RETURN _count;
END;
$$;

-- Atomically claims up to _limit due 'pending' rows for one worker. Concurrent callers
-- skip rows another caller has locked, so a row is only ever claimed by one run.
CREATE OR REPLACE FUNCTION public.claim_email_queue(_limit integer DEFAULT 50)
RETURNS SETOF public.email_queue
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.sweep_stale_email_queue();

  RETURN QUERY
  UPDATE public.email_queue q
  SET status = 'sending',
      claimed_at = now(),
      attempts = q.attempts + 1
  WHERE q.id IN (
    SELECT id
    FROM public.email_queue
    WHERE status = 'pending'
      AND scheduled_at <= now()
    ORDER BY scheduled_at, created_at
    LIMIT greatest(1, least(coalesce(_limit, 50), 500))
    FOR UPDATE SKIP LOCKED
  )
  RETURNING q.*;
END;
$$;

REVOKE ALL ON FUNCTION public.sweep_stale_email_queue() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_email_queue(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sweep_stale_email_queue() TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_email_queue(integer) TO service_role;

-- 2. Suppression list ----------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.email_suppressions (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  email text NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND email <> ''),
  reason text NOT NULL CHECK (reason IN ('unsubscribe', 'bounce', 'complaint', 'manual')),
  source text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.email_suppressions ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.email_suppressions TO authenticated;
GRANT ALL ON public.email_suppressions TO service_role;

-- Admins and managers can see the list. Only the service role (edge functions) writes;
-- it bypasses RLS, so no insert/update/delete policy is granted to app users.
DROP POLICY IF EXISTS "Admins and managers view email suppressions" ON public.email_suppressions;
CREATE POLICY "Admins and managers view email suppressions"
  ON public.email_suppressions FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));

CREATE INDEX IF NOT EXISTS idx_leads_do_not_contact_email
  ON public.leads (lower(btrim(email))) WHERE do_not_contact = true;

-- Which of the given addresses must not be emailed: suppressed, or belonging to a lead
-- marked do_not_contact. Returns the matches lower-cased and trimmed.
CREATE OR REPLACE FUNCTION public.email_blocked_addresses(_emails text[])
RETURNS SETOF text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT e.addr
  FROM (SELECT lower(btrim(x)) AS addr FROM unnest(_emails) AS x) e
  WHERE e.addr <> ''
    AND (
      EXISTS (SELECT 1 FROM public.email_suppressions s WHERE s.email = e.addr)
      OR EXISTS (
        SELECT 1 FROM public.leads l
        WHERE l.do_not_contact = true AND lower(btrim(l.email)) = e.addr
      )
    )
$$;

REVOKE ALL ON FUNCTION public.email_blocked_addresses(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_blocked_addresses(text[]) TO service_role;

-- 3. email_queue RLS -----------------------------------------------------------------

-- True if _from is an address the user may queue mail from: their own profile
-- sender_email, or noreply. process-email-queue still forces the real sender itself.
CREATE OR REPLACE FUNCTION public.email_queue_sender_allowed(_user_id uuid, _from text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT lower(btrim(coalesce(_from, ''))) = 'noreply@imperialtrust.ae'
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = _user_id
        AND p.sender_email IS NOT NULL
        AND lower(btrim(p.sender_email)) = lower(btrim(coalesce(_from, '')))
    )
$$;

REVOKE ALL ON FUNCTION public.email_queue_sender_allowed(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.email_queue_sender_allowed(uuid, text) TO authenticated, service_role;

DROP POLICY IF EXISTS "Users can create queue items" ON public.email_queue;
CREATE POLICY "Users can create queue items"
  ON public.email_queue FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND status = 'pending'
    AND attempts = 0
    AND claimed_at IS NULL
    AND sent_at IS NULL
    AND resend_message_id IS NULL
    AND public.email_queue_sender_allowed(auth.uid(), from_address)
    AND (
      campaign_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.email_campaigns c
        WHERE c.id = campaign_id AND c.created_by = auth.uid()
      )
    )
  );

-- Users may edit or cancel their own rows only while they are still pending, and may
-- not move them into sending/sent/failed (only the queue worker does that).
DROP POLICY IF EXISTS "Users can update their queue items" ON public.email_queue;
CREATE POLICY "Users can update their queue items"
  ON public.email_queue FOR UPDATE TO authenticated
  USING ((created_by = auth.uid() OR is_admin(auth.uid())) AND status = 'pending')
  WITH CHECK (
    (created_by = auth.uid() OR is_admin(auth.uid()))
    AND status IN ('pending', 'cancelled')
    AND public.email_queue_sender_allowed(created_by, from_address)
  );

-- 4. Failed direct sends are recorded with the provider's error -----------------------

ALTER TABLE public.emails ADD COLUMN IF NOT EXISTS error_message text;
