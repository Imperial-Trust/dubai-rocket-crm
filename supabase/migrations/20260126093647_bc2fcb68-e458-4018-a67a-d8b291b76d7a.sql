-- Update leads SELECT policy to include system-created leads for admins
DROP POLICY IF EXISTS "Users can view assigned leads or admins see all" ON public.leads;

CREATE POLICY "Users can view assigned leads or admins see all" 
ON public.leads 
FOR SELECT 
USING (
  (assigned_to = auth.uid()) 
  OR (created_by = auth.uid()) 
  OR is_admin(auth.uid())
  OR (created_by IS NULL AND assigned_to IS NULL) -- Allow viewing unassigned system leads
);

-- Update leads UPDATE policy to allow updating system-created leads
DROP POLICY IF EXISTS "Users can update their assigned leads" ON public.leads;

CREATE POLICY "Users can update their assigned leads" 
ON public.leads 
FOR UPDATE 
USING (
  (assigned_to = auth.uid()) 
  OR (created_by = auth.uid()) 
  OR is_admin(auth.uid())
  OR (created_by IS NULL AND assigned_to IS NULL) -- Allow updating unassigned system leads
);