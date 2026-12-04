import { useState, useCallback } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { Loader2, Upload, FileSpreadsheet, Check, AlertTriangle, ArrowRight } from 'lucide-react';
import * as XLSX from 'xlsx';

interface ExcelImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImportComplete?: (result: { newLeads: number; duplicates: number; errors: number }) => void;
  mode?: 'leads' | 'mass_email';
  onEmailListReady?: (contacts: { name: string; email: string; phone?: string }[]) => void;
}

const LEAD_FIELDS = [
  { value: '', label: 'Skip this column' },
  { value: 'full_name', label: 'Full Name *' },
  { value: 'phone', label: 'Phone *' },
  { value: 'email', label: 'Email' },
  { value: 'nationality', label: 'Nationality' },
  { value: 'language', label: 'Language' },
  { value: 'budget', label: 'Budget' },
  { value: 'budget_min', label: 'Budget Min' },
  { value: 'budget_max', label: 'Budget Max' },
  { value: 'purpose', label: 'Purpose' },
  { value: 'preferred_area', label: 'Preferred Area' },
  { value: 'preferred_unit_type', label: 'Unit Type' },
  { value: 'lead_notes', label: 'Notes' },
  { value: 'source', label: 'Source' },
  { value: 'tags', label: 'Tags (comma-separated)' },
  { value: 'custom_note', label: 'Custom field (saved in notes)' },
];

