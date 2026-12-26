import { requireSession } from '@/lib/auth';
import RegisterForm from './form';
import { supabaseServer } from '@/lib/supabase/server';

export default async function NewBeneficiary({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession();
  if (!s.permissions.includes('beneficiary.register'))
    return <p className="rounded-lg border bg-white p-4 text-sm">Your role ({s.role.replace(/_/g, ' ')}) cannot register beneficiaries.</p>;
  const { data: cohorts } = await (await supabaseServer()).from('programme_cohorts').select('id,name').order('start_date', { ascending: false });
  const canEnrol = s.permissions.includes('enrolment.request');
  return (<div className="max-w-3xl space-y-4"><h1 className="text-xl font-bold">Beneficiary Registration</h1>
    <p className="text-sm text-slate-500">The Beneficiary ID (CWM-YYYY-NNN) is generated automatically. A duplicate NRC will be refused. No approval is needed: choose a cohort and she is enrolled straight away.</p>
    <RegisterForm me={s.id} saved={sp.saved} duration="6 months" today={new Date().toISOString().slice(0, 10)} cohorts={canEnrol ? (cohorts ?? []) : []} /></div>);
}
