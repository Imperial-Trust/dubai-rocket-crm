import { useState } from 'react';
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
  { value: 'extra', label: 'Keep as extra info' },
  { value: 'skip', label: "Don't import" },
];

const guess = (h: string) => {
  const s = h.toLowerCase();
  if (/phone|mobile|number|tel|contact/.test(s) && !/unit|plot/.test(s)) return 'phone';
  if (/name|owner/.test(s)) return 'full_name';
  if (/community|area|location/.test(s)) return 'p:community';
  if (/project|building|tower/.test(s)) return 'p:project';
  if (/type/.test(s)) return 'p:property_type';
  if (/bed|br\b/.test(s)) return 'p:bedrooms';
  if (/unit/.test(s)) return 'p:unit_number';
  if (/plot/.test(s)) return 'p:plot_number';
  if (/size|sq|area/.test(s)) return 'p:size';
  if (/developer/.test(s)) return 'p:developer';
  if (/note|comment/.test(s)) return 'p:notes';
  return 'extra';
};

interface Props { open: boolean; onOpenChange: (o: boolean) => void; campaignId: string; onDone: () => void }

export function ContactImportDialog({ open, onOpenChange, campaignId, onDone }: Props) {
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [map, setMap] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ added: number; problems: { row: number; reason: string }[] } | null>(null);

  const reset = () => { setRows([]); setHeaders([]); setMap({}); setResult(null); };

  const onFile = async (file: File) => {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array', raw: file.name.toLowerCase().endsWith('.csv') });
    const data = XLSX.utils.sheet_to_json<Record<string, string>>(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
    if (!data.length) return toast.error('That file has no rows');
    const hs = Object.keys(data[0]);
    setRows(data); setHeaders(hs);
    setMap(Object.fromEntries(hs.map((h) => [h, guess(h)])));
  };

  const doImport = async () => {
    if (!Object.values(map).includes('phone')) return toast.error('Please choose which column is the phone number');
    setBusy(true);
    const problems: { row: number; reason: string }[] = [];
    const seen = new Set<string>();
    const records: any[] = [];
    rows.forEach((r, i) => {
      const rec: any = { campaign_id: campaignId, property: {}, extra: {} };
      for (const h of headers) {
        const t = map[h]; const v = String(r[h] ?? '').trim();
        if (!v || t === 'skip') continue;
        if (t === 'full_name' || t === 'phone') rec[t] = v;
        else if (t.startsWith('p:')) rec.property[t.slice(2)] = v;
        else rec.extra[h] = v;
      }
      const n = normalizePhone(rec.phone ?? '');
      if (!rec.phone) return problems.push({ row: i + 2, reason: 'Missing phone number' });
      if (n.length < 7 || n.length > 15) return problems.push({ row: i + 2, reason: 'Phone number looks wrong' });
      if (seen.has(n)) return problems.push({ row: i + 2, reason: 'Same number appears twice in file' });
      seen.add(n);
      rec.phone_normalized = n;
      records.push(rec);
    });

    let added = 0;
    for (let i = 0; i < records.length; i += 500) {
      const chunk = records.slice(i, i + 500);
      const { data, error } = await supabase.from('campaign_contacts')
        .upsert(chunk, { onConflict: 'campaign_id,phone_normalized', ignoreDuplicates: true }).select('id');
      if (error) { toast.error(error.message); break; }
      added += data?.length ?? 0;
    }
    const already = records.length - added;
    if (already > 0) problems.push({ row: 0, reason: `${already} number(s) were already in this campaign` });
    setResult({ added, problems });
    setBusy(false);
    onDone();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) reset(); onOpenChange(o); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Upload contact list</DialogTitle></DialogHeader>

        {result ? (
          <div className="space-y-3">
            <p className="text-lg font-medium">{result.added} contacts added to this campaign</p>
            {result.problems.length > 0 && (
              <ScrollArea className="max-h-64 rounded border p-3 text-sm">
                {result.problems.map((p, i) => (
                  <div key={i}>{p.row ? `Row ${p.row}: ` : ''}{p.reason}</div>
                ))}
              </ScrollArea>
            )}
          </div>
        ) : !rows.length ? (
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed p-10 text-center hover:bg-muted">
            <Upload className="h-8 w-8 text-muted-foreground" />
            <span className="font-medium">Choose a CSV or Excel file</span>
            <span className="text-xs text-muted-foreground">Only the phone number is required. Campaign details don't need repeating on each row.</span>
            <input type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{rows.length} rows found. Match each column:</p>
            <ScrollArea className="max-h-[50vh] pr-3">
              <div className="space-y-2">
                {headers.map((h) => (
                  <div key={h} className="grid grid-cols-2 items-center gap-3">
                    <div>
                      <Label className="font-medium">{h}</Label>
                      <div className="truncate text-xs text-muted-foreground">e.g. {rows[0][h] || '—'}</div>
                    </div>
                    <Select value={map[h]} onValueChange={(v) => setMap({ ...map, [h]: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{TARGETS.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </div>
        )}

        <DialogFooter>
          {result ? (
            <Button onClick={() => { reset(); onOpenChange(false); }}>Done</Button>
          ) : rows.length > 0 && (
            <>
              <Button variant="outline" onClick={reset}>Choose another file</Button>
              <Button onClick={doImport} disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Add contacts</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