// Auto-detect column mapping
function autoDetectMapping(headers: string[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const patterns: Record<string, RegExp> = {
    full_name: /^(full[\s_-]?name|name|client[\s_-]?name|contact[\s_-]?name|first[\s_-]?name)$/i,
    phone: /^(phone|mobile|tel|telephone|contact[\s_-]?number|phone[\s_-]?number|mobile[\s_-]?number)$/i,
    email: /^(email|e[\s_-]?mail|email[\s_-]?address)$/i,
    nationality: /^(nationality|country|nation)$/i,
    language: /^(language|lang|preferred[\s_-]?language)$/i,
    budget_min: /^(budget[\s_-]?min|min[\s_-]?budget|minimum[\s_-]?budget)$/i,
    budget_max: /^(budget[\s_-]?max|max[\s_-]?budget|maximum[\s_-]?budget)$/i,
    budget: /^(budget|price|budget[\s_-]?aed)$/i,
    purpose: /^(purpose|type|investment[\s_-]?type)$/i,
    preferred_area: /^(area|preferred[\s_-]?area|location|preferred[\s_-]?location)$/i,
    preferred_unit_type: /^(unit[\s_-]?type|property[\s_-]?type|type[\s_-]?of[\s_-]?unit)$/i,
    lead_notes: /^(notes|comments|remarks|description)$/i,
    source: /^(source|lead[\s_-]?source|channel)$/i,
    tags: /^(tags|labels|categories)$/i,
  };

  for (const header of headers) {
    for (const [field, regex] of Object.entries(patterns)) {
      if (regex.test(header.trim())) {
        mapping[header] = field;
        break;
      }
    }
  }
  return mapping;
}

export function ExcelImportDialog({ open, onOpenChange, onImportComplete, mode = 'leads', onEmailListReady }: ExcelImportDialogProps) {
  const { user } = useAuth();
  const [step, setStep] = useState<'upload' | 'mapping' | 'importing' | 'done'>('upload');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [fileName, setFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<{ newLeads: number; duplicates: number; errors: number; errorLog?: { row: number; error: string }[] } | null>(null);

  const handleFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    const reader = new FileReader();

    reader.onload = (event) => {
      try {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const isCsv = file.name.toLowerCase().endsWith('.csv');
        // raw: true keeps CSV values as typed text (e.g. a leading + on phone numbers)
        const workbook = XLSX.read(data, { type: 'array', raw: isCsv });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const jsonData = XLSX.utils.sheet_to_json<Record<string, string>>(sheet, { defval: '', raw: false });

        if (jsonData.length === 0) {
          toast.error('The file appears to be empty');
          return;
        }

        const fileHeaders = Object.keys(jsonData[0]);
        setHeaders(fileHeaders);
        setRows(jsonData.map(row => {
          const cleaned: Record<string, string> = {};
          for (const key of fileHeaders) {
            cleaned[key] = String(row[key] ?? '');
          }
          return cleaned;
        }));

        // Auto-detect mapping
        const autoMapping = autoDetectMapping(fileHeaders);
        setMapping(autoMapping);
        setStep('mapping');
        toast.success(`Found ${jsonData.length} rows with ${fileHeaders.length} columns`);
      } catch (err) {
        toast.error('Failed to parse the file. Please check the format.');
        console.error('Excel parse error:', err);
      }
    };

    reader.readAsArrayBuffer(file);
  }, []);

  const handleImport = async () => {
    if (!user) return;

    // Validate required fields are mapped
    const mappedFields = Object.values(mapping);
    if (!mappedFields.includes('full_name') || !mappedFields.includes('phone')) {
      toast.error('Name and Phone columns must be mapped');
      return;
    }

    if (mode === 'mass_email') {
      if (!mappedFields.includes('email')) {
        toast.error('Email column must be mapped for mass email');
        return;
      }
      // Extract contacts with emails
      const contacts = rows
        .map(row => {
          const nameCol = Object.entries(mapping).find(([, v]) => v === 'full_name')?.[0];
          const emailCol = Object.entries(mapping).find(([, v]) => v === 'email')?.[0];
          const phoneCol = Object.entries(mapping).find(([, v]) => v === 'phone')?.[0];
          return {
            name: nameCol ? row[nameCol] : '',
            email: emailCol ? row[emailCol] : '',
            phone: phoneCol ? row[phoneCol] : '',
          };
        })
        .filter(c => c.email && c.name);

      onEmailListReady?.(contacts);
      onOpenChange(false);
      resetState();
      return;
    }

    setImporting(true);
    setStep('importing');

    try {
      // Create import record
      const { data: importRecord, error: importError } = await supabase
        .from('contact_imports' as any)
        .insert({
          file_name: fileName,
          total_rows: rows.length,
          status: 'processing',
          column_mapping: mapping,
          created_by: user.id,
        } as any)
        .select()
        .single();

      if (importError) throw importError;

      const { data: response, error } = await supabase.functions.invoke('import-contacts', {
        body: {
          rows,
          columnMapping: Object.fromEntries(Object.entries(mapping).filter(([, v]) => v && v !== 'skip')),
          importId: (importRecord as any).id,
          action: 'save_as_leads',
        },
      });

      if (error) throw error;

      setResult(response);
      setStep('done');
      onImportComplete?.(response);
      toast.success(`${response.newLeads} leads imported successfully`);
    } catch (err) {
      console.error('Import error:', err);
      toast.error('Import failed. Please try again.');
      setStep('mapping');
    } finally {
      setImporting(false);
    }
  };

  const resetState = () => {
    setStep('upload');
    setHeaders([]);
    setRows([]);
    setMapping({});
    setFileName('');
    setResult(null);
  };

  const handleClose = (open: boolean) => {
    if (!open) resetState();
    onOpenChange(open);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[700px] max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" />
            {mode === 'mass_email' ? 'Import Contacts for Mass Email' : 'Import Contacts as Leads'}
          </DialogTitle>
        </DialogHeader>

        {step === 'upload' && (
          <div className="flex flex-col items-center justify-center py-12 gap-4">
            <div className="border-2 border-dashed rounded-xl p-12 text-center hover:border-primary/50 transition-colors cursor-pointer w-full">
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileUpload}
                className="hidden"
                id="excel-upload"
              />
              <label htmlFor="excel-upload" className="cursor-pointer space-y-3 block">
                <Upload className="h-10 w-10 mx-auto text-muted-foreground" />
                <div>
                  <p className="font-medium">Upload a CSV file</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    CSV recommended · Excel (.xlsx, .xls) also works
                  </p>
                </div>
              </label>
            </div>
          </div>
        )}

        {step === 'mapping' && (
          <div className="space-y-4 flex-1 overflow-hidden flex flex-col">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">{fileName}</p>
                <p className="text-xs text-muted-foreground">{rows.length} rows found</p>
              </div>
              <Badge variant="outline">{Object.values(mapping).filter(Boolean).length} columns mapped</Badge>
            </div>

            <ScrollArea className="flex-1 border rounded-lg">
              <div className="p-4 space-y-3">
                {headers.map((header) => (
                  <div key={header} className="flex items-center gap-3">
                    <div className="w-1/3">
                      <Label className="text-sm font-medium">{header}</Label>
                      <p className="text-xs text-muted-foreground truncate">
                        e.g. {rows[0]?.[header] || '—'}
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
                    <Select
                      value={mapping[header] || 'skip'}
                      onValueChange={(val) => setMapping(prev => ({ ...prev, [header]: val === 'skip' ? '' : val }))}
                    >
                      <SelectTrigger className="w-2/3">
                        <SelectValue placeholder="Map to field..." />
                      </SelectTrigger>
                      <SelectContent>
                        {LEAD_FIELDS.map(f => (
                          <SelectItem key={f.value} value={f.value || 'skip'}>
                            {f.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            </ScrollArea>

            <div className="flex justify-between pt-2">
              <Button variant="outline" onClick={resetState}>Back</Button>
              <Button onClick={handleImport}>
                {mode === 'mass_email' ? 'Use for Mass Email' : `Import ${rows.length} Contacts`}
              </Button>
            </div>
          </div>
        )}

        {step === 'importing' && (
          <div className="flex flex-col items-center justify-center py-16 gap-4">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">Importing contacts...</p>
          </div>
        )}

        {step === 'done' && result && (
          <div className="flex flex-col items-center justify-center py-12 gap-6">
            <div className="h-16 w-16 rounded-full bg-primary/10 flex items-center justify-center">
              <Check className="h-8 w-8 text-primary" />
            </div>
            <div className="text-center space-y-2">
              <h3 className="font-semibold text-lg">Import Complete</h3>
              <div className="flex gap-4 justify-center">
                <div className="text-center">
                  <p className="text-2xl font-bold text-primary">{result.newLeads}</p>
                  <p className="text-xs text-muted-foreground">New Leads</p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-bold text-muted-foreground">{result.duplicates}</p>
                  <p className="text-xs text-muted-foreground">Duplicates</p>
                </div>
                {result.errors > 0 && (
                  <div className="text-center">
                    <p className="text-2xl font-bold text-destructive">{result.errors}</p>
                    <p className="text-xs text-muted-foreground">Errors</p>
                  </div>
                )}
              </div>
            </div>
            <p className="text-sm font-medium">{result.newLeads} leads imported successfully</p>
            {result.errorLog && result.errorLog.length > 0 && (
              <div className="w-full space-y-2">
                <p className="text-sm font-medium flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-destructive" />
                  Rows not imported
                </p>
                <ScrollArea className="max-h-48 border rounded-lg">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-start text-muted-foreground border-b">
                        <th className="px-3 py-2 w-20">Row</th>
                        <th className="px-3 py-2">Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.errorLog.map((e, i) => (
                        <tr key={i} className="border-b last:border-0">
                          <td className="px-3 py-1.5">{e.row}</td>
                          <td className="px-3 py-1.5">{e.error}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollArea>
              </div>
            )}
            <Button onClick={() => handleClose(false)}>Done</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
