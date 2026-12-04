import { SettingsTabs } from '@/components/layout/SectionTabs';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Facebook, Globe, Mail, MessageCircle, Phone, Sparkles, HelpCircle, type LucideIcon } from 'lucide-react';

interface Provider {
  name: string;
  description: string;
  icon: LucideIcon;
  configuredIn: string;
}

// Credentials for these providers live in the Supabase edge function secrets, not in the app.
// Until a health-check function exists, this page says so instead of showing a made-up status.
const providers: Provider[] = [
  { name: 'Meta Lead Ads', description: 'Imports leads from Facebook and Instagram forms', icon: Facebook, configuredIn: 'META_* edge function secrets' },
  { name: 'Google Ads', description: 'Imports leads from Google lead forms', icon: Globe, configuredIn: 'Webhook in the Google Ads account' },
  { name: 'WhatsApp Cloud API', description: 'Sends and receives WhatsApp messages', icon: MessageCircle, configuredIn: 'WHATSAPP_* edge function secrets' },
  { name: 'Twilio', description: 'Phone calls and AI calling campaigns', icon: Phone, configuredIn: 'TWILIO_* edge function secrets' },
  { name: 'Resend', description: 'Sends email from the CRM', icon: Mail, configuredIn: 'RESEND_API_KEY edge function secret' },
  { name: 'OpenAI', description: 'AI calls, drafts and summaries', icon: Sparkles, configuredIn: 'OPENAI_API_KEY edge function secret' },
];

export default function Integrations() {
  return (
    <AppLayout pageTitle="Integrations">
      <SettingsTabs />
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h2 className="text-lg font-semibold">Integrations</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            The services the CRM connects to and where each one is configured.
          </p>
        </div>

        <div role="note" className="flex gap-3 rounded-lg border border-border bg-card p-4 text-sm">
          <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <p>
            Live connection status is not available yet. It needs a health-check function that tests each
            provider and records its last success and last error. Until then, check the edge function logs in
            Supabase if something is not arriving.
          </p>
        </div>

        <Card>
          <CardContent className="divide-y divide-border p-0">
            {providers.map(({ name, description, icon: Icon, configuredIn }) => (
              <div key={name} className="flex flex-wrap items-center gap-4 p-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted" aria-hidden="true">
                  <Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{name}</p>
                  <p className="text-sm text-muted-foreground">{description}</p>
                </div>
                <div className="text-end text-sm">
                  <p className="font-medium text-muted-foreground">Status not checked</p>
                  <p className="text-xs text-muted-foreground">{configuredIn}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
