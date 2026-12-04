-- Reusable WhatsApp, email and snippet texts (replaces the old Quick Messages page).
-- Everyone reads them; managers and admins write shared ones; anyone may keep personal ones.

CREATE TABLE public.message_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel text NOT NULL CHECK (channel IN ('whatsapp', 'email', 'snippet')),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'ar', 'ru', 'zh', 'other')),
  subject text,
  body text NOT NULL CHECK (length(trim(body)) > 0),
  -- Name of the approved template in WhatsApp Manager, when this text mirrors one.
  whatsapp_template_name text,
  shared boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX message_templates_channel_idx ON public.message_templates (channel, language);

CREATE TRIGGER update_message_templates_updated_at BEFORE UPDATE ON public.message_templates
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.message_templates TO authenticated;
GRANT ALL ON public.message_templates TO service_role;
ALTER TABLE public.message_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Read shared templates and own personal ones" ON public.message_templates
  FOR SELECT TO authenticated
  USING (shared OR created_by = auth.uid());

CREATE POLICY "Add personal templates; managers add shared" ON public.message_templates
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND (NOT shared OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'))
  );

CREATE POLICY "Edit personal templates; managers edit shared" ON public.message_templates
  FOR UPDATE TO authenticated
  USING ((NOT shared AND created_by = auth.uid()) OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'))
  WITH CHECK ((NOT shared AND created_by = auth.uid()) OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));

CREATE POLICY "Delete personal templates; managers delete shared" ON public.message_templates
  FOR DELETE TO authenticated
  USING ((NOT shared AND created_by = auth.uid()) OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));
