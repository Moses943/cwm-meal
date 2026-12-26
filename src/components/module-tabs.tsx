'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { moduleFor, tabAllowed } from '@/lib/menu';
export default function ModuleTabs({ perms, role }: { perms: string[]; role: string }) {
  const path = usePathname(); const m = Number(useSearchParams().get('m')) || undefined; const f = moduleFor(path, m); if (!f) return null;
  return (<div className="mb-4 print:hidden"><div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Module {f.m.n} · {f.m.label}</div>
    <div className="flex gap-1 overflow-x-auto pb-1">{f.m.tabs.map((tb, i) => {
      if (!tb.href) return <span key={i} title="Being built" className="shrink-0 rounded-full border border-dashed px-3 py-1 text-xs text-slate-400">{tb.l} · soon</span>;
      if (!tabAllowed(tb.href, perms, role)) return null;
      const here = tb.href === f.tab.href && tb.l === f.tab.l;
      return <Link key={i} href={`${tb.href}?m=${f.m.n}`} className={`shrink-0 rounded-full border px-3 py-1 text-xs ${here ? 'bg-brand text-white' : 'bg-white hover:bg-brand-light'}`}>{tb.l}</Link>; })}</div></div>);
}
