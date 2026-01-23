-- Create role enum
CREATE TYPE public.app_role AS ENUM ('admin', 'manager', 'agent');

-- Create departments table
CREATE TABLE public.departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Create profiles table (linked to auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  department_id UUID REFERENCES public.departments(id),
  preferred_language TEXT DEFAULT 'English',
  avatar_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  temp_password_set BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Create user_roles table (separate from profiles for security)
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, role)
);

-- Create leads table
CREATE TABLE public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  nationality TEXT,
  language TEXT,
  budget_min NUMERIC,
  budget_max NUMERIC,
  purpose TEXT CHECK (purpose IN ('investment', 'end-user')),
  preferred_area TEXT,
  preferred_unit_type TEXT,
  lead_notes TEXT,
  tags TEXT[],
  source TEXT NOT NULL DEFAULT 'Other',
  source_campaign TEXT,
  status TEXT NOT NULL DEFAULT 'New',
  temperature TEXT CHECK (temperature IN ('Cold', 'Warm', 'Hot')),
  assigned_to UUID REFERENCES auth.users(id),
  created_by UUID REFERENCES auth.users(id),
  last_activity_at TIMESTAMPTZ,
  answered_at TIMESTAMPTZ,
  answered_by UUID REFERENCES auth.users(id),
  next_contact_date TIMESTAMPTZ,
  whatsapp_opt_in BOOLEAN DEFAULT false,
  do_not_contact BOOLEAN DEFAULT false,
  do_not_call BOOLEAN DEFAULT false,
  ai_enabled_override BOOLEAN,
  ai_state TEXT DEFAULT 'Idle',
  won_lost_reason TEXT
);

-- Create callbacks table for scheduled follow-ups
CREATE TABLE public.callbacks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  callback_time TIMESTAMPTZ NOT NULL,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id),
  completed BOOLEAN NOT NULL DEFAULT false,
  synced_to_external BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Create activities table
CREATE TABLE public.activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  lead_id UUID REFERENCES public.leads(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  due_date TIMESTAMPTZ,
  completed BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES auth.users(id),
  created_by_type TEXT DEFAULT 'Human',
  metadata JSONB
);

-- Enable RLS on all tables
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.callbacks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;

-- Create security definer function to check roles (prevents recursive RLS)
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  )
$$;

-- Create function to check if user is admin
CREATE OR REPLACE FUNCTION public.is_admin(_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role(_user_id, 'admin')
$$;

-- Create function to check lead access
CREATE OR REPLACE FUNCTION public.can_access_lead(_lead_id UUID, _user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.leads
    WHERE id = _lead_id
    AND (assigned_to = _user_id OR created_by = _user_id)
  ) OR public.is_admin(_user_id)
$$;

-- Departments policies (public read, admin write)
CREATE POLICY "Departments are viewable by everyone"
  ON public.departments FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Admins can manage departments"
  ON public.departments FOR ALL
  TO authenticated
  USING (public.is_admin(auth.uid()));

-- Profiles policies
CREATE POLICY "Users can view all profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Users can update their own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid());

CREATE POLICY "Admins can manage all profiles"
  ON public.profiles FOR ALL
  TO authenticated
  USING (public.is_admin(auth.uid()));

-- User roles policies (only admins can manage)
CREATE POLICY "Users can view their own role"
  ON public.user_roles FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

CREATE POLICY "Admins can manage user roles"
  ON public.user_roles FOR ALL
  TO authenticated
  USING (public.is_admin(auth.uid()));

-- Leads policies
CREATE POLICY "Users can view assigned leads or admins see all"
  ON public.leads FOR SELECT
  TO authenticated
  USING (
    assigned_to = auth.uid() 
    OR created_by = auth.uid() 
    OR public.is_admin(auth.uid())
  );

CREATE POLICY "Authenticated users can create leads"
  ON public.leads FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Users can update their assigned leads"
  ON public.leads FOR UPDATE
  TO authenticated
  USING (
    assigned_to = auth.uid() 
    OR created_by = auth.uid() 
    OR public.is_admin(auth.uid())
  );

CREATE POLICY "Admins can delete leads"
  ON public.leads FOR DELETE
  TO authenticated
  USING (public.is_admin(auth.uid()));

-- Callbacks policies
CREATE POLICY "Users can view callbacks for their leads"
  ON public.callbacks FOR SELECT
  TO authenticated
  USING (
    created_by = auth.uid()
    OR public.can_access_lead(lead_id, auth.uid())
  );

CREATE POLICY "Users can create callbacks"
  ON public.callbacks FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Users can update their callbacks"
  ON public.callbacks FOR UPDATE
  TO authenticated
  USING (
    created_by = auth.uid()
    OR public.is_admin(auth.uid())
  );

CREATE POLICY "Users can delete their callbacks"
  ON public.callbacks FOR DELETE
  TO authenticated
  USING (
    created_by = auth.uid()
    OR public.is_admin(auth.uid())
  );

-- Activities policies
CREATE POLICY "Users can view activities for their leads"
  ON public.activities FOR SELECT
  TO authenticated
  USING (
    created_by = auth.uid()
    OR public.can_access_lead(lead_id, auth.uid())
  );

CREATE POLICY "Users can create activities"
  ON public.activities FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Users can update their activities"
  ON public.activities FOR UPDATE
  TO authenticated
  USING (
    created_by = auth.uid()
    OR public.is_admin(auth.uid())
  );

CREATE POLICY "Users can delete their activities"
  ON public.activities FOR DELETE
  TO authenticated
  USING (
    created_by = auth.uid()
    OR public.is_admin(auth.uid())
  );

-- Create function to update timestamps
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create triggers for automatic timestamp updates
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_leads_updated_at
  BEFORE UPDATE ON public.leads
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Insert default departments
INSERT INTO public.departments (name) VALUES
  ('Sales'),
  ('Marketing'),
  ('Customer Support'),
  ('Management');

-- Create function to handle new user profile creation
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
    NEW.email
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Create trigger on auth.users to auto-create profile
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();