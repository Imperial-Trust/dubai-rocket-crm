import { useMemo, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Download } from 'lucide-react';
import { format } from 'date-fns';
import type { CampaignContact } from './campaignConfig';

type Group = { key: string; label: string; reason: string; tone: 'ok' | 'wait' | 'stop' };

const GROUPS: Group[] = [
  { key: 'spoke', label: 'Called — answered', reason: 'Owner picked up and spoke with Adam', tone: 'ok' },
  { key: 'calling', label: 'On a call now', reason: 'Call in progress', tone: 'ok' },
  { key: 'retry', label: 'Called — no answer, will retry', reason: 'Will be called again on the retry schedule', tone: 'wait' },
  { key: 'waiting', label: 'Not called yet — in queue', reason: 'Waiting for its turn in the list', tone: 'wait' },
  { key: 'gave_up', label: 'Will not be called — no answer after all tries', reason: 'Reached the maximum number of attempts', tone: 'stop' },
  { key: 'dnc', label: 'Will not be called — do not contact', reason: 'Owner asked not to be called, or number is on the opt-out list', tone: 'stop' },
  { key: 'held', label: 'On hold — already spoke in another campaign', reason: 'Needs your approval before calling again', tone: 'stop' },
  { key: 'no_phone', label: 'Will not be called — no usable number', reason: 'Missing or invalid phone number / no country code', tone: 'stop' },
  { key: 'skipped', label: 'Will not be called — skipped', reason: 'Skipped by the system', tone: 'stop' },
  { key: 'skipped_country', label: 'Will not be called — country not allowed', reason: 'Twilio has no calling permission for this country', tone: 'stop' },
];

function classify(c: CampaignContact): { key: string; detail: string } {
  const outcome = (c as any).last_outcome as string | null;
  const phoneOk = /^\+\d{8,15}$/.test(c.phone_normalized || '');
  if (c.status === 'called') return { key: 'spoke', detail: '' };
  if (c.status === 'calling') return { key: 'calling', detail: '' };
  if (c.status === 'do_not_call' || c.do_not_contact) return { key: 'dnc', detail: '' };
  if (c.status === 'held_duplicate') return { key: 'held', detail: '' };
  if (c.status === 'unreachable') return { key: 'gave_up', detail: outcome ? outcome.replace(/_/g, ' ') : '' };
  if (c.status === 'skipped_country') return { key: 'skipped_country', detail: outcome ? outcome.replace(/_/g, ' ') : '' };
  if (c.status === 'skipped') return { key: phoneOk ? 'skipped' : 'no_phone', detail: outcome ? outcome.replace(/_/g, ' ') : '' };
  if (!phoneOk) return { key: 'no_phone', detail: '' };
  if (c.attempts > 0) return { key: 'retry', detail: outcome ? `Last: ${outcome.replace(/_/g, ' ')}` : '' };
  return { key: 'waiting', detail: '' };
}

const toneClass = { ok: 'text-primary', wait: 'text-muted-foreground', stop: 'text-destructive' };

export function CallReport({ contacts, campaignName }: { contacts: CampaignContact[]; campaignName: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(() => contacts.map((c) => ({ c, ...classify(c) })), [contacts]);
  const byGroup = useMemo(() => {
    const m: Record<string, typeof rows> = {};
    rows.forEach((r) => (m[r.key] ??= []).push(r));
    return m;
  }, [rows]);

  const download = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['Name', 'Phone', 'Category', 'Reason', 'Detail', 'Attempts', 'Last attempt'].join(',')];
    rows.forEach(({ c, key, detail }) => {
      const g = GROUPS.find((x) => x.key === key)!;
      lines.push([c.full_name, c.phone, g.label, g.reason, detail, c.attempts, c.last_attempt_at ? format(new Date(c.last_attempt_at), 'yyyy-MM-dd HH:mm') : ''].map(esc).join(','));
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${campaignName.replace(/[^\w-]+/g, '_')}_call_report.csv`;
    a.click();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{contacts.length} contacts. Tap a row to see the people in it.</p>
        <Button size="sm" variant="outline" onClick={download}><Download className="me-1 h-4 w-4" />Download CSV</Button>
      </div>
      {GROUPS.map((g) => {
        const list = byGroup[g.key] ?? [];
        if (!list.length) return null;
        const isOpen = open === g.key;
        return (
          <Card key={g.key}>
            <CardContent className="p-0">
              <button className="flex w-full items-center justify-between gap-3 p-4 text-start" onClick={() => setOpen(isOpen ? null : g.key)}>
                <div>
                  <div className={`font-medium ${toneClass[g.tone]}`}>{g.label}</div>
                  <div className="text-xs text-muted-foreground">{g.reason}</div>
                </div>
                <div className="text-2xl font-semibold">{list.length}</div>
              </button>
              {isOpen && (
                <div className="max-h-96 overflow-auto border-t">
                  <Table>
                    <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Phone</TableHead><TableHead>Tries</TableHead><TableHead>Last try</TableHead><TableHead>Detail</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {list.slice(0, 500).map(({ c, detail }) => (
                        <TableRow key={c.id}>
                          <TableCell>{c.full_name || '—'}</TableCell>
                          <TableCell className="whitespace-nowrap">{c.phone}</TableCell>
                          <TableCell>{c.attempts}</TableCell>
                          <TableCell className="whitespace-nowrap text-xs">{c.last_attempt_at ? format(new Date(c.last_attempt_at), 'dd MMM HH:mm') : '—'}</TableCell>
                          <TableCell className="text-xs capitalize text-muted-foreground">{detail || '—'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {list.length > 500 && <p className="p-3 text-xs text-muted-foreground">Showing first 500 — download the CSV for the full list.</p>}
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
