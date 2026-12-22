import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { EXPENSE_CATEGORIES } from '@/lib/data';
import { zmw } from '@/lib/format';
import Flash from '@/app/flash';
import { Page, Card, Field } from '@/components/ui';
import { saveBudget } from '../actions';
import ChangeButtons from '@/components/change-buttons';
import { pendingIds } from '@/lib/changes';
const P = '/budgets';
export default async function Budgets({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; c?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  const [{ data: cohorts }, { data: buds }, { data: tx }, { data: wel }] = await Promise.all([
    db.from('programme_cohorts').select('id,name').order('start_date', { ascending: false }),
    db.from('budgets').select('*'), db.from('finance_transactions').select('category,amount_zmw,cohort_id,kind,status').eq('kind', 'expense').neq('status', 'reversed'),
    db.from('welfare_payments').select('amount_zmw,cohort_id,status').neq('status', 'reversed')]);
  const pend = await pendingIds(db, 'budgets');
  const cur = sp.c ?? cohorts?.[0]?.id ?? '';
  const mine = (buds ?? []).filter(b => (b.cohort_id ?? '') === cur);
  const spent = (cat: string) => (tx ?? []).filter(t => (t.cohort_id ?? '') === cur && t.category.toLowerCase() === cat.toLowerCase()).reduce((a, t) => a + Number(t.amount_zmw), 0)
    + (cat.toLowerCase() === 'welfare support' ? (wel ?? []).filter(w => (w.cohort_id ?? '') === cur).reduce((a, w) => a + Number(w.amount_zmw), 0) : 0);
  const cats = [...new Set([...EXPENSE_CATEGORIES, ...mine.map(b => b.category)])];
  const cats0 = [...new Set([...EXPENSE_CATEGORIES, ...mine.map(b => b.category)])];
  const pctOf = (c: string) => { const b = mine.find(x => x.category.toLowerCase() === c.toLowerCase()); return b && Number(b.amount_zmw) > 0 ? spent(c) / Number(b.amount_zmw) : -1; };
  cats0.sort((a, b) => pctOf(b) - pctOf(a));
  const total = mine.reduce((a, b) => a + Number(b.amount_zmw), 0), used = cats.reduce((a, c) => a + (mine.some(b => b.category.toLowerCase() === c.toLowerCase()) ? spent(c) : 0), 0);
  return (<Page title="Budgets"><Flash ok={sp.ok} err={sp.err} />
    <form className="flex flex-wrap items-end gap-2"><Field label="Cohort"><select name="c" defaultValue={cur} className="input">{(cohorts ?? []).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field><button className="btn">Show</button></form>
    <div className="grid grid-cols-3 gap-3"><Card><div className="text-xs uppercase text-slate-500">Total budget</div><div className="text-xl font-bold">{zmw(total)}</div></Card>
      <Card><div className="text-xs uppercase text-slate-500">Spent</div><div className="text-xl font-bold">{zmw(used)}</div></Card><Card><div className="text-xs uppercase text-slate-500">Remaining</div><div className={`text-xl font-bold ${total - used < 0 ? 'text-red-600' : ''}`}>{zmw(total - used)}</div></Card></div>
    <p className="text-xs text-slate-500">Ranked from the budget line that is most used to the least used.</p>
    <div className="space-y-2">{cats0.map(cat => { const b = mine.find(x => x.category.toLowerCase() === cat.toLowerCase()); const sp2 = spent(cat); const pct = b && Number(b.amount_zmw) > 0 ? Math.round((sp2 / Number(b.amount_zmw)) * 100) : 0;
      return <Card key={cat}><form action={saveBudget} className="flex flex-wrap items-center gap-2"><input type="hidden" name="_path" value={`${P}?c=${cur}`} /><input type="hidden" name="cohort" value={cur} /><input type="hidden" name="category" value={cat} />
        <div className="min-w-44 flex-1"><div className="font-medium">{cat}</div><div className="text-xs text-slate-500">Spent {zmw(sp2)}{b ? ` of ${zmw(b.amount_zmw)} (${pct}%)` : ' · no budget set'}{pct > 100 && <b className="ml-1 text-red-600">over budget</b>}</div>
          {b && <div className="mt-1 h-2 rounded bg-slate-100"><div className={`h-2 rounded ${pct > 100 ? 'bg-red-500' : pct > 80 ? 'bg-amber-500' : 'bg-brand'}`} style={{ width: `${Math.min(100, pct)}%` }} /></div>}</div>
        {s.permissions.includes('budget.manage') ? <><input type="number" min="0" step="0.01" name="amount" defaultValue={b?.amount_zmw} placeholder="Budget (ZMW)" className="input w-36" required /><button className="btn">Save</button></> : <span className="text-sm">{b ? zmw(b.amount_zmw) : '–'}</span>}</form>{b && s.permissions.includes('budget.manage') && <div className="mt-2"><ChangeButtons table="budgets" id={b.id} label={`Budget: ${cat}`} path={`${P}?c=${cur}`} pending={pend.has(b.id)} fields={[{ name: 'amount_zmw', label: 'Budget (ZMW)', value: b.amount_zmw, type: 'number' }, { name: 'notes', label: 'Notes', value: b.notes }]} /></div>}</Card>; })}</div>
    {s.permissions.includes('budget.manage') && <Card><form action={saveBudget} className="flex flex-wrap items-end gap-2"><input type="hidden" name="_path" value={`${P}?c=${cur}`} /><input type="hidden" name="cohort" value={cur} />
      <Field label="Add another budget line"><input name="category" className="input" placeholder="e.g. Equipment" required /></Field><Field label="Amount (ZMW)"><input type="number" min="0" step="0.01" name="amount" className="input w-36" required /></Field><button className="btn">Add</button></form></Card>}
  </Page>);
}
