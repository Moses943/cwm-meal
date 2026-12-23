import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { zmw } from '@/lib/format';
import Flash from '@/app/flash';
import AutoRefresh from '@/components/auto-refresh';
import { recordPayment, approvePayment, reversePayment } from './actions';
export default async function Welfare({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  const [{ data: roster, error: rerr }, { data: pays }] = await Promise.all([
    db.rpc('payment_roster'),
    db.from('welfare_payments').select('id,month,amount_zmw,status,recorded_by,reversal_reason,beneficiary_id').order('month', { ascending: false }).limit(300)]);
  const names = new Map<string, string>(((roster ?? []) as any[]).map((e: any) => [e.beneficiary_id, `${e.beneficiary_no} · ${e.full_name}`] as [string, string]));
  const can = (p: string) => s.permissions.includes(p);
  const total = (pays ?? []).filter(p => p.status !== 'reversed').reduce((a, p) => a + Number(p.amount_zmw), 0);
  const thisMonth = new Date().toISOString().slice(0, 7);
  return (<div className="space-y-4"><AutoRefresh seconds={20} /><h1 className="text-xl font-bold">Welfare Support</h1><Flash ok={sp.ok} err={sp.err} />
    <p className="text-sm">Total recorded (not reversed): <b>{zmw(total)}</b></p>
    {can('finance.record') && !(roster ?? []).length && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{rerr ? `The list of widows could not be loaded (${rerr.message}). The Director must expose the function payment_roster in Supabase › Data API and reload the schema.` : 'No widow is enrolled in a cohort yet, so there is nobody to pay. Register widows, choose a cohort on the registration form (or use Programme Enrolment), then they will appear in these lists.'}</p>}
    {can('finance.record') && <form action={recordPayment} className="flex flex-wrap items-end gap-2 rounded-xl border bg-white p-3">
      <label className="text-xs">Widow<select name="beneficiary" className="input min-w-[12rem]" required defaultValue=""><option value="" disabled>{(roster ?? []).length ? 'Choose a widow…' : 'No one available yet'}</option>{(roster ?? []).map((e: any) => <option key={e.beneficiary_id + e.cohort_id} value={e.beneficiary_id}>{e.beneficiary_no} · {e.full_name}</option>)}</select></label>
      <label className="text-xs">Cohort<select name="cohort" className="input min-w-[9rem]" required defaultValue=""><option value="" disabled>{(roster ?? []).length ? 'Choose…' : '–'}</option>{[...new Map<string, string>(((roster ?? []) as any[]).map((e: any) => [e.cohort_id, e.cohort_name] as [string, string])).entries()].map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
      <label className="text-xs">Month<input type="month" name="month" defaultValue={thisMonth} className="input" required /></label>
      <label className="text-xs">Amount (ZMW)<input type="number" name="amount" defaultValue={500} min={1} step="0.01" className="input w-28" required /></label>
      <button className="btn">Record payment</button></form>}
    <div className="overflow-x-auto rounded-xl border bg-white"><table className="w-full text-left text-sm"><tbody>
      {(pays ?? []).map((p: any) => <tr key={p.id} className="border-t"><td className="px-3 py-2">{p.month.slice(0, 7)}</td><td className="px-3 py-2">{names.get(p.beneficiary_id) ?? '–'}</td><td className="px-3 py-2">{zmw(p.amount_zmw)}</td><td className="px-3 py-2 capitalize">{p.status}{p.reversal_reason && <span className="text-xs text-slate-500"> ({p.reversal_reason})</span>}</td>
        <td className="px-3 py-2">{can('finance.approve') && p.status !== 'reversed' && <form className="flex gap-1">
          {p.status === 'recorded' && p.recorded_by !== s.id && <button formAction={approvePayment} name="id" value={p.id} className="btn">Approve</button>}
          <input name="reason" placeholder="Reason to reverse" className="input w-36" /><button formAction={reversePayment} name="id" value={p.id} className="rounded-md border px-2 text-xs">Reverse</button></form>}</td></tr>)}
      {!pays?.length && <tr><td className="px-3 py-6 text-center text-slate-400">No payments yet.</td></tr>}</tbody></table></div></div>);
}
