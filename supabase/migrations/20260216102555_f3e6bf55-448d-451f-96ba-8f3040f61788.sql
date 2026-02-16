-- Create storage bucket for email attachments
INSERT INTO storage.buckets (id, name, public) VALUES ('email-attachments', 'email-attachments', true);

-- Allow authenticated users to upload email attachments
CREATE POLICY "Authenticated users can upload email attachments"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'email-attachments' AND auth.uid() IS NOT NULL);

-- Allow authenticated users to read email attachments
CREATE POLICY "Authenticated users can read email attachments"
ON storage.objects FOR SELECT
USING (bucket_id = 'email-attachments' AND auth.uid() IS NOT NULL);

-- Allow users to delete their own uploads
CREATE POLICY "Users can delete their email attachments"
ON storage.objects FOR DELETE
USING (bucket_id = 'email-attachments' AND auth.uid() IS NOT NULL);

-- Add email signature to profiles
ALTER TABLE public.profiles ADD COLUMN email_signature text;