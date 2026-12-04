import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Loader2 } from 'lucide-react';
import { VoiceSettingsPanel, VoiceConfig } from './VoiceSettingsPanel';
import { BRIEF_FIELDS, CallCampaign, CampaignPurpose, PURPOSES } from './campaignConfig';
import { Checkbox } from '@/components/ui/checkbox';
import { consentPurposes, useCallingPolicy } from '@/hooks/useCallingPolicy';

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  campaign?: CallCampaign | null;
  onSaved: (id: string) => void;
}

export function CampaignFormDialog({ open, onOpenChange, campaign, onSaved }: Props) {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState<CampaignPurpose>('find_property');
  const [custom, setCustom] = useState('');
  const [brief, setBrief] = useState<Record<string, string>>({});
  const [concurrency, setConcurrency] = useState(1);
  const [wait, setWait] = useState(60);
  const [wrap, setWrap] = useState(4);
  const [saving, setSaving] = useState(false);
  const [consent, setConsent] = useState(false);
  const policy = useCallingPolicy();
  // Which purposes need consent comes from Settings > Calling policy, not from the code.
  const needsConsent = consentPurposes(policy.data).includes(purpose);
  const [voice, setVoice] = useState<VoiceConfig>({ provider: 'openai', model: 'gpt-realtime', voice: 'cedar', voiceId: null, style: 'energetic' });

  useEffect(() => {
    if (!open) return;
    setName(campaign?.name ?? '');
    setPurpose(campaign?.purpose ?? 'find_property');
    setCustom(campaign?.purpose_custom ?? '');
    setConsent(!!(campaign as (CallCampaign & { consent_confirmed?: boolean }) | null | undefined)?.consent_confirmed);
    setBrief(campaign?.brief ?? {});
    setConcurrency(campaign?.concurrency ?? 1);
    setWait(campaign?.wait_seconds ?? 60);
    setWrap(Math.round((campaign?.wrapup_seconds ?? 240) / 60));
    setVoice({ provider: campaign?.ai_provider ?? 'openai', model: campaign?.ai_model ?? 'gpt-realtime', voice: campaign?.ai_voice ?? (campaign?.ai_provider === 'elevenlabs' ? null : 'cedar'), voiceId: campaign?.ai_voice_id ?? null, style: campaign?.speaking_style ?? 'energetic' });
  }, [open, campaign]);

  const save = async () => {
    if (!name.trim()) return toast.error('Please give the campaign a name');
    if (!user) return;
    if (needsConsent && !consent) return toast.error('Confirm consent before saving this campaign.');
    setSaving(true);
    const fieldKeys = BRIEF_FIELDS[purpose].map((f) => f.key);
    const cleanBrief = Object.fromEntries(Object.entries(brief).filter(([k, v]) => fieldKeys.includes(k) && v?.trim()));
    const payload = {
      name: name.trim(),
      purpose,
      purpose_custom: purpose === 'other' ? custom.trim() || null : null,
      brief: cleanBrief,
      concurrency: Math.min(10, Math.max(1, concurrency)),
      wait_seconds: Math.max(0, wait),
      wrapup_seconds: Math.max(1, wrap) * 60,
      ai_provider: voice.provider, ai_model: voice.model, ai_voice: voice.voice, ai_voice_id: voice.voiceId, speaking_style: voice.style,
      // The database also stamps the time and user, and refuses to run these campaigns without consent.
      consent_confirmed: needsConsent ? consent : false,
      consent_confirmed_at: needsConsent && consent ? new Date().toISOString() : null,
      consent_confirmed_by: needsConsent && consent ? user.id : null,
    };
    const res = campaign
      ? await supabase.from('call_campaigns').update(payload as never).eq('id', campaign.id).select('id').single()
      : await supabase.from('call_campaigns').insert({ ...payload, created_by: user.id } as never).select('id').single();
    setSaving(false);
    if (res.error) return toast.error(res.error.message);
    toast.success(campaign ? 'Campaign updated' : 'Campaign created');
    onOpenChange(false);
    onSaved(res.data.id);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{campaign ? 'Edit campaign' : 'New campaign'}</DialogTitle>
        </DialogHeader>
        <ScrollArea className="max-h-[70vh] pe-3">
          <div className="space-y-5">
            <div className="space-y-2">
              <Label>Campaign name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="DAMAC Lagoons – 5BR Corner Townhouse" />
            </div>

            <div className="space-y-2">
              <Label>What is the purpose?</Label>
              <div className="grid gap-2 sm:grid-cols-2">
                {PURPOSES.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setPurpose(p.value)}
                    className={cn(
                      'rounded-lg border p-3 text-start transition-colors',
                      purpose === p.value ? 'border-primary bg-primary/10' : 'border-border hover:bg-muted',
                    )}
                  >
                    <div className="font-medium">{p.label}</div>
                    <div className="text-xs text-muted-foreground">{p.description}</div>
                  </button>
                ))}
              </div>
              {purpose === 'other' && (
                <Input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Describe the purpose" />
              )}
            </div>

            {needsConsent && (
              <div className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning-bg p-3">
                <Checkbox id="campaign-consent" checked={consent} onCheckedChange={(v) => setConsent(v === true)} aria-required="true" className="mt-0.5" />
                <Label htmlFor="campaign-consent" className="text-sm font-normal leading-5">
                  I confirm these contacts gave consent to be called, or have an existing relationship with us. This is required for owner calls under DLD rules.
                  <span className="text-destructive"> *</span>
                </Label>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              {BRIEF_FIELDS[purpose].map((f) => (
                <div key={f.key} className={cn('space-y-1.5', f.long && 'sm:col-span-2')}>
                  <Label>{f.label}</Label>
                  {f.long ? (
                    <Textarea rows={2} value={brief[f.key] ?? ''} placeholder={f.placeholder}
                      onChange={(e) => setBrief({ ...brief, [f.key]: e.target.value })} />
                  ) : (
                    <Input value={brief[f.key] ?? ''} placeholder={f.placeholder}
                      onChange={(e) => setBrief({ ...brief, [f.key]: e.target.value })} />
                  )}
                </div>
              ))}
            </div>

            <VoiceSettingsPanel value={voice} onChange={setVoice} />

            <div className="rounded-lg border p-4 space-y-3">
              <div className="font-medium">Call settings</div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Calls at the same time</Label>
                  <Input type="number" min={1} max={10} value={concurrency} onChange={(e) => setConcurrency(Number(e.target.value))} />
                </div>
                <div className="space-y-1.5">
                  <Label>Wait between calls (seconds)</Label>
                  <Input type="number" min={0} value={wait} onChange={(e) => setWait(Number(e.target.value))} />
                </div>
                <div className="space-y-1.5">
                  <Label>Start wrapping up after (minutes)</Label>
                  <Input type="number" min={1} max={9} value={wrap} onChange={(e) => setWrap(Number(e.target.value))} />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Calls only go out between 9 AM and 6 PM UAE time. Adam aims to finish calls by about 10 minutes.
              </p>
            </div>
          </div>
        </ScrollArea>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving || (needsConsent && !consent)}>
            {saving && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
            {campaign ? 'Save changes' : 'Create campaign'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
