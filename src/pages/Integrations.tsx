import { Building2, Copy, Facebook, Globe, HelpCircle, Mail, MessageCircle, Phone, Sparkles, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { SettingsTabs } from '@/components/layout/SectionTabs';
import { ErrorState, LoadingRows } from '@/components/crm/States';
import { useAuth } from '@/hooks/useAuth';
import { type IntegrationStatus, PORTALS, type PortalId, useIntegrationStatus, usePortalLastLeads } from '@/hooks/useCrmTables';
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
  { id: 'whatsapp', name: 'WhatsApp Cloud API', description: 'Sends and receives WhatsApp messages', icon: MessageCircle, configuredIn: 'WHATSAPP_* edge function secrets' },
  { id: 'twilio', name: 'Twilio', description: 'Phone calls and AI calling campaigns', icon: Phone, configuredIn: 'TWILIO_* edge function secrets' },
  { id: 'resend', name: 'Resend', description: 'Sends email from the CRM', icon: Mail, configuredIn: 'RESEND_API_KEY edge function secret' },
  { id: 'openai', name: 'OpenAI', description: 'AI calls, drafts and summaries', icon: Sparkles, configuredIn: 'OPENAI_API_KEY edge function secret' },
];

const PORTAL_NAMES: Record<PortalId, string> = {
  property_finder: 'Property Finder',
  bayut: 'Bayut',
  dubizzle: 'dubizzle',
};

/** Where a portal posts its leads. Built from this app's backend URL, so it is right per environment. */
function portalWebhookUrl(portal: PortalId) {
  const base = String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '');
  return `${base}/functions/v1/receive-portal-lead?portal=${portal}`;
}

/** Edge function secret that switches a portal's webhook on. Only the name is ever shown. */
const portalSecretName = (portal: PortalId) => `PORTAL_${portal.toUpperCase()}_SECRET`;

function PortalRow({ portal, status, lastLead }: { portal: PortalId; status?: IntegrationStatus; lastLead: string | null }) {
  const { t, formatRelative } = useI18n();
  const url = portalWebhookUrl(portal);
  const name = PORTAL_NAMES[portal];
  // The last error only matters when nothing has succeeded since.
  const failing = !!status?.last_error_at && (!status.last_success_at || status.last_error_at > status.last_success_at);
  const state = failing ? 'fail' : status?.last_success_at || lastLead ? 'ok' : 'unknown';
  const copy = () =>
    navigator.clipboard.writeText(url).then(
      () => toast.success(t('common.copied')),
      (e: Error) => toast.error(e.message),
    );

  return (
    <li className="space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary" aria-hidden="true">
          <Building2 className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{name}</p>
          <p className="text-sm text-muted-foreground">{t('integ.portalDescription')}</p>
          {failing && status?.last_error && (
            <p className="mt-1 text-xs text-destructive">
              {t('integ.lastError', undefined, { when: formatRelative(status.last_error_at!), msg: status.last_error })}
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
            {state === 'ok' ? t('integ.portalReceiving') : state === 'fail' ? t('integ.portalFailing') : t('integ.portalNotConnected')}
          </span>
          <p className="mt-1 text-xs text-muted-foreground">
            {lastLead ? t('integ.lastLead', undefined, { when: formatRelative(lastLead) }) : t('integ.noLeadYet')}
          </p>
        </div>
      </div>
      <div className="space-y-1 ps-14">
        <p className="text-xs font-medium text-muted-foreground">{t('integ.webhookUrl')}</p>
        <div className="flex items-center gap-2">
          <code dir="ltr" className="min-w-0 flex-1 truncate rounded-md bg-secondary px-2 py-1.5 text-xs">{url}</code>
          <button
            type="button"
            onClick={() => void copy()}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-secondary"
            aria-label={t('integ.copyUrl', undefined, { portal: name })}
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <p className="text-xs text-muted-foreground">
          {t('integ.secretHint', undefined, { name: portalSecretName(portal) })}
        </p>
      </div>
    </li>
  );
}

export default function Integrations() {
  const { t, formatRelative } = useI18n();
  const { isAdmin } = useAuth();
  const status = useIntegrationStatus(isAdmin);
  const lastLeads = usePortalLastLeads(isAdmin);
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
        <section aria-labelledby="portals-title" className="space-y-3 pt-4">
          <h2 id="portals-title" className="text-lg font-semibold">{t('integ.portalsTitle')}</h2>
          <p className="text-sm text-muted-foreground">{t('integ.portalsHint')}</p>
          <p className="text-sm text-muted-foreground">{t('integ.emailHint')}</p>
          {status.isLoading || lastLeads.isLoading ? (
            <LoadingRows rows={3} />
          ) : lastLeads.error ? (
            <ErrorState error={lastLeads.error} onRetry={() => void lastLeads.refetch()} />
          ) : (
            <ul className="divide-y rounded-xl border bg-card">
              {PORTALS.map((portal) => (
                <PortalRow key={portal} portal={portal} status={byId.get(portal)} lastLead={lastLeads.data?.[portal] ?? null} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppLayout>
  );
}
