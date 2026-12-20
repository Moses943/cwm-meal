import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { fmtDate } from '@/lib/format';
import Flash from '@/app/flash';
import { recordFood } from './actions';
export default async function Food({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  const [{ data: enr }, { data: rows }] = await Promise.all([
    db.from('enrolments').select('cohort_id,beneficiary:beneficiaries(id,beneficiary_no,full_name)').eq('status', 'approved'),
    db.from('food_distributions').select('id,distribution_date,package,notes,beneficiary:beneficiaries(beneficiary_no,full_name)').order('distribution_date', { ascending: false }).limit(300)]);
  const today = new Date().toISOString().slice(0, 10);
  return (<div className="space-y-4"><h1 className="text-xl font-bold">Food Package Distribution</h1><Flash ok={sp.ok} err={sp.err} />
    {s.permissions.includes('food.record') && <form action={recordFood} className="flex flex-wrap items-end gap-2 rounded-xl border bg-white p-3">
      <label className="text-xs">Widow<select name="who" className="input">{(enr ?? []).map((e: any) => <option key={e.beneficiary.id} value={`${e.beneficiary.id}|${e.cohort_id}`}>{e.beneficiary.beneficiary_no} · {e.beneficiary.full_name}</option>)}</select></label>
      <label className="text-xs">Date<input type="date" name="date" max={today} defaultValue={today} className="input" required /></label>
      <label className="text-xs">Package<input name="package" defaultValue="Food package" className="input" /></label>
      <label className="text-xs">Notes<input name="notes" className="input" /></label><button className="btn">Record</button></form>}
    <div className="overflow-x-auto rounded-xl border bg-white"><table className="w-full text-left text-sm"><tbody>
      {(rows ?? []).map((r: any) => <tr key={r.id} className="border-t"><td className="px-3 py-2">{fmtDate(r.distribution_date)}</td><td className="px-3 py-2">{r.beneficiary?.beneficiary_no} · {r.beneficiary?.full_name}</td><td className="px-3 py-2">{r.package}</td><td className="px-3 py-2 text-xs text-slate-500">{r.notes}</td></tr>)}
      {!rows?.length && <tr><td className="px-3 py-6 text-center text-slate-400">No distributions yet.</td></tr>}</tbody></table></div></div>);
}
