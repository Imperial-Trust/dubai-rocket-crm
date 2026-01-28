-- Update RLS policies so unassigned leads are only visible to admins
-- Drop existing policies
DROP POLICY IF EXISTS "Users can view assigned leads or admins see all" ON public.leads;
DROP POLICY IF EXISTS "Users can update their assigned leads" ON public.leads;

-- Recreate SELECT policy: unassigned leads only visible to admins
CREATE POLICY "Users can view assigned leads or admins see all" 
ON public.leads 
FOR SELECT 
USING (
  (assigned_to = auth.uid()) 
  OR (created_by = auth.uid()) 
  OR is_admin(auth.uid())
);

-- Recreate UPDATE policy: unassigned leads only editable by admins
CREATE POLICY "Users can update their assigned leads" 
ON public.leads 
FOR UPDATE 
USING (
  (assigned_to = auth.uid()) 
  OR (created_by = auth.uid()) 
  OR is_admin(auth.uid())
);