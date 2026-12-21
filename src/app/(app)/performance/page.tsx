import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { enrolledWidows, getSettings } from '@/lib/data';
import { fmtDate } from '@/lib/format';
import Flash from '@/app/flash';
import { Page, Card, Table, Td, Empty } from '@/components/ui';
import { requestGraduation } from '../actions';
const P = '/performance';
export default async function Performance({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; f?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  const [widows, st, { data: att }, { data: sc }, { data: biz }, { data: asm }, { data: coh }, { data: grads }] = await Promise.all([
    enrolledWidows(db), getSettings(db), db.from('training_attendance').select('beneficiary_id,present'), db.from('training_assessments').select('beneficiary_id,score'),
    db.from('businesses').select('beneficiary_id,status'), db.from('assessments').select('beneficiary_id,kind,monthly_income_zmw'),
    db.from('programme_cohorts').select('id,name,end_date'), db.from('graduations').select('beneficiary_id,status').neq('status', 'rejected')]);
  const today = Date.now();
  const rows = widows.map(w => {
    const a = (att ?? []).filter(x => x.beneficiary_id === w.id), sessions = a.length, present = a.filter(x => x.present).length;
    const attPct = sessions ? Math.round((present / sessions) * 100) : null;
    const scs = (sc ?? []).filter(x => x.beneficiary_id === w.id), avg = scs.length ? Math.round(scs.reduce((t, x) => t + Number(x.score), 0) / scs.length) : null;
    const running = (biz ?? []).some(b => b.beneficiary_id === w.id && b.status === 'running');
    const hasBiz = (biz ?? []).some(b => b.beneficiary_id === w.id);
    const base = (asm ?? []).find(x => x.beneficiary_id === w.id && x.kind === 'baseline'), end = (asm ?? []).find(x => x.beneficiary_id === w.id && x.kind === 'endline');
    const c = (coh ?? []).find(x => x.id === w.cohort); const days = c?.end_date ? Math.ceil((new Date(c.end_date).getTime() - today) / 86400000) : null;
    const score = Math.round((attPct ?? 0) * 0.4 + (avg ?? 0) * 0.4 + (running ? 100 : hasBiz ? 50 : 0) * 0.2);
    const tag = attPct === null && avg === null ? 'No data yet' : score >= 80 ? 'Excelling' : score >= 60 ? 'On track' : 'Needs support';
    const ready = attPct !== null && attPct >= st.target_attendance_rate && avg !== null && avg >= 60;
    const gr = (grads ?? []).find(g => g.beneficiary_id === w.id);
    return { w, attPct, avg, running, hasBiz, base, end, c, days, score, tag, ready, gr, finishing: days !== null && days <= 45 };
  }).sort((x, y) => y.score - x.score);
  const f = sp.f ?? 'all';
  const shown = rows.filter(r => f === 'finishing' ? r.finishing : f === 'top' ? r.tag === 'Excelling' : f === 'support' ? r.tag === 'Needs support' : f === 'ready' ? r.ready && !r.gr : true);
  const count = (fn: (r: typeof rows[0]) => boolean) => rows.filter(fn).length;
  const tab = (k: string, t: string) => <a key={k} href={`${P}?f=${k}`} className={`rounded-md border px-3 py-1 text-sm ${f === k ? 'bg-brand text-white' : ''}`}>{t}</a>;
  const colour: Record<string, string> = { Excelling: 'bg-green-100 text-green-800', 'On track': 'bg-blue-100 text-blue-800', 'Needs support': 'bg-red-100 text-red-800', 'No data yet': 'bg-slate-100 text-slate-600' };
  return (<Page title="Performance and Graduation Readiness"><Flash ok={sp.ok} err={sp.err} />
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Card><div className="text-xs uppercase text-slate-500">Excelling</div><div className="text-2xl font-bold text-green-700">{count(r => r.tag === 'Excelling')}</div></Card>
      <Card><div className="text-xs uppercase text-slate-500">Finishing soon</div><div className="text-2xl font-bold">{count(r => r.finishing)}</div></Card>
      <Card><div className="text-xs uppercase text-slate-500">Ready to graduate</div><div className="text-2xl font-bold">{count(r => r.ready && !r.gr)}</div></Card>
      <Card><div className="text-xs uppercase text-slate-500">Need support</div><div className="text-2xl font-bold text-red-700">{count(r => r.tag === 'Needs support')}</div></Card></div>
    <p className="text-xs text-slate-500">Score = 40% attendance + 40% training marks + 20% business. Excelling 80+, On track 60–79, Needs support under 60. Ready = attendance at or above {st.target_attendance_rate}% and marks 60% or more. Finishing = programme ends within 45 days.</p>
    <div className="flex flex-wrap gap-2">{tab('all', 'Everyone')}{tab('top', 'Doing well')}{tab('finishing', 'Finishing soon')}{tab('ready', 'Ready to graduate')}{tab('support', 'Need support')}</div>
    <Empty n={shown.length} text="No widows match this view yet." />
    {!!shown.length && <Table head={['Widow', 'Attendance', 'Marks', 'Business', 'Income', 'Ends', 'Score', '']}>{shown.map(r => <tr key={r.w.id}>
      <Td><a className="underline" href={`/progress?w=${r.w.id}`}>{r.w.no} · {r.w.name}</a></Td><Td>{r.attPct === null ? '–' : r.attPct + '%'}</Td><Td>{r.avg === null ? '–' : r.avg + '%'}</Td>
      <Td>{r.running ? 'Running' : r.hasBiz ? 'Started' : 'None'}</Td><Td className="whitespace-nowrap">{r.base ? r.base.monthly_income_zmw : '–'} → {r.end ? r.end.monthly_income_zmw : '–'}</Td>
      <Td className="whitespace-nowrap">{r.c?.end_date ? fmtDate(r.c.end_date) : '–'}{r.days !== null && <div className="text-xs text-slate-500">{r.days < 0 ? 'ended' : r.days + ' days left'}</div>}</Td>
      <Td><b>{r.score}</b> <span className={`rounded px-1.5 py-0.5 text-xs ${colour[r.tag]}`}>{r.tag}</span></Td>
      <Td>{r.gr ? <span className="text-xs capitalize">Graduation {r.gr.status}</span> : r.ready && (s.permissions.includes('me.manage') || s.permissions.includes('enrolment.request')) ? <form action={requestGraduation}><input type="hidden" name="_path" value={P} /><input type="hidden" name="beneficiary" value={r.w.id} /><button className="btn">Request graduation</button></form> : r.ready ? <span className="text-xs text-green-700">Ready</span> : null}</Td></tr>)}</Table>}
  </Page>);
}
