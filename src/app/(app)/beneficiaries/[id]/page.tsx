import { notFound } from 'next/navigation';
import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { formatNrc } from '@/lib/nrc';
import { fmtDate } from '@/lib/format';
import PrintButton from '@/components/print-button';
const L: Record<string, string> = { address: 'Residential address', phone2: 'Phone number 2', next_of_kin: 'Next of kin', next_of_kin_contact: 'Next of kin contact', highest_qualification: 'Highest qualification', literacy: 'Literacy level', previous_training: 'Previous training', runs_business: 'Operating a business', business_type: 'Business type', business_location: 'Business location', business_income: 'Monthly business income (ZMW)', business_experience: 'Previous business experience', business_challenges: 'Business challenges', wants_business: 'Interested in starting a business', land_access: 'Access to land', owns_land: 'Owns land', farming_now: 'Currently farming', crops: 'Types of crops', farming_experience: 'Farming experience', water_access: 'Access to water', farming_equipment: 'Farming equipment needed', livestock_now: 'Keeping livestock', livestock_types: 'Types of livestock', livestock_experience: 'Livestock experience', animal_shelter: 'Animal shelter', livestock_training_needs: 'Livestock training needs' };
export default async function Profile({ params }: { params: Promise<{ id: string }> }) {
  await requireSession(); const { id } = await params; const db = await supabaseServer();
  const { data: b } = await db.from('beneficiaries').select('*').eq('id', id).maybeSingle();
  if (!b) notFound();
  const [{ data: nrc }, { data: prof }, { data: progs }] = await Promise.all([
    db.from('beneficiary_identifiers').select('nrc_display').eq('beneficiary_id', id).maybeSingle(),
    db.from('beneficiary_profiles').select('data').eq('beneficiary_id', id).maybeSingle(),
    db.from('beneficiary_programmes').select('programme').eq('beneficiary_id', id)]);
  const rows: [string, any][] = [['Beneficiary ID', b.beneficiary_no], ['NRC', nrc?.nrc_display ? formatNrc(nrc.nrc_display) : '–'], ['Date of birth', b.date_of_birth ? fmtDate(b.date_of_birth) : '–'], ['Age', b.approx_age ?? '–'],
    ['Phone', b.phone], ['Alternative contact', b.alt_contact], ['Province / District', `${b.province} / ${b.district}`], ['Community', b.community], ['Children', b.number_of_children], ['Dependants', b.number_of_dependants],
    ['Education', b.education_background], ['Employment', b.employment_status], ['Income sources', b.income_sources], ['Existing business', b.existing_business], ['Skills', b.skills], ['Business interests', b.business_interests], ['Status', String(b.status).replace('_', ' ')], ['Registered', fmtDate(b.registration_date)]];
  const extra = Object.entries((prof?.data ?? {}) as Record<string, string>).map(([k, v]) => [L[k] ?? k, v] as [string, any]);
  const Grid = ({ r }: { r: [string, any][] }) => <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">{r.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b py-1"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium">{String(v)}</dd></div>)}</dl>;
  return (<div className="max-w-3xl space-y-4"><div className="flex items-center justify-between gap-2 print:hidden"><Link href="/beneficiaries" className="text-sm underline">‹ All beneficiaries</Link><PrintButton /></div>
    <h1 className="text-xl font-bold">{b.full_name}</h1>
    <section className="rounded-xl border bg-white p-3"><Grid r={rows} /></section>
    <section className="rounded-xl border bg-white p-3"><h2 className="mb-1 font-semibold">Training programmes chosen</h2>{progs?.length ? <p className="text-sm">{progs.map(p => p.programme).join(', ')}</p> : <p className="text-sm text-slate-400">None selected.</p>}</section>
    {!!extra.length && <section className="rounded-xl border bg-white p-3"><h2 className="mb-1 font-semibold">Registration details</h2><Grid r={extra} /></section>}
    <Link href={`/progress?w=${id}`} className="btn inline-block print:hidden">Open progress dashboard</Link></div>);
}
