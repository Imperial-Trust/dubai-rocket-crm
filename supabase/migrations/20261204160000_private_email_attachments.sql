-- Email attachments hold customer documents: make the bucket private. Files are read through
-- short-lived signed links (the app for staff, send-email for Resend). Staff upload only into
-- their own folder; inbound mail is written by the service role under inbound/.
UPDATE storage.buckets SET public = false WHERE id = 'email-attachments';

DROP POLICY IF EXISTS "Authenticated users can upload email attachments" ON storage.objects;
CREATE POLICY "Authenticated users can upload email attachments"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'email-attachments' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Users can delete their email attachments" ON storage.objects;
CREATE POLICY "Users can delete their email attachments"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'email-attachments'
         AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin(auth.uid())));

-- Reading stays open to signed-in staff (sign-ups are disabled; only admins create accounts),
-- which lets them open attachments on emails they can see.
