import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { zmw, fmtDate } from '@/lib/format';
import Flash from '@/app/flash';
import { Page, Card, Table, Td, Empty } from '@/components/ui';
import AutoRefresh from '@/components/auto-refresh';
import { mergeOld } from './actions';
export default async function Accounts({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  if (!s.permissions.includes('accounts.central_view')) return <Page title="Accounts"><p className="rounded-xl border bg-white p-4 text-sm">The central account is private to the Project Director, Founder, Co-Founder and Accounts Officer. Project budgets and balances you may see will appear here when they are allocated to you.</p></Page>;
  const [{ data: sum, error }, { data: rec }, { data: all }] = await Promise.all([db.rpc('central_summary'), db.from('funding_receipts').select('receipt_no,date_received,funding_source,amount_zmw,status,donor:donors(name)').order('created_at', { ascending: false }).limit(8), db.from('funding_receipts').select('date_received,amount_zmw,status,donor:donors(name)').eq('status', 'confirmed')]);
  if (error) return <Page title="Accounts"><p className="rounded-xl border bg-white p-4 text-sm">The Accounts database step is not ready. Run step 22, expose its tables and functions in the Data API, then reload. See System Check.</p></Page>;
  const sm = sum as any; const byMonth = new Map<string, number>(); const byDonor = new Map<string, number>();
  for (const r of all ?? []) { const m = r.date_received.slice(0, 7); byMonth.set(m, (byMonth.get(m) ?? 0) + Number(r.amount_zmw)); const d = (r as any).donor?.name ?? '?'; byDonor.set(d, (byDonor.get(d) ?? 0) + Number(r.amount_zmw)); }
  const months = [...byMonth.entries()].sort().slice(-6); const mx = Math.max(1, ...months.map(m => m[1]));
  const donors = [...byDonor.entries()].sort((a, b) => b[1] - a[1]);
  const card = (l: string, v: string, note?: string) => <Card><div className="text-xs text-slate-500">{l}</div><div className="text-2xl font-bold text-green-700">{v}</div>{note && <div className="text-xs text-slate-400">{note}</div>}</Card>;
  return (<Page title="Accounts Dashboard"><Flash ok={sp.ok} err={sp.err} /><AutoRefresh />
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{card('Central Funding Received', zmw(sm.received), `${sm.received_count} confirmed receipt(s)`)}{card('Available Central Balance', zmw(sm.balance), 'Restricted: leadership and Accounts only')}{card('Total Allocated Funds', zmw(0), 'Allocations: next stage')}{card('Total Project Expenditure', zmw(0), 'Expenditure: next stage')}</div>
    {sm.awaiting_count > 0 && <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">{sm.awaiting_count} receipt(s) worth {zmw(sm.awaiting_amount)} are waiting for confirmation. <Link className="underline" href="/accounts/funding">Open Funding Received</Link></p>}
    <div className="grid gap-3 md:grid-cols-2"><Card><div className="mb-2 text-sm font-semibold">Funding received by month</div>{months.length ? <div className="space-y-1">{months.map(([m, v]) => <div key={m} className="flex items-center gap-2 text-xs"><span className="w-16">{m}</span><div className="h-4 rounded bg-green-600" style={{ width: `${Math.max(4, (v / mx) * 70)}%` }} /><span>{zmw(v)}</span></div>)}</div> : <p className="text-sm text-slate-400">No confirmed funding yet.</p>}</Card>
      <Card><div className="mb-2 text-sm font-semibold">Funding by donor</div>{donors.length ? <ul className="space-y-1 text-sm">{donors.map(([d, v]) => <li key={d} className="flex justify-between"><span>{d}</span><b>{zmw(v)}</b></li>)}</ul> : <p className="text-sm text-slate-400">No confirmed funding yet.</p>}</Card></div>
    <div className="text-sm font-semibold">Recent financial activities</div><Empty n={rec?.length ?? 0} text="No funding recorded yet." />
    {!!rec?.length && <Table head={['No', 'Date', 'Donor', 'Source', 'Amount', 'Status']}>{rec.map((r: any) => <tr key={r.receipt_no}><Td>{r.receipt_no}</Td><Td>{fmtDate(r.date_received)}</Td><Td>{r.donor?.name}</Td><Td>{r.funding_source}</Td><Td>{zmw(r.amount_zmw)}</Td><Td className="capitalize">{r.status}</Td></tr>)}</Table>}
    {s.permissions.includes('settings.manage') && <form action={mergeOld} className="print:hidden"><button className="btn">Bring earlier approved income (old Finance page) into the central account</button><p className="mt-1 text-xs text-slate-500">Safe to press again: each earlier record is brought in only once.</p></form>}
    <p className="text-xs text-slate-400">Coming next: fund allocation with Founder, Co-Founder and Project Director approval, project expenditure, project balances, reports and bank reconciliation.</p></Page>);
}
