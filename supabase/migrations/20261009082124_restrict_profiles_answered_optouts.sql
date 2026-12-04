DROP POLICY IF EXISTS "Users can view all profiles" ON public.profiles;
CREATE POLICY "Users view own profile, admins view all" ON public.profiles FOR SELECT TO authenticated
USING (id = auth.uid() OR public.is_admin(auth.uid()));

CREATE OR REPLACE FUNCTION public.get_team_directory()
RETURNS TABLE(id uuid, full_name text, email text, department_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT p.id, p.full_name, p.email, p.department_id
  FROM public.profiles p
  WHERE p.is_active AND auth.uid() IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.get_team_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_team_directory() TO authenticated;

DROP POLICY IF EXISTS "Signed-in users can view answered numbers" ON public.answered_numbers;
CREATE POLICY "Admins and managers view answered numbers" ON public.answered_numbers FOR SELECT TO authenticated
USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'));

DROP POLICY IF EXISTS "View opt outs" ON public.contact_opt_outs;
CREATE POLICY "Admins and managers view opt outs" ON public.contact_opt_outs FOR SELECT TO authenticated
USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'));