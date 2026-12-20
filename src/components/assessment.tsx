import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { allWidows, label } from '@/lib/data';
import { fmtDate, zmw } from '@/lib/format';
import Flash from '@/app/flash';
import { Page, FormBar, Field, Table, Td, Empty, Pick } from '@/components/ui';
import { saveAssessment } from '@/app/(app)/actions';
export default async function AssessmentView({ kind, searchParams }: { kind: 'baseline' | 'endline'; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer(); const P = `/${kind}`;
  const [widows, { data }] = await Promise.all([allWidows(db),
    db.from('assessments').select('*,beneficiary:beneficiaries(beneficiary_no,full_name)').eq('kind', kind).order('assessed_on', { ascending: false })]);
  const done = new Set((data ?? []).map(a => a.beneficiary_id));
  const todo = widows.filter(w => !done.has(w.id) && (kind === 'baseline' || ['enrolled', 'active', 'graduated', 'post_graduation'].includes(w.status)));
  return (<Page title={kind === 'baseline' ? 'Baseline Questionnaires' : 'Endline Assessment'}><Flash ok={sp.ok} err={sp.err} />
    {s.permissions.includes('me.manage') && <form action={saveAssessment} className="grid gap-2 rounded-xl border bg-white p-3 sm:grid-cols-2 lg:grid-cols-4">
      <input type="hidden" name="_path" value={P} /><input type="hidden" name="kind" value={kind} />
      <Field label="Widow"><Pick name="beneficiary" items={todo.map(w => ({ id: w.id, text: label(w) }))} /></Field>
      <Field label="Monthly income (ZMW)"><input type="number" min="0" step="0.01" name="income" className="input" required /></Field>
      <Field label="People in household"><input type="number" min="0" name="household" className="input" /></Field>
      <Field label="Meals per day"><input type="number" min="0" max="10" name="meals" className="input" /></Field>
      <Field label="Savings (ZMW)"><input type="number" min="0" step="0.01" name="savings" className="input" /></Field>
      <Field label="Skills (1–5)"><input type="number" min="1" max="5" name="skills" className="input" /></Field>
      <Field label="Confidence (1–5)"><input type="number" min="1" max="5" name="confidence" className="input" /></Field>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="has_business" /> Has a business</label>
      <div className="sm:col-span-2 lg:col-span-4"><Field label="Notes"><input name="notes" className="input" /></Field></div>
      <button className="btn sm:col-span-2 lg:col-span-4">Save {kind}</button></form>}
    <Empty n={data?.length ?? 0} text={`No ${kind} assessments yet.`} />
    {!!data?.length && <Table head={['Widow', 'Date', 'Income', 'Household', 'Meals/day', 'Savings', 'Skills', 'Confidence', 'Business']}>{data.map((a: any) => <tr key={a.id}>
      <Td>{a.beneficiary?.beneficiary_no} · {a.beneficiary?.full_name}</Td><Td>{fmtDate(a.assessed_on)}</Td><Td>{zmw(a.monthly_income_zmw)}</Td><Td>{a.household_size}</Td><Td>{a.meals_per_day}</Td><Td>{zmw(a.savings_zmw)}</Td><Td>{a.skills_score}</Td><Td>{a.confidence_score}</Td><Td>{a.has_business ? 'Yes' : 'No'}</Td></tr>)}</Table>}
  </Page>);
}
