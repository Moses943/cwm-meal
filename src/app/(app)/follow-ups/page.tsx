import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { enrolledWidows, label } from '@/lib/data';
import { fmtDate, zmw } from '@/lib/format';
import Flash from '@/app/flash';
import { Page, FormBar, Field, Table, Td, Empty, Pick } from '@/components/ui';
import { addFollowUp } from '../actions';
import ChangeButtons from '@/components/change-buttons';
import { pendingIds } from '@/lib/changes';
const P = '/follow-ups';
export default async function FollowUps({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  const [widows, { data }] = await Promise.all([enrolledWidows(db), db.from('follow_ups').select('*,beneficiary:beneficiaries(beneficiary_no,full_name)').order('visit_date', { ascending: false }).limit(300)]);
  const pend = await pendingIds(db, 'follow_ups'); const canEdit = s.permissions.includes('me.manage') || s.permissions.includes('business.manage');
  const today = new Date().toISOString().slice(0, 10);
  return (<Page title="Field Follow-ups"><Flash ok={sp.ok} err={sp.err} />
    {(s.permissions.includes('me.manage') || s.permissions.includes('business.manage')) && <FormBar action={addFollowUp} path={P} button="Save follow-up">
      <Field label="Widow"><Pick name="beneficiary" items={widows.map(w => ({ id: w.id, text: label(w) }))} /></Field>
      <Field label="Date"><input type="date" name="date" max={today} defaultValue={today} className="input" /></Field>
      <Field label="Type"><select name="kind" className="input"><option value="visit">Home visit</option><option value="call">Phone call</option></select></Field>
      <Field label="Income this month (ZMW)"><input type="number" min="0" step="0.01" name="income" className="input w-32" /></Field>
      <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="running" /> Business running</label>
      <Field label="Challenges"><input name="challenges" className="input" /></Field><Field label="Action needed"><input name="action" className="input" /></Field></FormBar>}
    <Empty n={data?.length ?? 0} text="No follow-ups yet." />
    {!!data?.length && <Table head={['Date', 'Widow', 'Type', 'Business', 'Income', 'Challenges', 'Action', 'Edit / Delete']}>{data.map((f: any) => <tr key={f.id}><Td>{fmtDate(f.visit_date)}</Td><Td>{f.beneficiary?.beneficiary_no} · {f.beneficiary?.full_name}</Td><Td className="capitalize">{f.kind}</Td><Td>{f.business_running ? 'Running' : 'Not running'}</Td><Td>{f.monthly_income_zmw == null ? '' : zmw(f.monthly_income_zmw)}</Td><Td>{f.challenges}</Td><Td>{f.action_needed}</Td><Td>{canEdit && <ChangeButtons table="follow_ups" id={f.id} label={`${f.beneficiary?.full_name ?? ''} ${f.visit_date}`} path={P} pending={pend.has(f.id)} fields={[{ name: 'business_running', label: 'Business running', value: f.business_running, type: 'bool' }, { name: 'monthly_income_zmw', label: 'Monthly income (ZMW)', value: f.monthly_income_zmw, type: 'number' }, { name: 'challenges', label: 'Challenges', value: f.challenges, type: 'textarea' }, { name: 'action_needed', label: 'Action needed', value: f.action_needed, type: 'textarea' }]} />}</Td></tr>)}</Table>}
  </Page>);
}
