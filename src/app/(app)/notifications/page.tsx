import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { getNotes } from '@/lib/notify';
import { fmtDate } from '@/lib/format';
import MarkSeen from '@/components/mark-seen';
export default async function Notifications() {
  const s = await requireSession(); const notes = await getNotes(await supabaseServer(), s);
  const todo = notes.filter(n => n.kind === 'todo'), info = notes.filter(n => n.kind === 'info');
  const Row = ({ n }: { n: typeof notes[0] }) => <Link href={n.href} className="flex items-center justify-between gap-2 rounded-xl border bg-white p-3 text-sm hover:bg-brand-light"><span>{n.text}</span><span className="shrink-0 text-xs text-slate-400">{fmtDate(n.when)} ›</span></Link>;
  return (<div className="space-y-4"><MarkSeen /><h1 className="text-xl font-bold">Notifications</h1>
    <section className="space-y-2"><h2 className="font-semibold">Waiting for you ({todo.length})</h2>{todo.map((n, i) => <Row key={i} n={n} />)}{!todo.length && <p className="text-sm text-slate-400">Nothing is waiting for your approval.</p>}</section>
    <section className="space-y-2"><h2 className="font-semibold">Updates on your requests</h2>{info.map((n, i) => <Row key={i} n={n} />)}{!info.length && <p className="text-sm text-slate-400">No updates yet.</p>}</section></div>);
}
