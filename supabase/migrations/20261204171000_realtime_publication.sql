-- Screens now follow these tables through Supabase Realtime (postgres_changes) instead of
-- reloading on a timer. Realtime only sends changes for tables in the supabase_realtime
-- publication, and it checks each change against the subscriber's row-level security.
--
-- Already added by earlier migrations (listed again so every database ends up the same):
-- activities, callbacks, emails, ai_channel_interactions.
-- New: call_campaigns, campaign_contacts, campaign_call_attempts, ai_call_results,
-- inbound_calls, leads.
--
-- REPLICA IDENTITY stays DEFAULT on all of them: the app only needs the primary key of a
-- deleted row (with row-level security Realtime sends no more than that anyway) and
-- compares updates with the rows it already shows, never with old values.

DO $$
DECLARE
  t text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;

  FOREACH t IN ARRAY ARRAY[
    'activities',
    'callbacks',
    'emails',
    'ai_channel_interactions',
    'call_campaigns',
    'campaign_contacts',
    'campaign_call_attempts',
    'ai_call_results',
    'inbound_calls',
    'leads'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END
$$;
