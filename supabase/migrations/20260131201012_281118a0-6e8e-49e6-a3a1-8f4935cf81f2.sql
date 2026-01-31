-- Create table to track AI channel interactions
CREATE TABLE public.ai_channel_interactions (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  lead_id UUID REFERENCES public.leads(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('voice', 'whatsapp', 'email', 'sms')),
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'failed', 'no_answer')),
  ai_model TEXT,
  transcript TEXT,
  summary TEXT,
  sentiment TEXT CHECK (sentiment IN ('positive', 'neutral', 'negative')),
  call_duration_seconds INTEGER,
  elevenlabs_conversation_id TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  completed_at TIMESTAMP WITH TIME ZONE
);

-- Create table for AI email sequences
CREATE TABLE public.ai_email_sequences (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  lead_id UUID REFERENCES public.leads(id) ON DELETE CASCADE,
  sequence_type TEXT NOT NULL CHECK (sequence_type IN ('welcome', 'follow_up', 'nurture', 're_engagement')),
  current_step INTEGER NOT NULL DEFAULT 1,
  total_steps INTEGER NOT NULL DEFAULT 3,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed', 'stopped')),
  next_email_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create table for AI orchestration decisions
CREATE TABLE public.ai_orchestration_log (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  lead_id UUID REFERENCES public.leads(id) ON DELETE CASCADE,
  decision TEXT NOT NULL,
  reasoning TEXT,
  selected_channel TEXT,
  confidence_score NUMERIC(3,2),
  executed BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Add columns to leads for AI engagement tracking
ALTER TABLE public.leads 
ADD COLUMN IF NOT EXISTS last_ai_contact_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS ai_engagement_score INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS preferred_channel TEXT,
ADD COLUMN IF NOT EXISTS voice_call_opt_in BOOLEAN DEFAULT true;

-- Enable RLS
ALTER TABLE public.ai_channel_interactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_email_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_orchestration_log ENABLE ROW LEVEL SECURITY;

-- RLS Policies - Allow authenticated users to manage AI interactions
CREATE POLICY "Authenticated users can view AI interactions" 
ON public.ai_channel_interactions FOR SELECT 
USING (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can insert AI interactions" 
ON public.ai_channel_interactions FOR INSERT 
WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can update AI interactions" 
ON public.ai_channel_interactions FOR UPDATE 
USING (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can view email sequences" 
ON public.ai_email_sequences FOR SELECT 
USING (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can manage email sequences" 
ON public.ai_email_sequences FOR ALL 
USING (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can view orchestration log" 
ON public.ai_orchestration_log FOR SELECT 
USING (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can insert orchestration log" 
ON public.ai_orchestration_log FOR INSERT 
WITH CHECK (auth.uid() IS NOT NULL);

-- Create indexes for performance
CREATE INDEX idx_ai_interactions_lead_id ON public.ai_channel_interactions(lead_id);
CREATE INDEX idx_ai_interactions_channel ON public.ai_channel_interactions(channel);
CREATE INDEX idx_ai_interactions_created_at ON public.ai_channel_interactions(created_at DESC);
CREATE INDEX idx_email_sequences_next_email ON public.ai_email_sequences(next_email_at) WHERE status = 'active';
CREATE INDEX idx_orchestration_lead_id ON public.ai_orchestration_log(lead_id);

-- Enable realtime for AI interactions
ALTER PUBLICATION supabase_realtime ADD TABLE public.ai_channel_interactions;