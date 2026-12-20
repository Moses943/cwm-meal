import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { enrolledWidows, label } from '@/lib/data';
import { fmtDate } from '@/lib/format';
import Flash from '@/app/flash';
import { Page, Card } from '@/components/ui';
import { saveScores } from '../actions';
export default async function TrainingAssessments({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; s?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  const { data: sessions } = await db.from('training_sessions').select('id,title,session_date,cohort_id').order('session_date', { ascending: false });
  const cur = (sessions ?? []).find(x => x.id === sp.s);
  const widows = cur ? (await enrolledWidows(db)).filter(w => w.cohort === cur.cohort_id) : [];
  const { data: scores } = cur ? await db.from('training_assessments').select('beneficiary_id,score').eq('session_id', cur.id) : { data: [] as any[] };
  const was = new Map((scores ?? []).map((a: any) => [a.beneficiary_id, a.score]));
  const P = `/training-assessments?s=${cur?.id ?? ''}`;
  return (<Page title="Training Assessments"><Flash ok={sp.ok} err={sp.err} />
    <form className="flex flex-wrap items-end gap-2"><select name="s" defaultValue={sp.s} className="input max-w-sm">{(sessions ?? []).map(x => <option key={x.id} value={x.id}>{fmtDate(x.session_date)} · {x.title}</option>)}</select><button className="btn">Open</button></form>
    {cur && <Card><form action={saveScores} className="space-y-2"><input type="hidden" name="session" value={cur.id} /><input type="hidden" name="_path" value={`/training-assessments`} />
      <p className="text-sm font-semibold">{cur.title} · scores out of 100</p>
      {widows.map(w => <label key={w.id} className="flex items-center justify-between gap-2 text-sm"><span>{label(w)}</span><input type="number" min="0" max="100" name={`score_${w.id}`} defaultValue={was.get(w.id) as number | undefined} disabled={!s.permissions.includes('training.manage')} className="input w-24" /></label>)}
      {!widows.length && <p className="text-sm text-slate-400">No approved widows in this cohort.</p>}
      {s.permissions.includes('training.manage') && !!widows.length && <button className="btn">Save scores</button>}</form></Card>}
    {!cur && <p className="text-sm text-slate-400">Choose a training session. Create sessions under Training Management.</p>}
  </Page>);
}
