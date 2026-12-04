-- Inbound lead routing: round-robin assignment to agents, Meta lead dedupe,
-- and WhatsApp inbound message dedupe.

-- 1. Meta lead ads: one CRM lead per Meta leadgen_id, so webhook retries don't duplicate.
--    A plain (non-partial) unique index, so PostgREST can upsert ON CONFLICT (meta_leadgen_id);
--    NULLs (leads from other sources) never conflict.
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS meta_leadgen_id text;
CREATE UNIQUE INDEX IF NOT EXISTS leads_meta_leadgen_id_key ON public.leads (meta_leadgen_id);

-- 2. Round-robin state: when each agent last received an automatically assigned lead.
CREATE TABLE IF NOT EXISTS public.lead_round_robin (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  last_assigned_at timestamptz NOT NULL
);

ALTER TABLE public.lead_round_robin ENABLE ROW LEVEL SECURITY;

-- Written only by next_round_robin_agent() (security definer); admins may read it.
CREATE POLICY "Admins can view lead round robin"
  ON public.lead_round_robin FOR SELECT
  TO authenticated
  USING (public.is_admin(auth.uid()));

-- Seed from current data so existing agents don't all get the next leads in a burst.
INSERT INTO public.lead_round_robin (user_id, last_assigned_at)
SELECT l.assigned_to, max(l.created_at)
FROM public.leads l
JOIN public.user_roles ur ON ur.user_id = l.assigned_to AND ur.role = 'agent'
GROUP BY l.assigned_to
ON CONFLICT (user_id) DO NOTHING;

-- Picks the active agent whose last automatic assignment is oldest (never-assigned first),
-- records the assignment, and returns the agent's user id. NULL when there are no active agents.
CREATE OR REPLACE FUNCTION public.next_round_robin_agent()
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _agent uuid;
BEGIN
  -- Serialize concurrent webhook calls so two leads don't go to the same agent.
  PERFORM pg_advisory_xact_lock(hashtext('public.next_round_robin_agent'));

  SELECT ur.user_id INTO _agent
  FROM public.user_roles ur
  JOIN public.profiles p ON p.id = ur.user_id
  LEFT JOIN public.lead_round_robin rr ON rr.user_id = ur.user_id
  WHERE ur.role = 'agent'
    AND p.is_active
  ORDER BY rr.last_assigned_at ASC NULLS FIRST, ur.created_at ASC, ur.user_id ASC
  LIMIT 1;

  IF _agent IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.lead_round_robin (user_id, last_assigned_at)
  VALUES (_agent, clock_timestamp())
  ON CONFLICT (user_id) DO UPDATE SET last_assigned_at = EXCLUDED.last_assigned_at;

  RETURN _agent;
END;
$$;

REVOKE ALL ON FUNCTION public.next_round_robin_agent() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.next_round_robin_agent() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.next_round_robin_agent() TO service_role;

-- 3. WhatsApp inbound dedupe: Meta retries a webhook until it gets a 200, so each
--    message id is claimed once before any reply is sent.
CREATE TABLE IF NOT EXISTS public.whatsapp_inbound_messages (
  message_id text PRIMARY KEY,
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.whatsapp_inbound_messages ENABLE ROW LEVEL SECURITY;

-- Written only by the ai-whatsapp-bot function (service role); admins may read it.
CREATE POLICY "Admins can view WhatsApp inbound messages"
  ON public.whatsapp_inbound_messages FOR SELECT
  TO authenticated
  USING (public.is_admin(auth.uid()));
