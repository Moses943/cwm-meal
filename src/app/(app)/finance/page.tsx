import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '@/lib/data';
import { fmtDate, zmw } from '@/lib/format';
import Flash from '@/app/flash';
import AutoRefresh from '@/components/auto-refresh';
import { Page, Card, Field, Table, Td, Empty } from '@/components/ui';
import { addTxn, approveTxn, reverseTxn } from '../actions';
const P = '/finance';
export default async function Finance({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; k?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  const [{ data: tx }, { data: cohorts }, { data: wel }, { data: roster }] = await Promise.all([
    db.from('finance_transactions').select('*').order('txn_date', { ascending: false }).order('created_at', { ascending: false }).limit(500),
    db.from('programme_cohorts').select('id,name').order('start_date', { ascending: false }),
    db.from('welfare_payments').select('amount_zmw,status,beneficiary_id,month'),
    db.rpc('payment_roster')]);
  const live = (tx ?? []).filter(t => t.status !== 'reversed');
  const income = live.filter(t => t.kind === 'income').reduce((a, t) => a + Number(t.amount_zmw), 0);
  const expense = live.filter(t => t.kind === 'expense').reduce((a, t) => a + Number(t.amount_zmw), 0);
  const welfare = (wel ?? []).filter(w => w.status !== 'reversed').reduce((a, w) => a + Number(w.amount_zmw), 0);
  const can = (p: string) => s.permissions.includes(p);
  const thisMonth = new Date().toISOString().slice(0, 7);
  const paidIds = new Set((wel ?? []).filter(w => w.status !== 'reversed' && String(w.month).slice(0, 7) === thisMonth).map(w => w.beneficiary_id));
  const due = (roster ?? []).filter((e: any) => !paidIds.has(e.beneficiary_id));
  const months = [...Array(6)].map((_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - (5 - i)); return d.toISOString().slice(0, 7); });
  const m = months.map(k => { const inn = live.filter(t => t.kind === 'income' && String(t.txn_date).slice(0, 7) === k).reduce((a, t) => a + Number(t.amount_zmw), 0); const out = live.filter(t => t.kind === 'expense' && String(t.txn_date).slice(0, 7) === k).reduce((a, t) => a + Number(t.amount_zmw), 0); return { k, inn, out, net: inn - out }; });
  const today = new Date().toISOString().slice(0, 10);
  const kind = sp.k === 'income' ? 'income' : 'expense';
  const cats = kind === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const names = new Map((cohorts ?? []).map(c => [c.id, c.name]));
  return (<Page title="Accounts and Financial Records"><AutoRefresh seconds={20} /><Flash ok={sp.ok} err={sp.err} />
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Card><div className="text-xs uppercase text-slate-500">Money in</div><div className="text-xl font-bold text-green-700">{zmw(income)}</div></Card>
      <Card><div className="text-xs uppercase text-slate-500">Money out (ledger)</div><div className="text-xl font-bold">{zmw(expense)}</div></Card>
      <Card><div className="text-xs uppercase text-slate-500">Balance</div><div className={`text-xl font-bold ${income - expense < 0 ? 'text-red-600' : ''}`}>{zmw(income - expense)}</div></Card>
      <Card><div className="text-xs uppercase text-slate-500">Welfare paid (separate)</div><div className="text-xl font-bold">{zmw(welfare)}</div></Card></div>
    <p className="text-xs text-slate-500">Welfare support payments are kept under Welfare Support and are shown here for information. They are not added to the ledger again.</p>
    <Card><h2 className="mb-1 font-semibold">Widows who still need their payment this month ({due.length})</h2>
      {due.length ? <><ul className="grid gap-x-4 text-sm sm:grid-cols-2">{due.slice(0, 40).map((e: any) => <li key={e.beneficiary_id} className="flex justify-between border-b py-1"><span>{e.beneficiary_no} · {e.full_name}</span><span>{zmw(e.monthly_support_zmw ?? 500)}</span></li>)}</ul>
        <p className="mt-2 text-xs">Total due: <b>{zmw(due.reduce((a: number, e: any) => a + Number(e.monthly_support_zmw ?? 500), 0))}</b>. <Link href="/welfare" className="underline">Record the payments under Welfare Support</Link>.</p></> : <p className="text-sm text-green-700">Everyone enrolled has been paid for this month.</p>}</Card>
    <Card><h2 className="mb-1 font-semibold">Financial growth, last 6 months</h2>
      <Table head={['Month', 'Money in', 'Money out', 'Net', 'Change in net']}>{m.map((r, i) => <tr key={r.k}><Td>{r.k}</Td><Td>{zmw(r.inn)}</Td><Td>{zmw(r.out)}</Td><Td className={r.net < 0 ? 'text-red-600' : 'text-green-700'}>{zmw(r.net)}</Td><Td>{i === 0 ? '–' : (r.net - m[i - 1].net >= 0 ? '▲ ' : '▼ ') + zmw(Math.abs(r.net - m[i - 1].net))}</Td></tr>)}</Table></Card>
    {can('finance.record') && <>
      <div className="flex gap-2 text-sm"><Link href="/finance?k=expense" className={`rounded-md border px-3 py-1 ${kind === 'expense' ? 'bg-brand text-white' : ''}`}>Record an expense</Link><Link href="/finance?k=income" className={`rounded-md border px-3 py-1 ${kind === 'income' ? 'bg-brand text-white' : ''}`}>Record money received</Link></div>
      <form action={addTxn} className="grid gap-2 rounded-xl border bg-white p-3 sm:grid-cols-2 lg:grid-cols-4"><input type="hidden" name="_path" value={P} /><input type="hidden" name="kind" value={kind} />
        <Field label="Date"><input type="date" name="date" max={today} defaultValue={today} className="input" required /></Field>
        <Field label="Category"><select name="category" className="input">{cats.map(c => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Amount (ZMW)"><input type="number" min="0.01" step="0.01" name="amount" className="input" required /></Field>
        <Field label="Cohort (optional)"><select name="cohort" className="input"><option value="">None</option>{(cohorts ?? []).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <div className="sm:col-span-2"><Field label="What was it for?"><input name="description" className="input" required /></Field></div>
        <Field label={kind === 'income' ? 'Received from' : 'Paid to'}><input name="counterparty" className="input" /></Field>
        <Field label="Receipt or reference no."><input name="reference" className="input" /></Field>
        <button className="btn sm:col-span-2 lg:col-span-4">Save {kind === 'income' ? 'money received' : 'expense'}</button></form></>}
    <Empty n={tx?.length ?? 0} text="No financial records yet." />
    {!!tx?.length && <Table head={['Date', 'Type', 'Category', 'Details', 'Amount', 'Status', '']}>{tx.map(t => <tr key={t.id}>
      <Td className="whitespace-nowrap">{fmtDate(t.txn_date)}</Td><Td className="capitalize">{t.kind}</Td><Td>{t.category}{t.cohort_id && <div className="text-xs text-slate-500">{names.get(t.cohort_id)}</div>}</Td>
      <Td>{t.description}<div className="text-xs text-slate-500">{[t.counterparty, t.reference].filter(Boolean).join(' · ')}</div></Td>
      <Td className={t.kind === 'income' ? 'text-green-700' : ''}>{t.kind === 'income' ? '+' : '−'}{zmw(t.amount_zmw)}</Td>
      <Td className="capitalize">{t.status}{t.reversal_reason && <div className="text-xs text-slate-500">{t.reversal_reason}</div>}</Td>
      <Td>{can('finance.approve') && t.status !== 'reversed' && <form className="flex gap-1"><input type="hidden" name="_path" value={P} />
        {t.status === 'recorded' && t.recorded_by !== s.id && <button formAction={approveTxn} name="id" value={t.id} className="btn">Approve</button>}
        <input name="reason" placeholder="Reason to reverse" className="input w-32" /><button formAction={reverseTxn} name="id" value={t.id} className="rounded-md border px-2 text-xs">Reverse</button></form>}</Td></tr>)}</Table>}
  </Page>);
}
