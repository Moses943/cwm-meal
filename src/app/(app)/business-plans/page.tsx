import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { enrolledWidows, label } from '@/lib/data';
import { zmw } from '@/lib/format';
import Flash from '@/app/flash';
import { Page, FormBar, Field, Table, Td, Empty, Pick, Card } from '@/components/ui';
import { addPlan, decidePlan } from '../actions';
const P = '/business-plans';
export default async function Plans({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  const [widows, { data }] = await Promise.all([enrolledWidows(db), db.from('business_plans').select('*,beneficiary:beneficiaries(beneficiary_no,full_name)').order('created_at', { ascending: false })]);
  const pending = (data ?? []).filter(p => p.status === 'submitted');
  return (<Page title="Business Planning"><Flash ok={sp.ok} err={sp.err} />
    {s.permissions.includes('business.manage') && <FormBar action={addPlan} path={P} button="Submit plan">
      <Field label="Widow"><Pick name="beneficiary" items={widows.map(w => ({ id: w.id, text: label(w) }))} /></Field>
      <Field label="Business name"><input name="name" className="input" required /></Field><Field label="Type"><input name="type" className="input" placeholder="Tailoring, farming…" /></Field>
      <Field label="Start-up cost (ZMW)"><input type="number" min="0" step="0.01" name="cost" className="input w-32" /></Field>
      <Field label="Expected monthly income"><input type="number" min="0" step="0.01" name="income" className="input w-32" /></Field>
      <Field label="Summary"><input name="summary" className="input" /></Field></FormBar>}
    {!!pending.length && <Card><h2 className="mb-2 font-semibold">Waiting for approval</h2>{pending.map((p: any) => <form key={p.id} action={decidePlan} className="mb-2 flex flex-wrap items-center gap-2 text-sm">
      <input type="hidden" name="_path" value={P} /><input type="hidden" name="id" value={p.id} />
      <span className="flex-1">{p.beneficiary?.full_name} · {p.business_name} · cost {zmw(p.startup_cost_zmw)} · expects {zmw(p.expected_monthly_income_zmw)}/month{p.created_by === s.id && <em className="ml-2 text-xs text-amber-600">your plan – someone else must approve</em>}</span>
      {s.permissions.includes('business.approve') && (p.created_by !== s.id || s.role === 'project_director') && <><input name="reason" placeholder="Reason (if rejecting)" className="input w-44" /><button name="decision" value="approve" className="btn">Approve</button><button name="decision" value="reject" className="rounded-md border px-3 py-1.5 text-sm">Reject</button></>}</form>)}</Card>}
    <Empty n={data?.length ?? 0} text="No business plans yet." />
    {!!data?.length && <Table head={['Widow', 'Business', 'Cost', 'Expected income', 'Status']}>{data.map((p: any) => <tr key={p.id}><Td>{p.beneficiary?.beneficiary_no} · {p.beneficiary?.full_name}</Td><Td>{p.business_name}</Td><Td>{zmw(p.startup_cost_zmw)}</Td><Td>{zmw(p.expected_monthly_income_zmw)}</Td><Td className="capitalize">{p.status}{p.decision_reason && <span className="text-xs text-slate-500"> ({p.decision_reason})</span>}</Td></tr>)}</Table>}
  </Page>);
}
