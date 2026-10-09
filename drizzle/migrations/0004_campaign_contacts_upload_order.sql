ALTER TABLE public.campaign_contacts ADD COLUMN IF NOT EXISTS upload_seq bigint;
WITH o AS (SELECT id, row_number() OVER (ORDER BY created_at, ctid) rn FROM public.campaign_contacts)
UPDATE public.campaign_contacts c SET upload_seq = o.rn FROM o WHERE o.id = c.id;
CREATE SEQUENCE IF NOT EXISTS public.campaign_contacts_upload_seq_seq OWNED BY public.campaign_contacts.upload_seq;
SELECT setval('public.campaign_contacts_upload_seq_seq', COALESCE((SELECT max(upload_seq) FROM public.campaign_contacts),0)+1, false);
ALTER TABLE public.campaign_contacts ALTER COLUMN upload_seq SET DEFAULT nextval('public.campaign_contacts_upload_seq_seq');
GRANT USAGE ON SEQUENCE public.campaign_contacts_upload_seq_seq TO authenticated, service_role;
CREATE INDEX IF NOT EXISTS campaign_contacts_queue_idx ON public.campaign_contacts(campaign_id, call_priority, attempts, upload_seq);