import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { getNotes } from '@/lib/notify';
import { fmtDate } from '@/lib/format';
import AutoRefresh from '@/components/auto-refresh';
export default async function DataEntry() {
  const s = await requireSession(); const db = await supabaseServer();
  const [{ data: sm, error }, notes] = await Promise.all([db.rpc('entry_summary'), getNotes(db, s)]);
  const m = (sm ?? {}) as any; const todo = notes.filter(n => n.kind === 'todo').length;
  const Card = ({ l, v, href }: { l: string; v: number | string; href?: string }) => { const c = <div className="rounded-xl border bg-white p-4"><div className="text-xs uppercase text-slate-500">{l}</div><div className="text-2xl font-bold">{v}</div></div>; return href ? <Link href={href}>{c}</Link> : c; };
  return (<div className="max-w-4xl space-y-4"><AutoRefresh seconds={30} /><h1 className="text-xl font-bold">Data Entry Dashboard</h1>
    {error && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Not ready: run SQL step 19 and expose the function entry_summary. ({error.message})</p>}
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4"><Card l="Records entered today" v={m.today ?? 0} href="/beneficiaries" /><Card l="Pending registrations" v={m.pending_registrations ?? 0} href="/beneficiaries" /><Card l="Pending approvals" v={todo} href="/notifications" /><Card l="Incomplete records" v={m.incomplete ?? 0} href="/beneficiaries" /></div>
    <p className="text-xs text-slate-500">Incomplete means: no phone number, no next of kin, or no photograph yet. Pending registrations are widows whose registration has not yet been verified.</p>
    {s.permissions.includes('beneficiary.register') && <Link href="/beneficiaries/new" className="btn inline-block">+ Register a new widow</Link>}
    <section className="rounded-xl border bg-white p-3"><h2 className="mb-2 font-semibold">Recently updated records</h2>
      {(m.recent ?? []).length ? <ul className="divide-y text-sm">{(m.recent as any[]).map(r => <li key={r.id} className="flex justify-between py-1.5"><Link href={`/beneficiaries/${r.id}`} className="underline">{r.beneficiary_no} · {r.full_name}</Link><span className="text-xs text-slate-400">{fmtDate(r.updated_at)}</span></li>)}</ul> : <p className="text-sm text-slate-400">Nothing yet.</p>}</section></div>);
}
