import { notFound } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import PrintButton from '@/components/print-button';
export default async function Certificate({ params }: { params: Promise<{ id: string }> }) {
  await requireSession(); const { id } = await params; const db = await supabaseServer();
  const { data: g } = await db.from('graduations').select('certificate_no,graduation_date,beneficiary:beneficiaries(full_name),cohort:programme_cohorts(name)').eq('id', id).eq('status', 'approved').maybeSingle();
  if (!g) notFound();
  const d = new Date(g.graduation_date as string).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const b: any = g.beneficiary;
  return (<div className="space-y-3">
    <style>{`.cwems-letterhead{display:none!important}@page{size:A4 landscape;margin:0}@media print{body{background:#fff!important}main{padding:0!important}.cert{width:297mm!important;max-width:none!important;height:210mm!important}}`}</style>
    <div className="print:hidden"><PrintButton /></div>
    <div className="cert relative mx-auto w-full max-w-4xl overflow-hidden bg-white shadow" style={{ aspectRatio: '1536 / 1024', backgroundImage: 'url(/certificate-template.jpg)', backgroundSize: '100% 100%' }}>
      <div className="absolute left-[16%] right-[16%] text-center font-serif font-bold italic text-slate-900" style={{ top: '45.2%', fontSize: 'clamp(16px, 3.4vw, 40px)', lineHeight: 1.1 }}>{b?.full_name}</div>
      <div className="absolute left-[80%] w-[19%] text-right text-white" style={{ top: '94.6%', fontSize: 'clamp(6px, 0.8vw, 10px)', lineHeight: 1.25 }}>No. {g.certificate_no}<br />Awarded {d}</div>
    </div></div>);
}
