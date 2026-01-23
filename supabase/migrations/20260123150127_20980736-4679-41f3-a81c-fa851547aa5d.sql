-- Drop existing restrictive policies on activities
DROP POLICY IF EXISTS "Users can create activities" ON public.activities;
DROP POLICY IF EXISTS "Users can view activities for their leads" ON public.activities;

-- Create more permissive policies that work with or without real leads
CREATE POLICY "Users can create activities"
ON public.activities
FOR INSERT
WITH CHECK (created_by = auth.uid());

CREATE POLICY "Users can view activities"
ON public.activities
FOR SELECT
USING (created_by = auth.uid() OR is_admin(auth.uid()));

-- Drop existing restrictive policies on callbacks
DROP POLICY IF EXISTS "Users can create callbacks" ON public.callbacks;
DROP POLICY IF EXISTS "Users can view callbacks for their leads" ON public.callbacks;

-- Create more permissive policies for callbacks
CREATE POLICY "Users can create callbacks"
ON public.callbacks
FOR INSERT
WITH CHECK (created_by = auth.uid());

CREATE POLICY "Users can view callbacks"
ON public.callbacks
FOR SELECT
USING (created_by = auth.uid() OR is_admin(auth.uid()));