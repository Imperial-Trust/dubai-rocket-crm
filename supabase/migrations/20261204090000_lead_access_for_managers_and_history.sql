-- Lead access: managers see every lead, agents see the full history of their own leads,
-- and users can no longer change the profile fields that control sending and sign-in.

-- 1. Admins and managers are "privileged": they can work every lead.
CREATE OR REPLACE FUNCTION public.is_privileged(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role IN ('admin', 'manager')
  )
$$;

CREATE OR REPLACE FUNCTION public.can_access_lead(_lead_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.leads
    WHERE id = _lead_id
      AND (assigned_to = _user_id OR created_by = _user_id)
  ) OR public.is_privileged(_user_id)
$$;

-- 2. Leads: managers read and update every lead; deleting stays admin-only.
DROP POLICY IF EXISTS "Users can view assigned leads or admins see all" ON public.leads;
CREATE POLICY "Users can view assigned leads or admins see all"
  ON public.leads FOR SELECT
  USING (assigned_to = auth.uid() OR created_by = auth.uid() OR public.is_privileged(auth.uid()));

DROP POLICY IF EXISTS "Users can update their assigned leads" ON public.leads;
CREATE POLICY "Users can update their assigned leads"
  ON public.leads FOR UPDATE
  USING (assigned_to = auth.uid() OR created_by = auth.uid() OR public.is_privileged(auth.uid()));

-- 3. Activities and callbacks: everyone who can work the lead sees its whole history,
--    including entries written by the AI, webhooks and previous owners.
DROP POLICY IF EXISTS "Users can view activities" ON public.activities;
CREATE POLICY "Users can view activities"
  ON public.activities FOR SELECT
  USING (created_by = auth.uid() OR public.can_access_lead(lead_id, auth.uid()));

DROP POLICY IF EXISTS "Users can create activities" ON public.activities;
CREATE POLICY "Users can create activities"
  ON public.activities FOR INSERT
  WITH CHECK (created_by = auth.uid() AND public.can_access_lead(lead_id, auth.uid()));

DROP POLICY IF EXISTS "Users can view callbacks" ON public.callbacks;
CREATE POLICY "Users can view callbacks"
  ON public.callbacks FOR SELECT
  USING (created_by = auth.uid() OR public.can_access_lead(lead_id, auth.uid()));

DROP POLICY IF EXISTS "Users can create callbacks" ON public.callbacks;
CREATE POLICY "Users can create callbacks"
  ON public.callbacks FOR INSERT
  WITH CHECK (created_by = auth.uid() AND public.can_access_lead(lead_id, auth.uid()));

-- 4. Emails: visible to whoever can work the lead; a user can only record an email
--    they sent, on a lead they can work (or with no lead).
DROP POLICY IF EXISTS "Users can view emails for accessible leads or sent by them" ON public.emails;
CREATE POLICY "Users can view emails for accessible leads or sent by them"
  ON public.emails FOR SELECT
  USING (
    sent_by = auth.uid()
    OR public.is_privileged(auth.uid())
    OR (lead_id IS NOT NULL AND public.can_access_lead(lead_id, auth.uid()))
  );

DROP POLICY IF EXISTS "Users can insert emails" ON public.emails;
CREATE POLICY "Users can insert emails"
  ON public.emails FOR INSERT
  WITH CHECK (
    public.is_admin(auth.uid())
    OR (sent_by = auth.uid() AND (lead_id IS NULL OR public.can_access_lead(lead_id, auth.uid())))
  );

DROP POLICY IF EXISTS "Users can delete their emails" ON public.emails;
CREATE POLICY "Users can delete their emails"
  ON public.emails FOR DELETE
  USING (public.is_admin(auth.uid()) OR sent_by = auth.uid());

-- 5. Meetings: visible to whoever can work the lead; only created on leads you can work.
DROP POLICY IF EXISTS "Users can view meetings for accessible leads" ON public.meetings;
CREATE POLICY "Users can view meetings for accessible leads"
  ON public.meetings FOR SELECT
  USING (created_by = auth.uid() OR public.can_access_lead(lead_id, auth.uid()));

DROP POLICY IF EXISTS "Users can insert meetings" ON public.meetings;
CREATE POLICY "Users can insert meetings"
  ON public.meetings FOR INSERT
  WITH CHECK (auth.uid() = created_by AND public.can_access_lead(lead_id, auth.uid()));

-- 6. Profiles: users keep editing their own name, phone, language, department, voice,
--    signature and Telegram id, but only an admin (or the service role) may change the
--    sending address, sign-in email, personal email or active flag. The forced
--    password-change flag can only be cleared by the user, never set back by them.
CREATE OR REPLACE FUNCTION public.protect_profile_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Service role and SQL run without a signed-in user: allow.
  IF auth.uid() IS NULL OR public.is_admin(auth.uid()) THEN
    RETURN NEW;
  END IF;

  IF NEW.sender_email IS DISTINCT FROM OLD.sender_email
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.personal_email IS DISTINCT FROM OLD.personal_email
     OR NEW.is_active IS DISTINCT FROM OLD.is_active
     OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Only an admin can change this profile field'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.temp_password_set IS TRUE AND OLD.temp_password_set IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Only an admin can require a password change'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_profile_fields ON public.profiles;
CREATE TRIGGER protect_profile_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_fields();

-- 7. Rate limiting for the public password-reset endpoint (written by the service role only).
CREATE TABLE IF NOT EXISTS public.password_reset_requests (
  id bigserial PRIMARY KEY,
  email text NOT NULL,
  ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS password_reset_requests_email_idx ON public.password_reset_requests (lower(email), created_at DESC);
CREATE INDEX IF NOT EXISTS password_reset_requests_ip_idx ON public.password_reset_requests (ip, created_at DESC);
ALTER TABLE public.password_reset_requests ENABLE ROW LEVEL SECURITY;
-- No policies: only the service role (which bypasses RLS) reads or writes it.
