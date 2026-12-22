import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { fmtDate } from '@/lib/format';
import Flash from '@/app/flash';
import { decideChange, cancelChange } from './actions';
const T: Record<string, string> = { beneficiaries: 'Widow record', mobilisation_contacts: 'Mobilisation contact', follow_ups: 'Follow-up', budgets: 'Budget line' };
const show = (v: unknown) => (v === null || v === undefined || v === '' ? '(empty)' : String(v));
export default async function Changes({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  const { data } = await db.from('change_requests').select('*').order('requested_at', { ascending: false }).limit(200);
  const { data: people } = await db.from('profiles').select('id,full_name');
  const who = (id?: string | null) => (people ?? []).find(p => p.id === id)?.full_name ?? '–';
  const rows = data ?? []; const pending = rows.filter(r => r.status === 'pending'), done = rows.filter(r => r.status !== 'pending').slice(0, 30);
  const canDecide = s.permissions.includes('changes.approve');
  return (<div className="max-w-3xl space-y-4"><Flash ok={sp.ok} err={sp.err} /><h1 className="text-xl font-bold">Change Requests</h1>
    <p className="text-sm text-slate-600">Edits and deletes wait here. The record keeps its old information until the Director approves.</p>
    <section className="space-y-2"><h2 className="font-semibold">Waiting ({pending.length})</h2>
      {pending.map(r => (<div key={r.id} className="space-y-2 rounded-xl border bg-white p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2"><span><b>{r.action === 'delete' ? 'DELETE' : 'EDIT'}</b> · {T[r.table_name]} · <b>{r.record_label}</b></span><span className="text-xs text-slate-500">{who(r.requested_by)} · {fmtDate(r.requested_at)}</span></div>
        {r.action === 'edit' && <table className="w-full text-xs"><tbody>{Object.keys(r.new_values).map(k => <tr key={k} className="border-t"><td className="py-1 pr-2 text-slate-500">{k.replace(/_/g, ' ')}</td><td className="pr-2 line-through">{show(r.old_values[k])}</td><td className="font-medium text-green-800">{show(r.new_values[k])}</td></tr>)}</tbody></table>}
        <p className="text-xs"><b>Reason:</b> {r.reason}</p>
        {canDecide && (r.requested_by !== s.id || s.role === 'project_director') ? <form action={decideChange} className="flex flex-wrap items-center gap-2"><input type="hidden" name="id" value={r.id} /><input name="reason" placeholder="Reason (needed to reject)" className="input w-56" />
          <button name="decision" value="approve" className="btn">Approve</button><button name="decision" value="reject" className="rounded-md border px-3 py-1.5 text-sm">Reject</button></form>
          : r.requested_by === s.id ? <form action={cancelChange}><input type="hidden" name="id" value={r.id} /><button className="rounded-md border px-3 py-1 text-xs">Cancel my request</button></form> : <p className="text-xs text-amber-700">Waiting for the Director.</p>}</div>))}
      {!pending.length && <p className="text-sm text-slate-400">Nothing is waiting.</p>}</section>
    <section className="space-y-1"><h2 className="font-semibold">Recently decided</h2>
      {done.map(r => <div key={r.id} className="flex flex-wrap justify-between gap-2 rounded-lg border bg-white p-2 text-xs"><span>{r.action === 'delete' ? 'Delete' : 'Edit'} · {r.record_label} · <b className="capitalize">{r.status}</b>{r.decision_reason ? ` (${r.decision_reason})` : ''}</span><span className="text-slate-500">{who(r.requested_by)} → {who(r.decided_by)}</span></div>)}</section></div>);
}
