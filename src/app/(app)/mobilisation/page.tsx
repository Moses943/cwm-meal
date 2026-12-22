import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { fmtDate } from '@/lib/format';
import Flash from '@/app/flash';
import { Page, FormBar, Field, Table, Td, Empty } from '@/components/ui';
import { addContact, setContactStatus } from '../actions';
import ChangeButtons from '@/components/change-buttons';
import { pendingIds } from '@/lib/changes';
const P = '/mobilisation';
export default async function Mobilisation({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  const { data } = await db.from('mobilisation_contacts').select('*').order('created_at', { ascending: false }).limit(300);
  const can = s.permissions.includes('beneficiary.register'); const pend = await pendingIds(db, 'mobilisation_contacts');
  const count = (st: string) => (data ?? []).filter(c => c.status === st).length;
  return (<Page title="Widows Mobilisation"><Flash ok={sp.ok} err={sp.err} />
    <p className="text-sm text-slate-600">Contacted {count('contacted')} · Interested {count('interested')} · Registered {count('registered')} · Declined {count('declined')}</p>
    {can && <FormBar action={addContact} path={P} button="Save contact">
      <Field label="Full name"><input name="full_name" className="input" required /></Field><Field label="Phone"><input name="phone" className="input" /></Field>
      <Field label="Community"><input name="community" className="input" /></Field><Field label="District"><input name="district" className="input" /></Field>
      <Field label="How reached"><input name="source" className="input" placeholder="Church, home visit…" /></Field><Field label="Notes"><input name="notes" className="input" /></Field></FormBar>}
    <Empty n={data?.length ?? 0} text="No contacts yet." />
    {!!data?.length && <Table head={['Name', 'Phone', 'Community', 'Reached', 'Date', 'Status', 'Edit / Delete']}>{data.map(c => <tr key={c.id}><Td>{c.full_name}</Td><Td>{c.phone}</Td><Td>{c.community}</Td><Td>{c.source}</Td><Td>{fmtDate(c.created_at)}</Td>
      <Td>{can ? <form action={setContactStatus} className="flex gap-1"><input type="hidden" name="_path" value={P} /><input type="hidden" name="id" value={c.id} />
        <select name="status" defaultValue={c.status} className="input"><option>contacted</option><option>interested</option><option>registered</option><option>declined</option></select><button className="rounded-md border px-2 text-xs">Save</button></form> : c.status}</Td>
      <Td>{can && <ChangeButtons table="mobilisation_contacts" id={c.id} label={c.full_name} path={P} pending={pend.has(c.id)} fields={[{ name: 'full_name', label: 'Name', value: c.full_name }, { name: 'phone', label: 'Phone', value: c.phone }, { name: 'community', label: 'Community', value: c.community }, { name: 'district', label: 'District', value: c.district }, { name: 'source', label: 'How reached', value: c.source }, { name: 'notes', label: 'Notes', value: c.notes, type: 'textarea' }]} />}</Td></tr>)}</Table>}
    {can && <p className="text-xs text-slate-500">When a widow is ready, register her under Beneficiary Registration, then set her status to “registered” here.</p>}
  </Page>);
}
