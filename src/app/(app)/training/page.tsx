import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { fmtDate } from '@/lib/format';
import Flash from '@/app/flash';
import { createSession } from './actions';
export default async function Training({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  const [{ data: cohorts }, { data: sessions }] = await Promise.all([
    db.from('programme_cohorts').select('id,name').order('start_date', { ascending: false }),
    db.from('training_sessions').select('id,title,session_date,facilitator,cohort:programme_cohorts(name)').order('session_date', { ascending: false })]);
  return (<div className="space-y-4"><h1 className="text-xl font-bold">Training Management</h1><Flash ok={sp.ok} err={sp.err} />
    {s.permissions.includes('training.manage') && <form action={createSession} className="flex flex-wrap items-end gap-2 rounded-xl border bg-white p-3">
      <label className="text-xs">Topic<input name="title" className="input" required /></label>
      <label className="text-xs">Date<input type="date" name="date" className="input" required /></label>
      <label className="text-xs">Facilitator<input name="facilitator" className="input" /></label>
      <label className="text-xs">Cohort<select name="cohort" className="input">{(cohorts ?? []).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <button className="btn">Add session</button></form>}
    <div className="overflow-x-auto rounded-xl border bg-white"><table className="w-full text-left text-sm"><tbody>
      {(sessions ?? []).map(x => <tr key={x.id} className="border-t"><td className="px-3 py-2">{fmtDate(x.session_date)}</td><td className="px-3 py-2">{x.title}</td><td className="px-3 py-2">{(x as any).cohort?.name}</td><td className="px-3 py-2">{x.facilitator}</td><td className="px-3 py-2"><Link className="text-brand underline" href={`/training/${x.id}`}>Attendance</Link></td></tr>)}
      {!sessions?.length && <tr><td className="px-3 py-6 text-center text-slate-400">No sessions yet.</td></tr>}</tbody></table></div></div>);
}
