import { Building2, Facebook, Globe, HelpCircle, Mail, MessageCircle, Phone, Sparkles, type LucideIcon } from 'lucide-react';
import { AppLayout } from '@/components/layout/AppLayout';
import { SettingsTabs } from '@/components/layout/SectionTabs';
import { ErrorState, LoadingRows } from '@/components/crm/States';
import { useAuth } from '@/hooks/useAuth';
import { useIntegrationStatus } from '@/hooks/useCrmTables';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

interface Provider {
  id: string;
  name: string;
  description: string;
  icon: LucideIcon;
  configuredIn: string;
}

// Credentials live in the Supabase edge function secrets. Status comes from the
// integration_status table, written by the health check with the service role.
const providers: Provider[] = [
  { id: 'meta', name: 'Meta Lead Ads', description: 'Imports leads from Facebook and Instagram forms', icon: Facebook, configuredIn: 'META_* edge function secrets' },
  { id: 'google_ads', name: 'Google Ads', description: 'Imports leads from Google lead forms', icon: Globe, configuredIn: 'Webhook in the Google Ads account' },
  { id: 'property_finder', name: 'Property Finder', description: 'Portal enquiries', icon: Building2, configuredIn: 'Portal lead webhook' },
  { id: 'bayut', name: 'Bayut', description: 'Portal enquiries', icon: Building2, configuredIn: 'Portal lead webhook' },
  { id: 'whatsapp', name: 'WhatsApp Cloud API', description: 'Sends and receives WhatsApp messages', icon: MessageCircle, configuredIn: 'WHATSAPP_* edge function secrets' },
  { id: 'twilio', name: 'Twilio', description: 'Phone calls and AI calling campaigns', icon: Phone, configuredIn: 'TWILIO_* edge function secrets' },
  { id: 'resend', name: 'Resend', description: 'Sends email from the CRM', icon: Mail, configuredIn: 'RESEND_API_KEY edge function secret' },
  { id: 'openai', name: 'OpenAI', description: 'AI calls, drafts and summaries', icon: Sparkles, configuredIn: 'OPENAI_API_KEY edge function secret' },
];

export default function Integrations() {
  const { t, formatRelative } = useI18n();
  const { isAdmin } = useAuth();
  const status = useIntegrationStatus(isAdmin);
  const byId = new Map((status.data ?? []).map((s) => [s.provider, s]));

  return (
    <AppLayout pageTitle={t('settings.integrations')}>
      <SettingsTabs />
      <div className="max-w-4xl space-y-4">
        <div role="note" className="flex gap-3 rounded-lg border bg-card p-4 text-sm">
          <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <p>{t('integ.statusHint')}</p>
        </div>
        {status.isLoading ? (
          <LoadingRows rows={5} />
        ) : status.error ? (
          <ErrorState error={status.error} onRetry={() => void status.refetch()} />
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {providers.map(({ id, name, description, icon: Icon, configuredIn }) => {
              const s = byId.get(id);
              const state = !s || s.ok == null ? 'unknown' : s.ok ? 'ok' : 'fail';
              return (
                <li key={id} className="flex flex-wrap items-center gap-4 p-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary" aria-hidden="true">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{name}</p>
                    <p className="text-sm text-muted-foreground">{description}</p>
                    <p className="text-xs text-muted-foreground">{configuredIn}</p>
                    {s?.last_error && s.last_error_at && (
                      <p className="mt-1 text-xs text-destructive">
                        {t('integ.lastError', undefined, { when: formatRelative(s.last_error_at), msg: s.last_error })}
                      </p>
                    )}
                  </div>
                  <div className="text-end text-sm">
                    <span
                      className={cn(
                        'inline-flex h-[22px] items-center gap-1.5 rounded-full px-2 text-2xs',
                        state === 'ok' && 'bg-status-won-bg text-status-won',
                        state === 'fail' && 'bg-status-dnc-bg text-status-dnc',
                        state === 'unknown' && 'bg-status-lost-bg text-status-lost',
                      )}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                      {state === 'ok' ? t('integ.working') : state === 'fail' ? t('integ.failing') : t('integ.notChecked')}
                    </span>
                    {s?.last_success_at && (
                      <p className="mt-1 text-xs text-muted-foreground">{t('integ.lastSuccess', undefined, { when: formatRelative(s.last_success_at) })}</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </AppLayout>
  );
}
