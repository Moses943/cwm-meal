import { notFound } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { fmtDate } from '@/lib/format';
import Flash from '@/app/flash';
import { saveAttendance } from '../actions';
export default async function Session({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const { id } = await params; const sp = await searchParams; const db = await supabaseServer();
  const { data: ses } = await db.from('training_sessions').select('id,title,session_date,cohort_id').eq('id', id).single();
  if (!ses) notFound();
  const [{ data: enr }, { data: att }] = await Promise.all([
    db.from('enrolments').select('beneficiary:beneficiaries(id,beneficiary_no,full_name)').eq('cohort_id', ses.cohort_id).eq('status', 'approved'),
    db.from('training_attendance').select('beneficiary_id,present').eq('session_id', id)]);
  const was = new Map((att ?? []).map(a => [a.beneficiary_id, a.present]));
  const list = (enr ?? []).map((e: any) => e.beneficiary).filter(Boolean);
  const can = s.permissions.includes('training.manage');
  return (<div className="space-y-4"><h1 className="text-xl font-bold">{ses.title} · {fmtDate(ses.session_date)}</h1><Flash ok={sp.ok} err={sp.err} />
    <form action={saveAttendance} className="space-y-2 rounded-xl border bg-white p-3"><input type="hidden" name="session" value={id} />
      {list.map((b: any) => <label key={b.id} className="flex items-center gap-2 text-sm"><input type="hidden" name="all" value={b.id} />
        <input type="checkbox" name="present" value={b.id} defaultChecked={was.get(b.id) ?? false} disabled={!can} /> {b.beneficiary_no} · {b.full_name}</label>)}
      {!list.length && <p className="text-sm text-slate-400">No approved widows in this cohort yet.</p>}
      {can && !!list.length && <button className="btn">Save attendance</button>}</form></div>);
}
