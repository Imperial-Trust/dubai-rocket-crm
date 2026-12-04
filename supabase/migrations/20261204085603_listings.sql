-- Listings: ready units (resale and rental), off-plan projects, and brochures.
-- Every signed-in user can read them; managers and admins maintain them.
-- The listing agent can also update their own units.

CREATE TABLE public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  developer text,
  community text,
  handover_quarter text,
  starting_price_aed numeric(14, 2) CHECK (starting_price_aed IS NULL OR starting_price_aed >= 0),
  -- e.g. {"booking": 10, "construction": 50, "handover": 40, "post_handover": 0}
  payment_plan jsonb,
  units_available integer CHECK (units_available IS NULL OR units_available >= 0),
  status text NOT NULL DEFAULT 'selling' CHECK (status IN ('selling', 'sold_out', 'paused')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.properties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text UNIQUE,
  listing_type text NOT NULL DEFAULT 'sale' CHECK (listing_type IN ('sale', 'rent')),
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  community text,
  building text,
  unit_number text,
  property_type text NOT NULL DEFAULT 'apartment'
    CHECK (property_type IN ('apartment', 'villa', 'townhouse', 'penthouse', 'plot', 'office', 'retail', 'other')),
  bedrooms smallint CHECK (bedrooms IS NULL OR bedrooms >= 0),
  size_sqft numeric(10, 2) CHECK (size_sqft IS NULL OR size_sqft > 0),
  price_aed numeric(14, 2) CHECK (price_aed IS NULL OR price_aed >= 0),
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'under_offer', 'sold', 'rented', 'withdrawn')),
  trakheesi_permit text,
  permit_expires date,
  listing_agent_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  description text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.brochures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(trim(title)) > 0),
  language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'ar', 'ru', 'zh', 'other')),
  project_id uuid REFERENCES public.projects(id) ON DELETE CASCADE,
  property_id uuid REFERENCES public.properties(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX properties_status_idx ON public.properties (status);
CREATE INDEX properties_community_idx ON public.properties (community);
CREATE INDEX brochures_project_idx ON public.brochures (project_id);

CREATE TRIGGER update_projects_updated_at BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_properties_updated_at BEFORE UPDATE ON public.properties
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.projects, public.properties, public.brochures TO authenticated;
GRANT ALL ON public.projects, public.properties, public.brochures TO service_role;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brochures ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff read projects" ON public.projects FOR SELECT TO authenticated USING (true);
CREATE POLICY "Managers and admins write projects" ON public.projects FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));

CREATE POLICY "Staff read properties" ON public.properties FOR SELECT TO authenticated USING (true);
CREATE POLICY "Managers and admins add properties" ON public.properties FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));
CREATE POLICY "Listing agent, managers and admins update properties" ON public.properties FOR UPDATE TO authenticated
  USING (listing_agent_id = auth.uid() OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'))
  WITH CHECK (listing_agent_id = auth.uid() OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));
CREATE POLICY "Managers and admins delete properties" ON public.properties FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));

CREATE POLICY "Staff read brochures" ON public.brochures FOR SELECT TO authenticated USING (true);
CREATE POLICY "Managers and admins write brochures" ON public.brochures FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));

-- Private bucket for brochures and listing photos. Files are opened with signed URLs.
INSERT INTO storage.buckets (id, name, public) VALUES ('listing-media', 'listing-media', false)
  ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Staff read listing media" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'listing-media');
CREATE POLICY "Managers and admins upload listing media" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'listing-media' AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')));
CREATE POLICY "Managers and admins change listing media" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'listing-media' AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')));
CREATE POLICY "Managers and admins delete listing media" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'listing-media' AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')));
