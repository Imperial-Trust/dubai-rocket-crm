
-- Add attachments column to emails table to store attachment metadata
ALTER TABLE public.emails ADD COLUMN IF NOT EXISTS attachments jsonb DEFAULT NULL;

-- Add comment for clarity
COMMENT ON COLUMN public.emails.attachments IS 'JSON array of attachment objects: [{name, url, size, content_type}]';
