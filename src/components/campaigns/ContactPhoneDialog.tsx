import { useState } from 'react';
import { Save, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { CampaignContact } from './campaignConfig';
import { contactPhonePatch } from './contactPhone';

export function ContactPhoneDialog({ contact, onClose, onSaved }: { contact: CampaignContact; onClose: () => void; onSaved: () => void }) {
  const [phone, setPhone] = useState(contact.phone);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const patch = contactPhonePatch(phone);
      const { data, error: updateError } = await supabase.from('campaign_contacts').update(patch)
        .eq('id', contact.id).eq('campaign_id', contact.campaign_id)
        .eq('phone_normalized', contact.phone_normalized).neq('status', 'calling').select('id').maybeSingle();
      if (updateError) throw new Error(updateError.code === '23505' ? 'This number already belongs to another contact in this campaign.' : updateError.message);
      if (!data) throw new Error('This contact changed or is on a call. Refresh and try again once the call ends.');
      toast.success('Phone number saved');
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the phone number.');
    } finally { setSaving(false); }
  };

  return <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
    <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-md">
      <DialogHeader><DialogTitle>Edit phone number</DialogTitle><DialogDescription>{contact.full_name || 'Campaign contact'}</DialogDescription></DialogHeader>
      <form onSubmit={save} className="space-y-4">
        <div className="space-y-2"><Label htmlFor="campaign-contact-phone">Phone number</Label>
          <Input id="campaign-contact-phone" type="tel" autoFocus value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+971 58 588 9987" disabled={saving} />
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter><Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" disabled={saving || contact.status === 'calling'}>{saving ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <Save className="me-2 h-4 w-4" />}Save number</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}