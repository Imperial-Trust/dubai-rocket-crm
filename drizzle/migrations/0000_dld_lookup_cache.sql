CREATE TABLE public.dld_lookup_cache (
  cache_key text PRIMARY KEY,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.dld_lookup_cache TO service_role;
ALTER TABLE public.dld_lookup_cache ENABLE ROW LEVEL SECURITY;