import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { visibleMenu, firstHref } from '@/lib/menu';
import ModuleTabs from '@/components/module-tabs';
import { supabaseServer } from '@/lib/supabase/server';
import { getNotes } from '@/lib/notify';
import Heartbeat from '@/components/heartbeat';
import OnlineBar from '@/components/online-bar';
import { cookies } from 'next/headers';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession();
  const seenAt = (await cookies()).get(`ns_${s.id}`)?.value ?? '';
  const todo = (await getNotes(await supabaseServer(), s)).filter(n => n.kind === 'todo' && (!seenAt || !n.when || new Date(n.when).getTime() > new Date(seenAt).getTime())).length;
  let chatN = 0; try { const { data } = await (await supabaseServer()).rpc('unread_counts'); chatN = ((data ?? []) as any[]).reduce((a, x) => a + Number(x.n), 0); } catch {}
  const Bell = <Link href="/notifications" className="relative inline-flex items-center gap-1 text-sm">🔔{todo > 0 && <span className="rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white">{todo}</span>}<span className="md:hidden"> </span></Link>;
  return (
    <div className="min-h-screen md:flex"><Heartbeat />
      <input type="checkbox" id="nav" className="peer hidden" />
      <header className="flex items-center justify-between bg-brand p-3 text-white md:hidden print:hidden">
        <span className="text-sm font-semibold">CWEMS</span><span className="flex items-center gap-3"><Link href="/chat" className="relative text-sm">💬{chatN > 0 && <span className="rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white">{chatN}</span>}</Link>{Bell}<form action="/auth/signout" method="post"><button className="text-sm underline">Sign out</button></form><label htmlFor="nav" className="cursor-pointer text-sm">☰ Menu</label></span>
      </header>
      <aside className="hidden w-64 shrink-0 bg-white/95 p-4 peer-checked:block md:block md:min-h-screen md:border-r print:!hidden">
        <div className="mb-4 flex items-center gap-2"><img src="/logo.jpg" alt="" className="h-12 w-12 object-contain" /><div><div className="text-[10px] font-semibold tracking-widest text-brand">CORNERSTONE</div><div className="text-sm font-bold">WIDOWS MINISTRY</div></div></div>
        <Link href="/notifications" className="mb-2 flex items-center justify-between rounded-md bg-brand-light px-2 py-1.5 text-sm font-medium"><span>🔔 Notifications</span>{todo > 0 ? <span className="rounded-full bg-red-600 px-2 text-xs font-bold text-white">{todo}</span> : <span className="text-xs text-slate-400">none</span>}</Link>
        <Link href="/chat" className="mb-2 flex items-center justify-between rounded-md bg-brand-light px-2 py-1.5 text-sm font-medium"><span>💬 Messages</span>{chatN > 0 ? <span className="rounded-full bg-red-600 px-2 text-xs font-bold text-white">{chatN}</span> : <span className="text-xs text-slate-400">chat</span>}</Link>
        <nav className="space-y-0.5 text-sm">
          {visibleMenu(s.permissions, s.role).map(m => (
            <Link key={m.n} href={`${firstHref(m)}?m=${m.n}`} className="flex items-start gap-2 rounded-md px-2 py-1.5 hover:bg-brand-light">
              <span className="w-5 shrink-0 text-right text-xs text-slate-400">{m.n}</span><span>{m.label}</span>
            </Link>))}
        </nav>
        <div className="mt-4 border-t pt-3 text-xs text-slate-500">
          <div className="font-medium text-slate-700">{s.fullName}</div><div>{s.role.replace(/_/g, ' ')}</div>
          <form action="/auth/signout" method="post"><button className="mt-2 underline">Sign out</button></form>
        </div>
      </aside>
      <main className="min-w-0 flex-1"><OnlineBar me={s.fullName} /><div className="p-4 md:p-6">
        <div className="cwems-letterhead mb-4 hidden items-center gap-3 border-b-2 border-green-800 pb-2 print:flex"><img src="/logo.jpg" alt="" className="h-16 w-16 object-contain" /><div><div className="text-lg font-bold tracking-wide text-green-900">CORNERSTONE WIDOWS MINISTRY</div><div className="text-xs italic text-slate-600">Empowered Widows, Transformed Lives · Psalm 34:18</div><div className="text-xs text-slate-500">Printed {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</div></div></div>
        <ModuleTabs perms={s.permissions} role={s.role} />
        {children}</div></main>
    </div>
  );
}
