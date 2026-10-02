import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Loader2, Upload } from 'lucide-react';
import { normalizePhone } from './campaignConfig';

const TARGETS = [
  { value: 'full_name', label: 'Name' },
  { value: 'phone', label: 'Phone number' },
  { value: 'p:community', label: 'Community' },
  { value: 'p:project', label: 'Project' },
  { value: 'p:property_type', label: 'Property type' },
  { value: 'p:bedrooms', label: 'Bedrooms' },
  { value: 'p:unit_number', label: 'Unit number' },
  { value: 'p:plot_number', label: 'Plot number' },
  { value: 'p:size', label: 'Size' },
  { value: 'p:developer', label: 'Developer' },
  { value: 'p:notes', label: 'Notes' },
  { value: 'phone2', label: 'Secondary phones' },
  { value: 'email', label: 'Email' },
  { value: 'extra', label: 'Keep as extra info' },
  { value: 'skip', label: "Don't import" },
];
const labelOf = (v: string) => TARGETS.find((t) => t.value === v)?.label ?? v;
const isStructured = (v: string) => v !== 'extra' && v !== 'skip';

// Ordered rules: first match wins. Anything unmatched defaults to "Keep as extra info".
const RULES: [RegExp, string][] = [
  [/(other|alt|secondary|additional|2nd|second).*(phone|mobile|number|tel)|phones$/i, 'phone2'],
  [/e[\s_-]?mail/i, 'email'],
  [/sub[\s_-]?type|completion|status|handover/i, 'extra'],
  [/^(best|primary|main)?[\s_-]?(phone|mobile|tel|telephone|contact[\s_-]?number|phone[\s_-]?number|mobile[\s_-]?number)$/i, 'phone'],
  [/^(owner|owner[\s_-]?name|name|full[\s_-]?name|client|client[\s_-]?name|contact[\s_-]?name)$/i, 'full_name'],
  [/^unit([\s_-]?(no|number|#))?$/i, 'p:unit_number'],
  [/plot.*(size|area|sq)/i, 'p:size'], // Plot Size is a measurement, never a plot number
  [/plot/i, 'p:plot_number'],
  [/project|cluster|building|tower/i, 'p:project'],
  [/community|^area$|location|master[\s_-]?plan/i, 'p:community'],
  [/^(property[\s_-]?type|type|unit[\s_-]?type)$/i, 'p:property_type'],
  [/bed|^br$/i, 'p:bedrooms'],
  [/size|sq[\s_.-]?f|sqm|built[\s_-]?up|bua/i, 'p:size'],
  [/developer/i, 'p:developer'],
  [/note|comment|remark/i, 'p:notes'],
];

// Suggest mappings; a structured field is never given to two columns.
const autoMap = (hs: string[]) => {
  const used = new Set<string>();
  const out: Record<string, string> = {};
  // Prefer an explicit "Best/Primary phone" column for the number Adam calls.
  const best = hs.find((h) => /^(best|primary|main)[\s_-]?(phone|mobile|number)/i.test(h.trim()));
  if (best) { out[best] = 'phone'; used.add('phone'); }
  // Built-up area wins Size over Plot Size; Plot Size then stays as extra info.
  const bua = hs.find((h) => /built[\s_-]?up|bua/i.test(h));
  if (bua) { out[bua] = 'p:size'; used.add('p:size'); }
  for (const h of hs) {
    if (out[h]) continue;
    const hit = RULES.find(([re]) => re.test(h.trim()))?.[1] ?? 'extra';
    if (isStructured(hit) && used.has(hit)) { out[h] = 'extra'; continue; }
    out[h] = hit; if (isStructured(hit)) used.add(hit);
  }
  return out;
};

// A cell may hold several numbers ("050… / 055…", "a, b; c"). Split only on clear
// separators — never on spaces, which are part of numbers like "+971 50 123 4567".
const splitNumbers = (v: string) => v.split(/[\/,;|\n]| or | & /i).map((s) => s.trim()).filter(Boolean);
const usable = (raw: string) => {
  if (/e\+?\d/i.test(raw)) return null; // damaged by Excel (9.71E+11)
  const n = normalizePhone(raw);
  return n.length >= 9 && n.length <= 15 ? n : null;
};

type Rec = { campaign_id: string; full_name?: string; phone?: string; phone_normalized?: string; property: Record<string, string>; extra: Record<string, string>; call_priority: 1 | 2 };
type Problem = { row: number; reason: string };

interface Props { open: boolean; onOpenChange: (o: boolean) => void; campaignId: string; onDone: () => void }

export function ContactImportDialog({ open, onOpenChange, campaignId, onDone }: Props) {
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [map, setMap] = useState<Record<string, string>>({});
  const [step, setStep] = useState<'pick' | 'map' | 'review' | 'done'>('pick');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ added: number; already: number; problems: Problem[] } | null>(null);

  const reset = () => { setRows([]); setHeaders([]); setMap({}); setResult(null); setStep('pick'); setProgress(0); };

  const onFile = async (file: File) => {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array', raw: file.name.toLowerCase().endsWith('.csv') });
    const data = XLSX.utils.sheet_to_json<Record<string, string>>(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
    if (!data.length) return toast.error('That file has no rows');
    const hs = Object.keys(data[0]);
    setRows(data); setHeaders(hs); setMap(autoMap(hs)); setStep('map');
  };

  const setTarget = (h: string, v: string) => {
    const next = { ...map, [h]: v };
    if (isStructured(v)) {
      for (const other of headers) {
        if (other !== h && next[other] === v) {
          next[other] = 'extra';
          toast.info(`"${other}" was moved to Keep as extra info — only one column can be ${labelOf(v)}.`);
        }
      }
    }
    setMap(next);
  };

  // Build the records and a summary without saving anything.
  const analysis = useMemo(() => {
    if (step !== 'review' && step !== 'done') return null;
    const missing: Problem[] = [], invalid: Problem[] = [];
    const byPhone = new Map<string, Rec>();
    let dupes = 0, mergedProps = 0, both = 0, emailOnly = 0, nothing = 0;
    rows.forEach((r, i) => {
      const rec: Rec = { campaign_id: campaignId, property: {}, extra: {}, call_priority: 1 };
      let primaryRaw = '', secondaryRaw: string[] = [], email = '';
      for (const h of headers) {
        const t = map[h]; const v = String(r[h] ?? '').trim();
        if (!v || t === 'skip') continue;
        if (t === 'full_name') rec.full_name = v;
        else if (t === 'phone') primaryRaw = v;
        else if (t === 'phone2') { secondaryRaw.push(...splitNumbers(v)); rec.extra[h] = v; }
        else if (t === 'email') { email = v; rec.extra[h] = v; }
        else if (t.startsWith('p:')) rec.property[t.slice(2)] = v;
        else rec.extra[h] = v;
      }
      // Primary: first usable number in the Best Phone cell; any others there become secondary.
      const primaryParts = splitNumbers(primaryRaw);
      let primary: string | null = null, primaryShown = '';
      for (const p of primaryParts) { const n = usable(p); if (n && !primary) { primary = n; primaryShown = p; } else secondaryRaw.unshift(p); }
      const secondary = [...new Set(secondaryRaw.map(usable).filter((n): n is string => !!n && n !== primary))];

      if (primary) {
        rec.phone = primaryShown; rec.phone_normalized = primary;
        if (secondary.length) both++;
      } else if (secondary.length) {
        // Queue 2: no usable Best Phone — dial the first usable secondary, only after queue 1.
        rec.call_priority = 2; rec.phone_normalized = secondary.shift()!; rec.phone = `+${rec.phone_normalized}`;
        if (primaryRaw) rec.extra['Best Phone (unusable)'] = primaryRaw;
      } else {
        const row = i + 2;
        if (primaryRaw || secondaryRaw.length) invalid.push({ row, reason: `Phone number unusable (${primaryRaw || secondaryRaw.join(', ')})` });
        if (email) { emailOnly++; missing.push({ row, reason: 'No usable phone — has email only, not callable' }); }
        else { nothing++; missing.push({ row, reason: 'No usable phone and no email' }); }
        return;
      }
      if (secondary.length) rec.extra['Usable secondary numbers'] = secondary.map((n) => `+${n}`).join(', ');

      const first = byPhone.get(rec.phone_normalized!);
      if (!first) { byPhone.set(rec.phone_normalized!, rec); return; }
      // Same number again: keep one contact, but attach this row's property so Adam knows about it.
      dupes++;
      if (rec.call_priority === 1 && first.call_priority === 2) { first.call_priority = 1; }
      const summary = [rec.full_name && rec.full_name !== first.full_name ? `owner ${rec.full_name}` : '',
        ...Object.entries(rec.property).map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`),
        ...Object.entries(rec.extra).map(([k, v]) => `${k} ${v}`)].filter(Boolean).join(', ');
      if (summary) {
        mergedProps++;
        const prev = first.property.other_properties;
        first.property.other_properties = prev ? `${prev} | ${summary}` : summary;
      }
    });
    const records = [...byPhone.values()];
    const cols = (f: (v: string) => boolean) => headers.filter((h) => f(map[h]));
    return {
      records, missing, invalid, dupes, mergedProps, both, emailOnly, nothing,
      q1: records.filter((r) => r.call_priority === 1).length,
      q2: records.filter((r) => r.call_priority === 2).length,
      structured: cols(isStructured), extra: cols((v) => v === 'extra'), skipped: cols((v) => v === 'skip'),
    };
  }, [step, rows, headers, map, campaignId]);

  const goReview = () => {
    if (!Object.values(map).includes('phone')) return toast.error('Please choose which column is the phone number');
    setStep('review');
  };

  const doImport = async () => {
    if (!analysis) return;
    setBusy(true);
    const { records } = analysis;
    let added = 0; let failed = false;
    for (let i = 0; i < records.length; i += 500) {
      const { data, error } = await supabase.from('campaign_contacts')
        .upsert(records.slice(i, i + 500) as never, { onConflict: 'campaign_id,phone_normalized', ignoreDuplicates: true }).select('id');
      if (error) { toast.error(error.message); failed = true; break; }
      added += data?.length ?? 0;
      setProgress(Math.min(records.length, i + 500));
    }
    const problems = [...analysis.missing, ...analysis.invalid].sort((a, b) => a.row - b.row);
    setResult({ added, already: failed ? 0 : records.length - added, problems });
    setBusy(false); setStep('done'); onDone();
  };

  const Stat = ({ n, label, tone }: { n: number; label: string; tone?: string }) => (
    <div className="rounded-lg border p-3"><div className={`text-2xl font-semibold ${tone ?? ''}`}>{n.toLocaleString()}</div><div className="text-xs text-muted-foreground">{label}</div></div>
  );

  return (
    <Dialog open={open} onOpenChange={(o) => { if (busy) return; if (!o) reset(); onOpenChange(o); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Upload contact list</DialogTitle></DialogHeader>

        {step === 'pick' && (
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed p-10 text-center hover:bg-muted">
            <Upload className="h-8 w-8 text-muted-foreground" />
            <span className="font-medium">Choose a CSV or Excel file</span>
            <span className="text-xs text-muted-foreground">Only the phone number is required. These contacts stay in this campaign — they are not added to Leads.</span>
            <input type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
        )}

        {step === 'map' && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{rows.length.toLocaleString()} rows found. Match each column — "Keep as extra info" saves the column name and value so Adam can use it on the call.</p>
            <ScrollArea className="max-h-[50vh] pr-3">
              <div className="space-y-2">
                {headers.map((h) => (
                  <div key={h} className="grid grid-cols-2 items-center gap-3">
                    <div className="min-w-0">
                      <Label className="font-medium">{h}</Label>
                      <div className="truncate text-xs text-muted-foreground">e.g. {rows[0][h] || '—'}</div>
                    </div>
                    <Select value={map[h]} onValueChange={(v) => setTarget(h, v)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{TARGETS.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </div>
        )}

        {step === 'review' && analysis && (
          <ScrollArea className="max-h-[60vh] pr-3">
            <div className="space-y-4">
              <p className="text-lg font-medium">{rows.length.toLocaleString()} rows found — nothing has been saved yet</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat n={rows.length} label="Spreadsheet rows" />
                <Stat n={analysis.q1} label="Queue 1 — Best Phone (called first)" tone="text-primary" />
                <Stat n={analysis.q2} label="Queue 2 — secondary phone only (called after queue 1)" tone="text-primary" />
                <Stat n={analysis.both} label="Have both primary and secondary" />
                <Stat n={analysis.dupes} label="Repeated numbers (merged)" />
                <Stat n={analysis.invalid.length} label="Unusable phone numbers" tone={analysis.invalid.length ? 'text-destructive' : ''} />
                <Stat n={analysis.missing.length} label="No usable phone (not imported)" />
                <Stat n={analysis.nothing} label="No phone and no email" />
              </div>
              <p className="text-base font-medium">{analysis.records.length.toLocaleString()} contacts will be imported ({analysis.q1.toLocaleString()} in queue 1, {analysis.q2.toLocaleString()} in queue 2).{analysis.emailOnly > 0 && ` ${analysis.emailOnly.toLocaleString()} email-only rows are not callable and are left out.`}</p>
              {analysis.mergedProps > 0 && (
                <p className="text-sm text-muted-foreground">{analysis.mergedProps.toLocaleString()} repeated rows had different property details. They are kept on the owner's single contact under "other properties", so Adam knows about all of them.</p>
              )}
              <div className="space-y-2 text-sm">
                <div><span className="font-medium">Mapped fields: </span>{analysis.structured.map((h) => `${h} → ${labelOf(map[h])}`).join(' · ') || '—'}</div>
                <div><span className="font-medium">Kept as extra info: </span>{analysis.extra.join(' · ') || '—'}</div>
                <div><span className="font-medium">Not imported: </span>{analysis.skipped.join(' · ') || '—'}</div>
              </div>
              {(analysis.missing.length + analysis.invalid.length) > 0 && (
                <div className="rounded border p-3 text-xs text-muted-foreground">
                  {[...analysis.invalid, ...analysis.missing].slice(0, 50).map((p, i) => <div key={i}>Row {p.row}: {p.reason}</div>)}
                  {analysis.missing.length + analysis.invalid.length > 50 && <div>…and {(analysis.missing.length + analysis.invalid.length - 50).toLocaleString()} more</div>}
                </div>
              )}
              {busy && <p className="text-sm">Saving {progress.toLocaleString()} of {analysis.records.length.toLocaleString()}…</p>}
            </div>
          </ScrollArea>
        )}

        {step === 'done' && result && (
          <div className="space-y-3">
            <p className="text-lg font-medium">{result.added.toLocaleString()} contacts added to this campaign</p>
            {result.already > 0 && <p className="text-sm text-muted-foreground">{result.already.toLocaleString()} number(s) were already in this campaign and were left as they were.</p>}
            {result.problems.length > 0 && (
              <ScrollArea className="max-h-64 rounded border p-3 text-sm">
                {result.problems.map((p, i) => <div key={i}>Row {p.row}: {p.reason}</div>)}
              </ScrollArea>
            )}
          </div>
        )}

        <DialogFooter>
          {step === 'done' && <Button onClick={() => { reset(); onOpenChange(false); }}>Done</Button>}
          {step === 'map' && (<>
            <Button variant="outline" onClick={reset}>Choose another file</Button>
            <Button onClick={goReview}>Review import</Button>
          </>)}
          {step === 'review' && (<>
            <Button variant="outline" onClick={() => setStep('map')} disabled={busy}>Back to mapping</Button>
            <Button onClick={doImport} disabled={busy || !analysis?.records.length}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Add {analysis?.records.length.toLocaleString()} contacts</Button>
          </>)}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
