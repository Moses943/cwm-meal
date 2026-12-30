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
    <style>{`.cwems-letterhead{display:none!important}.cert,.cert *{-webkit-print-color-adjust:exact;print-color-adjust:exact}.cert{container-type:inline-size}@page{size:A4 landscape;margin:0}@media print{html,body{background:#fff!important;margin:0!important}main,main>div{padding:0!important}.cert{width:297mm!important;max-width:none!important;height:210mm!important;box-shadow:none!important}}`}</style>
    <div className="print:hidden"><PrintButton /><p className="mt-1 text-xs text-slate-500">When printing, choose Landscape, paper A4, margins None, and tick Background graphics if your browser asks.</p></div>
    <div className="cert relative mx-auto w-full max-w-4xl overflow-hidden bg-white shadow" style={{ aspectRatio: '1536 / 1024' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/certificate-template.jpg" alt="" className="absolute inset-0 h-full w-full" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/stamp.png" alt="" className="absolute" style={{ left: '79.5%', top: '73%', width: '13.5%', mixBlendMode: 'multiply' }} />
      <div className="absolute left-[16%] right-[16%] text-center font-serif font-bold italic text-slate-900" style={{ bottom: '49%', fontSize: '3.6cqw', lineHeight: 1 }}>{b?.full_name}</div>
      <div className="absolute left-[80%] w-[19%] text-right text-white" style={{ top: '94.6%', fontSize: '0.95cqw', lineHeight: 1.25 }}>No. {g.certificate_no}<br />Awarded {d}</div>
    </div></div>);
}
