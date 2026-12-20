import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { indicators } from '@/lib/data';
import { fmtDate, zmw } from '@/lib/format';
import PrintButton from '@/components/print-button';
import { Page, Card, Table, Td } from '@/components/ui';
export default async function Reports() {
  await requireSession(); const db = await supabaseServer(); const ind = await indicators(db);
  const [{ data: pays }, { data: food }, { data: sess }, { data: cohorts }] = await Promise.all([
    db.from('welfare_payments').select('amount_zmw,status'), db.from('food_distributions').select('id'), db.from('training_sessions').select('id'),
    db.from('programme_cohorts').select('name,start_date,end_date,target_beneficiaries,is_active').order('start_date', { ascending: false })]);
  const live = (pays ?? []).filter(p => p.status !== 'reversed'), appr = live.filter(p => p.status === 'approved');
  const c: any = ind.counts;
  return (<Page title="Reports and Analytics"><PrintButton />
    <p className="text-sm text-slate-500">Programme summary as of {fmtDate(new Date().toISOString())}. Use Print to save as PDF.</p>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{([['Registered', c?.registered ?? 0], ['Enrolled', c?.enrolled ?? 0], ['Graduates', c?.graduates ?? 0], ['Post-graduation', c?.post_graduation ?? 0],
      ['Training sessions', (sess ?? []).length], ['Food distributions', (food ?? []).length], ['Welfare recorded', zmw(live.reduce((s, p) => s + Number(p.amount_zmw), 0))], ['Welfare approved', zmw(appr.reduce((s, p) => s + Number(p.amount_zmw), 0))]] as [string, any][]).map(([l, v]) =>
      <Card key={l}><div className="text-xs uppercase text-slate-500">{l}</div><div className="text-xl font-bold">{v}</div></Card>)}</div>
    <h2 className="font-semibold">Indicators against targets</h2>
    <Table head={['Indicator', 'Result', 'Target', 'Detail']}>{ind.rows.map(r => <tr key={r.name}><Td>{r.name}</Td><Td>{r.value === null ? '–' : `${r.value}%`}</Td><Td>{r.target}%</Td><Td>{r.note}</Td></tr>)}</Table>
    <h2 className="font-semibold">Cohorts</h2>
    <Table head={['Cohort', 'Starts', 'Ends', 'Target widows', 'Active']}>{(cohorts ?? []).map(k => <tr key={k.name}><Td>{k.name}</Td><Td>{fmtDate(k.start_date)}</Td><Td>{fmtDate(k.end_date)}</Td><Td>{k.target_beneficiaries}</Td><Td>{k.is_active ? 'Yes' : 'No'}</Td></tr>)}</Table>
    <p className="text-xs text-slate-500 print:hidden">Full data files are under <Link href="/backup" className="underline">Backup and Data Export</Link>.</p>
  </Page>);
}
