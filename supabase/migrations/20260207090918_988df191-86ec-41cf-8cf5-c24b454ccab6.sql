-- Add voice configuration to profiles table
ALTER TABLE public.profiles 
ADD COLUMN elevenlabs_voice_id TEXT,
ADD COLUMN elevenlabs_voice_name TEXT;