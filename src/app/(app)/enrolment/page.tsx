import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { fmtDate } from '@/lib/format';
import Flash from '@/app/flash';
import { createCohort, requestEnrolment, decideEnrolment } from './actions';

export default async function Enrolment({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams;
  const db = await supabaseServer();
  const [{ data: cohorts }, { data: enr }, { data: regs }] = await Promise.all([
    db.from('programme_cohorts').select('id,name,target_beneficiaries,start_date,end_date').order('start_date', { ascending: false }),
    db.from('enrolments').select('id,status,cohort_id,requested_by,decision_reason,beneficiary:beneficiaries(beneficiary_no,full_name),cohort:programme_cohorts(name)').order('created_at', { ascending: false }),
    db.from('beneficiaries').select('id,beneficiary_no,full_name').eq('status', 'registered').eq('is_archived', false).order('beneficiary_no'),
  ]);
  const can = (p: string) => s.permissions.includes(p);
  const used = (id: string) => (enr ?? []).filter(e => e.cohort_id === id && ['requested', 'approved'].includes(e.status)).length;
  const nm = (e: any) => `${e.beneficiary?.beneficiary_no} · ${e.beneficiary?.full_name}`;
  const pending = (enr ?? []).filter(e => e.status === 'requested');
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold">Programme Enrolment</h1>
      <Flash ok={sp.ok} err={sp.err} />
      <div className="grid gap-3 md:grid-cols-2">
        {(cohorts ?? []).map(c => (<div key={c.id} className="rounded-xl border bg-white p-3">
          <div className="font-semibold">{c.name}</div><div className="text-xs text-slate-500">{fmtDate(c.start_date)} – {fmtDate(c.end_date)}</div>
          <div className="mt-2 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-brand" style={{ width: `${Math.min(100, (used(c.id) / c.target_beneficiaries) * 100)}%` }} /></div>
          <div className="mt-1 text-xs">{used(c.id)} of {c.target_beneficiaries} places used</div></div>))}
        {!cohorts?.length && <p className="text-sm text-slate-400">No cohort yet.</p>}
      </div>
      {can('settings.manage') && <form action={createCohort} className="flex flex-wrap items-end gap-2 rounded-xl border bg-white p-3">
        <label className="text-xs">Cohort name<input name="name" className="input" placeholder="Cohort 1" required /></label>
        <label className="text-xs">Start date<input type="date" name="start" className="input" required /></label>
        <label className="text-xs">Places<input type="number" name="target" defaultValue={20} min={1} className="input w-24" /></label>
        <button className="btn">Create cohort</button></form>}
      {can('enrolment.request') && <form action={requestEnrolment} className="flex flex-wrap items-end gap-2 rounded-xl border bg-white p-3">
        <label className="text-xs">Widow<select name="beneficiary" className="input" required>{(regs ?? []).map(b => <option key={b.id} value={b.id}>{b.beneficiary_no} · {b.full_name}</option>)}</select></label>
        <label className="text-xs">Cohort<select name="cohort" className="input" required>{(cohorts ?? []).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <button className="btn">Request enrolment</button></form>}
      <section><h2 className="mb-2 font-semibold">Waiting for approval</h2>
        {pending.map(e => (<form key={e.id} action={decideEnrolment} className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border bg-white p-3 text-sm">
          <input type="hidden" name="id" value={e.id} /><span className="flex-1">{nm(e)} → {(e as any).cohort?.name}{e.requested_by === s.id && <em className="ml-2 text-xs text-amber-600">your request – someone else must approve</em>}</span>
          {can('enrolment.approve') && (e.requested_by !== s.id || s.role === 'project_director') && <><input name="reason" placeholder="Reason (if rejecting)" className="input w-48" />
            <button name="decision" value="approve" className="btn">Approve</button><button name="decision" value="reject" className="rounded-md border px-3 py-1.5 text-sm">Reject</button></>}</form>))}
        {!pending.length && <p className="text-sm text-slate-400">Nothing waiting.</p>}</section>
      <section><h2 className="mb-2 font-semibold">All enrolments</h2>
        <div className="overflow-x-auto rounded-xl border bg-white"><table className="w-full text-left text-sm"><tbody>
          {(enr ?? []).map(e => <tr key={e.id} className="border-t"><td className="px-3 py-2">{nm(e)}</td><td className="px-3 py-2">{(e as any).cohort?.name}</td><td className="px-3 py-2 capitalize">{e.status}</td><td className="px-3 py-2 text-xs text-slate-500">{e.decision_reason}</td></tr>)}
          {!enr?.length && <tr><td className="px-3 py-6 text-center text-slate-400">No enrolments yet.</td></tr>}</tbody></table></div></section>
    </div>);
}
