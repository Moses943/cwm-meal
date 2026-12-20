import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { allWidows, label } from '@/lib/data';
import { fmtDate, zmw } from '@/lib/format';
import { Page, Card } from '@/components/ui';
export default async function Progress({ searchParams }: { searchParams: Promise<{ w?: string }> }) {
  await requireSession(); const { w } = await searchParams; const db = await supabaseServer();
  const widows = (await allWidows(db)).filter(x => x.status !== 'mobilised');
  const cur = widows.find(x => x.id === w);
  let body = null;
  if (cur) {
    const [att, pay, food, scores, asm, plans, biz, fu, grad] = await Promise.all([
      db.from('training_attendance').select('present').eq('beneficiary_id', cur.id), db.from('welfare_payments').select('amount_zmw,status').eq('beneficiary_id', cur.id),
      db.from('food_distributions').select('id').eq('beneficiary_id', cur.id), db.from('training_assessments').select('score').eq('beneficiary_id', cur.id),
      db.from('assessments').select('kind,monthly_income_zmw,assessed_on').eq('beneficiary_id', cur.id), db.from('business_plans').select('business_name,status').eq('beneficiary_id', cur.id),
      db.from('businesses').select('name,status').eq('beneficiary_id', cur.id), db.from('follow_ups').select('visit_date,monthly_income_zmw').eq('beneficiary_id', cur.id).order('visit_date', { ascending: false }).limit(3),
      db.from('graduations').select('status,certificate_no').eq('beneficiary_id', cur.id).neq('status', 'rejected').maybeSingle()]);
    const a = att.data ?? [], sc = scores.data ?? [];
    const paid = (pay.data ?? []).filter(p => p.status !== 'reversed').reduce((s, p) => s + Number(p.amount_zmw), 0);
    const base = (asm.data ?? []).find(x => x.kind === 'baseline'), end = (asm.data ?? []).find(x => x.kind === 'endline');
    const item = (t: string, v: string) => <Card key={t}><div className="text-xs uppercase text-slate-500">{t}</div><div className="text-lg font-semibold">{v}</div></Card>;
    body = (<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {item('Status', cur.status.replace('_', ' '))}
      {item('Attendance', a.length ? `${a.filter(x => x.present).length} of ${a.length} sessions` : 'No records')}
      {item('Average training score', sc.length ? `${Math.round(sc.reduce((s, x) => s + x.score, 0) / sc.length)}%` : 'No scores')}
      {item('Welfare received', `${zmw(paid)} (${(pay.data ?? []).filter(p => p.status !== 'reversed').length} months)`)}
      {item('Food packages', String((food.data ?? []).length))}
      {item('Income: baseline → endline', `${base ? zmw(base.monthly_income_zmw) : '–'} → ${end ? zmw(end.monthly_income_zmw) : '–'}`)}
      {item('Business plan', (plans.data ?? []).map(p => `${p.business_name} (${p.status})`).join(', ') || 'None')}
      {item('Business', (biz.data ?? []).map(b => `${b.name} (${b.status})`).join(', ') || 'None')}
      {item('Latest follow-up', fu.data?.[0] ? `${fmtDate(fu.data[0].visit_date)}${fu.data[0].monthly_income_zmw != null ? ' · ' + zmw(fu.data[0].monthly_income_zmw) : ''}` : 'None')}
      {item('Graduation', grad.data ? `${grad.data.status}${grad.data.certificate_no ? ' · ' + grad.data.certificate_no : ''}` : 'Not requested')}</div>);
  }
  return (<Page title="Individual Progress Dashboard"><form className="flex gap-2"><select name="w" defaultValue={w} className="input max-w-md">{widows.map(x => <option key={x.id} value={x.id}>{label(x)}</option>)}</select><button className="btn">Show</button></form>
    {cur ? <><h2 className="font-semibold">{cur.name} ({cur.no})</h2>{body}</> : <p className="text-sm text-slate-400">Choose a widow to see her progress.</p>}</Page>);
}
