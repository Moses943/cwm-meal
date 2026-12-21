import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { enrolledWidows, label } from '@/lib/data';
import { fmtDate } from '@/lib/format';
import Flash from '@/app/flash';
import { Page, FormBar, Field, Pick, Table, Td, Empty, Card } from '@/components/ui';
import { requestGraduation, decideGraduation } from '../actions';
const P = '/graduation';
export default async function Graduation({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  const [widows, { data }] = await Promise.all([enrolledWidows(db), db.from('graduations').select('*,beneficiary:beneficiaries(beneficiary_no,full_name),cohort:programme_cohorts(name)').order('created_at', { ascending: false })]);
  const busy = new Set((data ?? []).filter(g => g.status !== 'rejected').map(g => g.beneficiary_id));
  const todo = widows.filter(w => !busy.has(w.id));
  const pending = (data ?? []).filter(g => g.status === 'requested');
  return (<Page title="Graduation Management"><Flash ok={sp.ok} err={sp.err} />
    {(s.permissions.includes('me.manage') || s.permissions.includes('enrolment.request')) && <FormBar action={requestGraduation} path={P} button="Request graduation">
      <Field label="Widow"><Pick name="beneficiary" items={todo.map(w => ({ id: w.id, text: label(w) }))} /></Field></FormBar>}
    {!!pending.length && <Card><h2 className="mb-2 font-semibold">Waiting for approval</h2>{pending.map((g: any) => <form key={g.id} action={decideGraduation} className="mb-2 flex flex-wrap items-center gap-2 text-sm">
      <input type="hidden" name="_path" value={P} /><input type="hidden" name="id" value={g.id} />
      <span className="flex-1">{g.beneficiary?.beneficiary_no} · {g.beneficiary?.full_name} · {g.cohort?.name}{g.requested_by === s.id && <em className="ml-2 text-xs text-amber-600">your request – someone else must approve</em>}</span>
      {s.permissions.includes('graduation.approve') && (g.requested_by !== s.id || s.role === 'project_director') && <><input name="reason" placeholder="Reason (if rejecting)" className="input w-44" /><button name="decision" value="approve" className="btn">Approve</button><button name="decision" value="reject" className="rounded-md border px-3 py-1.5 text-sm">Reject</button></>}</form>)}</Card>}
    <Empty n={data?.length ?? 0} text="No graduation requests yet." />
    {!!data?.length && <Table head={['Widow', 'Cohort', 'Status', 'Date', 'Certificate']}>{data.map((g: any) => <tr key={g.id}><Td>{g.beneficiary?.beneficiary_no} · {g.beneficiary?.full_name}</Td><Td>{g.cohort?.name}</Td><Td className="capitalize">{g.status}{g.decision_reason && <span className="text-xs text-slate-500"> ({g.decision_reason})</span>}</Td><Td>{fmtDate(g.graduation_date)}</Td><Td>{g.certificate_no}</Td></tr>)}</Table>}
  </Page>);
}
