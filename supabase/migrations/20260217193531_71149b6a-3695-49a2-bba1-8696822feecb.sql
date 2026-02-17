
-- Fix overly permissive INSERT policy on email_events
DROP POLICY "Service role can insert email events" ON public.email_events;

-- Only allow inserts from authenticated users (edge functions use service role which bypasses RLS)
CREATE POLICY "Authenticated users can insert email events"
ON public.email_events FOR INSERT
WITH CHECK (auth.uid() IS NOT NULL);
