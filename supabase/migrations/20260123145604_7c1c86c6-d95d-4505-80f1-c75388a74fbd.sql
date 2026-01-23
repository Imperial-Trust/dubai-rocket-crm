-- Enable realtime for activities table
ALTER PUBLICATION supabase_realtime ADD TABLE public.activities;

-- Enable realtime for callbacks table  
ALTER PUBLICATION supabase_realtime ADD TABLE public.callbacks;