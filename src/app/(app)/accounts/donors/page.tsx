import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { zmw } from '@/lib/format';
import Flash from '@/app/flash';
import { Page, FormBar, Field, Table, Td, Empty } from '@/components/ui';
import { addDonor } from '../actions';
export default async function Donors({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  const [{ data: d }, { data: r }] = await Promise.all([db.from('donors').select('*').order('name'), db.from('funding_receipts').select('donor_id,amount_zmw').eq('status', 'confirmed')]);
  const tot = new Map<string, number>(); for (const x of r ?? []) tot.set(x.donor_id, (tot.get(x.donor_id) ?? 0) + Number(x.amount_zmw));
  return (<Page title="Donors"><Flash ok={sp.ok} err={sp.err} />
    {s.permissions.includes('finance.record') && <FormBar action={addDonor} path="/accounts/donors" button="Save donor"><Field label="Donor / funding organisation *"><input name="name" required className="input" /></Field>
      <Field label="Type"><select name="type" className="input">{['Individual', 'Organisation', 'Church', 'Government', 'Other'].map(t => <option key={t}>{t}</option>)}</select></Field><Field label="Contact"><input name="contact" className="input" /></Field><Field label="Notes"><input name="notes" className="input" /></Field></FormBar>}
    <Empty n={d?.length ?? 0} text="No donors yet." />
    {!!d?.length && <Table head={['Donor', 'Type', 'Contact', 'Confirmed funding']}>{d.map((x: any) => <tr key={x.id}><Td>{x.name}</Td><Td>{x.donor_type}</Td><Td>{x.contact}</Td><Td>{zmw(tot.get(x.id) ?? 0)}</Td></tr>)}</Table>}</Page>);
}
