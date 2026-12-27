import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { allWidows, label } from '@/lib/data';
import { zmw } from '@/lib/format';
import Flash from '@/app/flash';
import PrintButton from '@/components/print-button';
import { Page, Card, Table, Td, Empty, Field } from '@/components/ui';
import { tabByKey, TABS, type Entry } from '@/lib/tabs';
import { loadRows, canWrite } from '@/lib/tabdata';
import { saveRecord, archiveRecord, openReport } from '../actions';
type SP = { ok?: string; err?: string; edit?: string; q?: string; from?: string; to?: string };
const cut = (s: string) => (s.length > 70 ? s.slice(0, 70) + '…' : s);
function Filters({ k, sp }: { k: string; sp: SP }) {
  return (<form className="flex flex-wrap items-end gap-2 print:hidden"><Field label="Search"><input name="q" defaultValue={sp.q} className="input" /></Field><Field label="From"><input type="date" name="from" defaultValue={sp.from} className="input" /></Field><Field label="To"><input type="date" name="to" defaultValue={sp.to} className="input" /></Field>
    <button className="btn">Filter</button><Link className="btn" href={`/t/${k}`}>Clear</Link>
    <a className="btn" href={`/t/${k}/export?${new URLSearchParams(Object.entries({ q: sp.q ?? '', from: sp.from ?? '', to: sp.to ?? '' }).filter(([, v]) => v))}`}>Export CSV</a><PrintButton /></form>);
}
export default async function TabPage({ params, searchParams }: { params: Promise<{ tab: string }>; searchParams: Promise<SP> }) {
  const s = await requireSession(); const { tab: key } = await params; const sp = await searchParams; const tab = tabByKey(key); if (!tab) notFound();
  const db = await supabaseServer();
  if (tab.kind === 'table' && tab.need && !tab.need.some(n => s.permissions.includes(n))) return <Page title={tab.title}><p className="rounded-xl border bg-white p-4 text-sm">You do not have access to this report.</p></Page>;
  if (tab.kind === 'info') return <Page title={tab.title}><Card><div className="space-y-2 text-sm">{tab.text.map((t, i) => <p key={i}>{t}</p>)}<Link href="/backup" className="btn inline-block">Open Backup and Export</Link></div></Card></Page>;
  if (tab.kind === 'stats') {
    const vals = await Promise.all(tab.items.map(async it => {
      try {
        if (it.sum) { let q = db.from(it.table).select(it.sum); if (it.eq) q = q.eq(it.eq[0], it.eq[1]); const { data, error } = await q.limit(20000); if (error) return '–'; const t = (data ?? []).reduce((a: number, r: any) => a + Number(r[it.sum!] ?? 0), 0); return it.money ? zmw(t) : String(t); }
        let q = db.from(it.table).select('*', { count: 'exact', head: true }); if (it.eq) q = q.eq(it.eq[0], it.eq[1]); const { count, error } = await q; return error ? '–' : String(count ?? 0);
      } catch { return '–'; } }));
    return <Page title={tab.title}>{tab.hint && <p className="text-sm text-slate-500">{tab.hint}</p>}<div className="grid grid-cols-2 gap-3 md:grid-cols-3">{tab.items.map((it, i) => <Card key={i}><div className="text-xs text-slate-500">{it.l}</div><div className="text-2xl font-bold">{vals[i]}</div></Card>)}</div><p className="text-xs text-slate-400 print:hidden">A dash means you do not have access to that figure, or its database step is not run yet.</p><PrintButton /></Page>;
  }
  if (tab.kind === 'logins') {
    const { data, error } = await db.rpc('login_history');
    return <Page title={tab.title}>{error && <p className="rounded-xl border bg-white p-4 text-sm">Only the Director or an auditor can see this. If you are one, run step 21 in the database and add login_history to the Data API.</p>}
      {!error && <Table head={['Name', 'Login', 'Position', 'Last signed in', 'Account created']}>{(data ?? []).map((r: any, i: number) => <tr key={i}><Td>{r.full_name}</Td><Td>{r.email}</Td><Td>{r.role}</Td><Td>{r.last_sign_in_at ? new Date(r.last_sign_in_at).toLocaleString('en-GB') : 'Never'}</Td><Td>{new Date(r.created_at).toLocaleDateString('en-GB')}</Td></tr>)}</Table>}<PrintButton /></Page>;
  }
  if (tab.kind === 'builder') {
    const reps = TABS.filter(t => t.kind === 'table' || t.kind === 'records' || t.kind === 'entry');
    return <Page title={tab.title}><form action={openReport} className="flex flex-wrap items-end gap-2 rounded-xl border bg-white p-3"><Field label="Report"><select name="r" className="input min-w-[14rem]">{reps.map(r => <option key={r.key} value={r.key}>{r.title}</option>)}</select></Field>
      <Field label="From"><input type="date" name="from" className="input" /></Field><Field label="To"><input type="date" name="to" className="input" /></Field><Field label="Search word"><input name="q" className="input" /></Field><button className="btn">Show report</button></form>
      <p className="text-xs text-slate-500">Pick any report, narrow it by date or a word, then print it or export it to CSV.</p></Page>;
  }
  if (tab.kind === 'compare') {
    const { data } = await db.from('assessments').select('*,beneficiary:beneficiaries(beneficiary_no,full_name)').order('assessed_on');
    const m = new Map<string, any>(); for (const a of data ?? []) { const o = m.get(a.beneficiary_id) ?? { b: a.beneficiary }; o[a.kind] = a; m.set(a.beneficiary_id, o); }
    const rows = [...m.values()].filter(o => o.baseline || o.endline); const d = (a: any, b: any, k: string) => (a?.[k] == null || b?.[k] == null ? '' : String(Number(b[k]) - Number(a[k])));
    const avg = (k: string, kind: string) => { const v = rows.map(o => o[kind]?.[k]).filter((x: any) => x != null).map(Number); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : '–'; };
    return <Page title={tab.title}><Empty n={rows.length} text="No baseline or endline assessments yet." />
      {!!rows.length && <><Card><div className="grid grid-cols-3 gap-2 text-sm"><b>Average</b><b>Baseline</b><b>Endline</b>{[['monthly_income_zmw', 'Monthly income (ZMW)'], ['savings_zmw', 'Savings (ZMW)'], ['skills_score', 'Skills score'], ['confidence_score', 'Confidence score'], ['meals_per_day', 'Meals per day']].map(([k, l]) => <div key={k} className="contents"><span>{l}</span><span>{avg(k, 'baseline')}</span><span>{avg(k, 'endline')}</span></div>)}</div></Card>
        <Table head={['Widow', 'Income baseline', 'Income endline', 'Change', 'Savings change', 'Skills change']}>{rows.map((o, i) => <tr key={i}><Td>{o.b?.beneficiary_no} · {o.b?.full_name}</Td><Td>{o.baseline?.monthly_income_zmw ?? ''}</Td><Td>{o.endline?.monthly_income_zmw ?? ''}</Td><Td>{d(o.baseline, o.endline, 'monthly_income_zmw')}</Td><Td>{d(o.baseline, o.endline, 'savings_zmw')}</Td><Td>{d(o.baseline, o.endline, 'skills_score')}</Td></tr>)}</Table></>}<PrintButton /></Page>;
  }
  if (tab.kind === 'table' || tab.kind === 'records') {
    const r = await loadRows(db, tab, sp);
    const tot = (c: number) => r.rows.reduce((a, x) => a + (Number(x[c]) || 0), 0);
    return <Page title={tab.title}><Flash ok={sp.ok} err={sp.err} />{tab.hint && <p className="text-sm text-slate-500">{tab.hint}</p>}<Filters k={key} sp={sp} />
      {tab.kind === 'records' && <p className="text-xs text-slate-500">Records are entered on the <Link className="underline" href={`/t/${tab.from}`}>{tabByKey(tab.from)?.title}</Link> tab.</p>}
      <p className="text-sm text-slate-600">{r.rows.length} record{r.rows.length === 1 ? '' : 's'}</p>
      {r.groups && <Card><div className="flex flex-wrap gap-3 text-sm">{r.groups.map(([g, n]) => <span key={g} className="rounded-full bg-slate-100 px-3 py-1">{g}: <b>{n}</b></span>)}</div></Card>}
      {!!r.nums.length && <Card><div className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4">{r.nums.slice(0, 8).map(c => <div key={c}><div className="text-xs text-slate-500">{r.cols[c]}</div>Total <b>{tot(c).toLocaleString('en-ZM')}</b> · Average <b>{(tot(c) / (r.rows.length || 1)).toFixed(1)}</b></div>)}</div></Card>}
      <Empty n={r.rows.length} text="Nothing to show yet." />
      {!!r.rows.length && <Table head={r.cols}>{r.rows.map((row, i) => <tr key={i}>{row.map((c, j) => <Td key={j}>{cut(c)}</Td>)}</tr>)}</Table>}</Page>;
  }
  // data-entry tab
  const e = tab as Entry; const write = canWrite(e.module, s.permissions);
  const [widows, r] = await Promise.all([e.fields.some(f => f.t === 'ben') ? allWidows(db) : Promise.resolve([]), loadRows(db, e, sp)]);
  const cur = sp.edit ? r.raw.find((x: any) => x.id === sp.edit) : null;
  const val = (f: any) => (f.t === 'ben' ? cur?.beneficiary_id ?? '' : f.t === 'yn' ? (cur?.data?.[f.n] === true ? 'yes' : cur?.data?.[f.n] === false ? 'no' : '') : cur?.data?.[f.n] ?? '');
  const today = new Date().toISOString().slice(0, 10);
  return (<Page title={e.title}><Flash ok={sp.ok} err={sp.err} />
    {write ? <form key={cur?.id ?? 'new'} action={saveRecord} className="space-y-3 rounded-xl border bg-white p-3 print:hidden"><input type="hidden" name="tab" value={e.key} /><input type="hidden" name="id" value={cur?.id ?? ''} />
      <div className="text-sm font-semibold">{cur ? `Update ${cur.record_no}` : 'New record'}</div>
      <div className="grid gap-3 md:grid-cols-2">{e.fields.map(f => <Field key={f.n} label={f.l + (f.req ? ' *' : '')}>
        {f.t === 'ben' ? <select name={'f_' + f.n} required={f.req} defaultValue={val(f)} className="input w-full"><option value="">Choose…</option>{widows.map(w => <option key={w.id} value={w.id}>{label(w)}</option>)}</select>
          : f.t === 'area' ? <textarea name={'f_' + f.n} defaultValue={val(f)} rows={3} className="input w-full" />
          : f.t === 'select' ? <select name={'f_' + f.n} required={f.req} defaultValue={val(f)} className="input w-full"><option value="">Choose…</option>{f.o!.map(o => <option key={o}>{o}</option>)}</select>
          : f.t === 'yn' ? <select name={'f_' + f.n} defaultValue={val(f)} className="input w-full"><option value="">–</option><option value="yes">Yes</option><option value="no">No</option></select>
          : <input name={'f_' + f.n} type={f.t === 'date' ? 'date' : f.t === 'number' || f.t === 'money' ? 'number' : 'text'} min={f.t === 'money' || f.t === 'number' ? 0 : undefined} step={f.t === 'money' ? '0.01' : undefined} required={f.req} defaultValue={val(f) || (f.t === 'date' && f.n === 'date' && !cur ? today : '')} className="input w-full" />}</Field>)}</div>
      <div className="flex flex-wrap gap-2"><button className="btn">{cur ? 'Update' : 'Save'}</button>{!cur && <button name="next" value="1" className="btn">Save and New</button>}<Link href={`/t/${e.key}`} className="btn">Cancel</Link></div></form>
      : <p className="rounded-xl border bg-white p-3 text-sm text-slate-500">You can view this tab. Your position cannot add records here.</p>}
    <Filters k={key} sp={sp} />
    <Empty n={r.rows.length} text="No records yet." />
    {!!r.rows.length && <Table head={[...r.cols, write ? 'Edit / Delete' : '']}>{r.rows.map((row, i) => <tr key={i}>{row.map((c, j) => <Td key={j}>{cut(c)}</Td>)}<Td>{write && <div className="flex items-center gap-2 print:hidden"><Link className="underline" href={`/t/${e.key}?edit=${r.raw[i].id}`}>Edit</Link>
      <form action={archiveRecord} className="flex gap-1"><input type="hidden" name="tab" value={e.key} /><input type="hidden" name="id" value={r.raw[i].id} /><input name="reason" required placeholder="Reason to delete" className="input w-32" /><button className="btn">Delete</button></form></div>}</Td></tr>)}</Table>}</Page>);
}
