import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { fmtDate, zmw } from '@/lib/format';
import Flash from '@/app/flash';
import { Page, FormBar, Field, Table, Td, Empty } from '@/components/ui';
import { addBusiness, closeBusiness } from '../actions';
const P = '/business';
export default async function Business({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  const [{ data: plans }, { data }] = await Promise.all([
    db.from('business_plans').select('id,beneficiary_id,business_name,business_type,beneficiary:beneficiaries(beneficiary_no,full_name)').eq('status', 'approved'),
    db.from('businesses').select('*,beneficiary:beneficiaries(beneficiary_no,full_name)').order('start_date', { ascending: false })]);
  const started = new Set((data ?? []).map(b => b.plan_id));
  const open = (plans ?? []).filter(p => !started.has(p.id));
  const can = s.permissions.includes('business.manage');
  return (<Page title="Business Development"><Flash ok={sp.ok} err={sp.err} />
    <p className="text-sm text-slate-600">Running: {(data ?? []).filter(b => b.status === 'running').length} · Closed: {(data ?? []).filter(b => b.status === 'closed').length}</p>
    {can && <FormBar action={addBusiness} path={P} button="Start business">
      <Field label="Approved plan"><select name="plan" className="input" required>{open.map((p: any) => <option key={p.id} value={`${p.id}|${p.beneficiary_id}|${p.business_name}|${p.business_type ?? ''}`}>{p.beneficiary?.full_name} · {p.business_name}</option>)}</select></Field>
      <Field label="Capital given (ZMW)"><input type="number" min="0" step="0.01" name="capital" className="input w-32" /></Field><Field label="Start date"><input type="date" name="start" className="input" /></Field></FormBar>}
    {can && !open.length && <p className="text-xs text-slate-500">No approved plans waiting. Plans must be approved first under Business Planning.</p>}
    <Empty n={data?.length ?? 0} text="No businesses yet." />
    {!!data?.length && <Table head={['Widow', 'Business', 'Started', 'Capital', 'Status', '']}>{data.map((b: any) => <tr key={b.id}><Td>{b.beneficiary?.beneficiary_no} · {b.beneficiary?.full_name}</Td><Td>{b.name}</Td><Td>{fmtDate(b.start_date)}</Td><Td>{zmw(b.capital_zmw)}</Td><Td className="capitalize">{b.status}</Td>
      <Td>{can && b.status === 'running' && <form action={closeBusiness}><input type="hidden" name="_path" value={P} /><input type="hidden" name="id" value={b.id} /><button className="rounded-md border px-2 text-xs">Mark closed</button></form>}</Td></tr>)}</Table>}
  </Page>);
}
