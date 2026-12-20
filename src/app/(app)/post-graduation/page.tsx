import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { allWidows, label } from '@/lib/data';
import { fmtDate, zmw } from '@/lib/format';
import Flash from '@/app/flash';
import { Page, FormBar, Field, Pick, Table, Td, Empty } from '@/components/ui';
import { addPostGrad } from '../actions';
const P = '/post-graduation';
export default async function PostGrad({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  const [widows, { data }] = await Promise.all([allWidows(db), db.from('post_graduation_checks').select('*,beneficiary:beneficiaries(beneficiary_no,full_name)').order('check_date', { ascending: false })]);
  const grads = widows.filter(w => ['graduated', 'post_graduation'].includes(w.status));
  const today = new Date().toISOString().slice(0, 10);
  return (<Page title="Post-Graduation Monitoring"><Flash ok={sp.ok} err={sp.err} />
    {s.permissions.includes('me.manage') && <FormBar action={addPostGrad} path={P} button="Save check">
      <Field label="Graduate"><Pick name="beneficiary" items={grads.map(w => ({ id: w.id, text: label(w) }))} /></Field>
      <Field label="Check"><select name="months" className="input"><option value="3">3 months after</option><option value="6">6 months after</option><option value="12">12 months after</option></select></Field>
      <Field label="Date"><input type="date" name="date" max={today} defaultValue={today} className="input" /></Field>
      <Field label="Income (ZMW)"><input type="number" min="0" step="0.01" name="income" className="input w-28" /></Field>
      <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="running" /> Business running</label>
      <Field label="Notes"><input name="notes" className="input" /></Field></FormBar>}
    <Empty n={data?.length ?? 0} text="No post-graduation checks yet." />
    {!!data?.length && <Table head={['Date', 'Graduate', 'Check', 'Business', 'Income', 'Notes']}>{data.map((c: any) => <tr key={c.id}><Td>{fmtDate(c.check_date)}</Td><Td>{c.beneficiary?.beneficiary_no} · {c.beneficiary?.full_name}</Td><Td>{c.months_after} months</Td><Td>{c.business_running ? 'Running' : 'Not running'}</Td><Td>{c.monthly_income_zmw == null ? '' : zmw(c.monthly_income_zmw)}</Td><Td>{c.notes}</Td></tr>)}</Table>}
  </Page>);
}
