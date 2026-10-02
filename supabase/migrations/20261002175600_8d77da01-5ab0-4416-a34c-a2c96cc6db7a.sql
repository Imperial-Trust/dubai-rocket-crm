REVOKE EXECUTE ON FUNCTION public.can_manage_campaign(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_campaign(uuid, uuid) TO authenticated, service_role;