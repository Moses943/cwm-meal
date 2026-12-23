import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import AutoRefresh from '@/components/auto-refresh';
import Composer from './composer';
import type { Att } from './actions';
const UUID = /^[0-9a-f-]{36}$/i;
const when = (d: string) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export default async function Chat({ searchParams }: { searchParams: Promise<{ to?: string }> }) {
  const s = await requireSession(); const db = await supabaseServer();
  const q = (await searchParams).to; const to = q && UUID.test(q) && q !== s.id ? q : null; const thread = to ?? 'all';
  const [{ data: people, error: pe }, { data: unread }] = await Promise.all([db.rpc('chat_people'), db.rpc('unread_counts')]);
  if (pe) return <div className="max-w-xl space-y-2"><h1 className="text-xl font-bold">Messages</h1><p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Messages are not switched on yet. The Director must run SQL step 17 in Supabase and expose the new tables and functions in Settings › Data API.</p></div>;
  const names = new Map<string, string>(((people ?? []) as any[]).map(p => [p.id, p.full_name]));
  const un = new Map<string, number>(((unread ?? []) as any[]).map(u => [u.thread, u.n]));
  let mq = db.from('messages').select('id,sender_id,recipient_id,body,attachments,created_at').order('created_at', { ascending: false }).limit(100);
  mq = to ? mq.or(`and(sender_id.eq.${s.id},recipient_id.eq.${to}),and(sender_id.eq.${to},recipient_id.eq.${s.id})`) : mq.is('recipient_id', null);
  const { data: msgs } = await mq; const list = ((msgs ?? []) as any[]).reverse();
  // Signed links for pictures and files (valid for 1 hour)
  const paths = list.flatMap(m => (m.attachments as Att[]).map(a => a.path)); const url = new Map<string, string>();
  if (paths.length) { const { data } = await db.storage.from('chat').createSignedUrls(paths, 3600); for (const x of data ?? []) if (x.path && x.signedUrl) url.set(x.path, x.signedUrl); }
  await db.rpc('mark_chat_read', { p_thread: thread });
  const others = ((people ?? []) as any[]).filter(p => p.id !== s.id);
  const title = to ? `Private: ${names.get(to) ?? 'Former staff'}` : 'Everyone';
  const Tab = ({ id, label, href }: { id: string; label: string; href: string }) => <Link href={href} className={`flex shrink-0 items-center gap-1 rounded-full border px-3 py-1 text-sm ${thread === id ? 'bg-brand text-white' : 'bg-white hover:bg-brand-light'}`}>{label}{!!un.get(id) && thread !== id && <span className="rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white">{un.get(id)}</span>}</Link>;
  return (<div className="max-w-3xl space-y-3"><AutoRefresh seconds={10} /><h1 className="text-xl font-bold">Messages</h1>
    <div className="flex gap-2 overflow-x-auto pb-1"><Tab id="all" label="📢 Everyone" href="/chat" />{others.map(p => <Tab key={p.id} id={p.id} label={p.full_name} href={`/chat?to=${p.id}`} />)}</div>
    <div className="text-sm font-semibold text-slate-600">{title}{!to && <span className="ml-2 font-normal text-slate-400">every staff member can read this</span>}</div>
    <div className="max-h-[55vh] space-y-2 overflow-y-auto rounded-xl border bg-slate-50 p-3">
      {list.map(m => { const mine = m.sender_id === s.id; return (<div key={m.id} className={`flex ${mine ? 'justify-end' : ''}`}><div className={`max-w-[85%] rounded-2xl p-2.5 text-sm ${mine ? 'bg-green-100' : 'bg-white border'}`}>
        <div className="text-[11px] font-semibold text-slate-500">{mine ? 'You' : names.get(m.sender_id) ?? 'Former staff'} · {when(m.created_at)}</div>
        {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
        {(m.attachments as Att[]).map((a, i) => { const u = url.get(a.path); return !u ? <div key={i} className="text-xs text-slate-400">📎 {a.name}</div> : a.type?.startsWith('image/') ? <a key={i} href={u} target="_blank" rel="noreferrer"><img src={u} alt={a.name} className="mt-1 max-h-60 rounded-lg" /></a> : <a key={i} href={u} target="_blank" rel="noreferrer" className="mt-1 block text-xs text-blue-700 underline">📎 {a.name}</a>; })}
      </div></div>); })}
      {!list.length && <p className="text-center text-sm text-slate-400">No messages yet. Say hello below.</p>}
    </div>
    <Composer to={to} me={s.id} /></div>);
}
