import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { indicators } from '@/lib/data';
import { Page, Card } from '@/components/ui';
export default async function ME() {
  await requireSession(); const ind = await indicators(await supabaseServer());
  return (<Page title="Monitoring and Evaluation">
    <p className="text-sm text-slate-500">{ind.cohort ? `Active cohort: ${ind.cohort.name}` : 'No active cohort.'} Targets can be changed in System Settings.</p>
    <div className="grid gap-3 md:grid-cols-2">{ind.rows.map(r => { const v = r.value; const ok = v !== null && v >= r.target;
      return <Card key={r.name}><div className="text-sm font-semibold">{r.name}</div>
        <div className="mt-1 flex items-end justify-between"><span className="text-3xl font-bold">{v === null ? '–' : `${v}%`}</span><span className="text-xs text-slate-500">target {r.target}%</span></div>
        <div className="mt-2 h-2 rounded bg-slate-100"><div className={`h-2 rounded ${ok ? 'bg-brand' : 'bg-amber-500'}`} style={{ width: `${Math.max(0, Math.min(100, v ?? 0))}%` }} /></div>
        <div className="mt-1 text-xs text-slate-500">{r.note}{v !== null && (ok ? ' · target met' : ' · below target')}</div></Card>; })}</div>
  </Page>);
}
