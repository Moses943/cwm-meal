import { notFound } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import PrintButton from '@/components/print-button';
export default async function Certificate({ params }: { params: Promise<{ id: string }> }) {
  await requireSession(); const { id } = await params; const db = await supabaseServer();
  const { data: g } = await db.from('graduations').select('certificate_no,graduation_date,beneficiary:beneficiaries(full_name),cohort:programme_cohorts(name)').eq('id', id).eq('status', 'approved').maybeSingle();
  if (!g) notFound();
  const d = new Date(g.graduation_date as string).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const b: any = g.beneficiary, c: any = g.cohort;
  return (<div className="space-y-3"><PrintButton />
    <div className="mx-auto max-w-3xl border-8 border-double border-yellow-600 bg-white p-8 text-center text-slate-800 print:border-8">
      <img src="/logo.jpg" alt="" className="mx-auto h-28 w-28 object-contain" />
      <div className="mt-2 text-sm font-semibold tracking-widest text-brand">CORNERSTONE WIDOWS MINISTRY</div>
      <h1 className="mt-4 font-serif text-4xl font-bold">Certificate of Graduation</h1>
      <p className="mt-6">This is to certify that</p>
      <p className="my-3 font-serif text-3xl font-bold">{b?.full_name}</p>
      <p>has successfully completed the six-month Widows Empowerment Programme ({c?.name}) and graduated on {d}.</p>
      <p className="mt-2 italic text-slate-600">“Empowered Widows, Transformed Lives” · Psalm 34:18</p>
      <div className="mt-12 grid grid-cols-2 gap-8 text-xs"><div className="border-t pt-1">Project Director</div><div className="border-t pt-1">Founder</div></div>
      <p className="mt-6 text-xs text-slate-500">Certificate No. {g.certificate_no}</p></div></div>);
}
