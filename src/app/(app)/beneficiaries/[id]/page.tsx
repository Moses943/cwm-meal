import { notFound } from 'next/navigation';
import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { formatNrc } from '@/lib/nrc';
import { fmtDate } from '@/lib/format';
import PrintButton from '@/components/print-button';
import ChangeButtons from '@/components/change-buttons';
import { pendingIds } from '@/lib/changes';
import Flash from '@/app/flash';
import DocsUploader from '../docs-uploader';
import { saveReview } from '../docs-actions';
import { DOC_KINDS, REVIEW_STATUS } from '@/lib/regfields';
const L: Record<string, string> = { gender: 'Gender', marital_status: 'Marital status', household_economic_status: 'Household economic status', existing_skills: 'Existing skills', work_experience: 'Work experience', skills_assessment: 'Skills assessment', address: 'Residential address', phone2: 'Phone number 2', next_of_kin: 'Next of kin', next_of_kin_contact: 'Next of kin contact', highest_qualification: 'Highest qualification', literacy: 'Literacy level', previous_training: 'Previous training', runs_business: 'Operating a business', business_type: 'Business type', business_location: 'Business location', business_income: 'Monthly business income (ZMW)', business_experience: 'Previous business experience', business_challenges: 'Business challenges', wants_business: 'Interested in starting a business', land_access: 'Access to land', owns_land: 'Owns land', farming_now: 'Currently farming', crops: 'Types of crops', farming_experience: 'Farming experience', water_access: 'Access to water', farming_equipment: 'Farming equipment needed', livestock_now: 'Keeping livestock', livestock_types: 'Types of livestock', livestock_experience: 'Livestock experience', animal_shelter: 'Animal shelter', livestock_training_needs: 'Livestock training needs' };
export default async function Profile({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const { id } = await params; const sp = await searchParams; const db = await supabaseServer();
  const { data: b } = await db.from('beneficiaries').select('*').eq('id', id).maybeSingle();
  if (!b) notFound();
  const [{ data: nrc }, { data: prof }, { data: progs }] = await Promise.all([
    db.from('beneficiary_identifiers').select('nrc_display').eq('beneficiary_id', id).maybeSingle(),
    db.from('beneficiary_profiles').select('data').eq('beneficiary_id', id).maybeSingle(),
    db.from('beneficiary_programmes').select('programme').eq('beneficiary_id', id)]);
  const [{ data: docs }, { data: rev }] = await Promise.all([db.from('beneficiary_documents').select('id,kind,path,file_name,mime_type,uploaded_at').eq('beneficiary_id', id).order('uploaded_at', { ascending: false }), db.from('registration_review').select('*').eq('beneficiary_id', id).maybeSingle()]);
  const urls = new Map<string, string>(); const dp = (docs ?? []).map((d: any) => d.path as string);
  if (dp.length) { const { data: su } = await db.storage.from('beneficiary-docs').createSignedUrls(dp, 3600); for (const x of su ?? []) if (x.path && x.signedUrl) urls.set(x.path, x.signedUrl); }
  const photo = (docs ?? []).find((d: any) => d.kind === 'photo'); const photoUrl = photo ? urls.get((photo as any).path) : undefined;
  const canEdit = s.permissions.includes('beneficiary.update') || s.permissions.includes('beneficiary.register');
  const canReview = s.permissions.includes('beneficiary.update') || s.permissions.includes('enrolment.approve') || s.permissions.includes('me.manage');
  const { data: who } = rev?.verified_by ? await db.rpc('chat_people') : { data: [] as any[] };
  const verifier = ((who ?? []) as any[]).find(p => p.id === rev?.verified_by)?.full_name;
  const pend = await pendingIds(db, 'beneficiaries');
  const rows: [string, any][] = [['Beneficiary ID', b.beneficiary_no], ['NRC', nrc?.nrc_display ? formatNrc(nrc.nrc_display) : '–'], ['Date of birth', b.date_of_birth ? fmtDate(b.date_of_birth) : '–'], ['Age', b.approx_age ?? '–'],
    ['Phone', b.phone], ['Alternative contact', b.alt_contact], ['Province / District', `${b.province} / ${b.district}`], ['Community', b.community], ['Children', b.number_of_children], ['Dependants', b.number_of_dependants],
    ['Education', b.education_background], ['Employment', b.employment_status], ['Income sources', b.income_sources], ['Existing business', b.existing_business], ['Skills', b.skills], ['Business interests', b.business_interests], ['Status', String(b.status).replace('_', ' ')], ['Registered', fmtDate(b.registration_date)]];
  const extra = Object.entries((prof?.data ?? {}) as Record<string, string>).map(([k, v]) => [L[k] ?? k, v] as [string, any]);
  const Grid = ({ r }: { r: [string, any][] }) => <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">{r.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b py-1"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium">{String(v)}</dd></div>)}</dl>;
  return (<div className="max-w-3xl space-y-4"><div className="flex items-center justify-between gap-2 print:hidden"><Link href="/beneficiaries" className="text-sm underline">‹ All beneficiaries</Link><span className="flex flex-wrap items-center gap-2">{canEdit && <Link href={`/beneficiaries/${id}/edit`} className="rounded-md border bg-white px-3 py-1.5 text-sm">Update details</Link>}<a href={`/beneficiaries/${id}/export`} className="rounded-md border bg-white px-3 py-1.5 text-sm">Export</a><PrintButton /></span></div>
    <Flash ok={sp.ok} err={sp.err} />
    <div className="flex items-center gap-3">{photoUrl && <img src={photoUrl} alt="Beneficiary photograph" className="h-20 w-20 rounded-lg object-cover" />}<h1 className="text-xl font-bold">{b.full_name}</h1></div>
    <section className="rounded-xl border bg-white p-3"><Grid r={rows} /></section>
    <section className="rounded-xl border bg-white p-3"><h2 className="mb-1 font-semibold">Training programmes chosen</h2>{progs?.length ? <p className="text-sm">{progs.map(p => p.programme).join(', ')}</p> : <p className="text-sm text-slate-400">None selected.</p>}</section>
    {!!extra.length && <section className="rounded-xl border bg-white p-3"><h2 className="mb-1 font-semibold">Registration details</h2><Grid r={extra} /></section>}
    {s.permissions.includes('beneficiary.update') && <section className="rounded-xl border bg-white p-3 print:hidden"><h2 className="mb-1 font-semibold">Correct or delete this record</h2><ChangeButtons table="beneficiaries" id={id} label={b.full_name} path={`/beneficiaries/${id}`} pending={pend.has(id)} fields={[{ name: 'full_name', label: 'Full name', value: b.full_name }, { name: 'date_of_birth', label: 'Date of birth', value: b.date_of_birth, type: 'date' }, { name: 'approx_age', label: 'Age', value: b.approx_age, type: 'number' }, { name: 'phone', label: 'Phone', value: b.phone }, { name: 'alt_contact', label: 'Alternative contact', value: b.alt_contact }, { name: 'province', label: 'Province', value: b.province }, { name: 'district', label: 'District', value: b.district }, { name: 'community', label: 'Community', value: b.community }, { name: 'number_of_children', label: 'Children', value: b.number_of_children, type: 'number' }, { name: 'number_of_dependants', label: 'Dependants', value: b.number_of_dependants, type: 'number' }, { name: 'education_background', label: 'Education', value: b.education_background }, { name: 'employment_status', label: 'Employment', value: b.employment_status }, { name: 'income_sources', label: 'Income sources', value: b.income_sources }, { name: 'existing_business', label: 'Existing business', value: b.existing_business }, { name: 'skills', label: 'Skills', value: b.skills }, { name: 'business_interests', label: 'Business interests', value: b.business_interests }]} /><p className="mt-1 text-xs text-slate-500">Deleting archives the widow: her history is kept.</p></section>}
    <section className="rounded-xl border bg-white p-3"><h2 className="mb-1 font-semibold">Documents</h2>
      {(docs ?? []).length ? <ul className="mb-2 space-y-1 text-sm">{(docs ?? []).map((d: any) => <li key={d.id}>{DOC_KINDS.find(k => k[0] === d.kind)?.[1]}: {urls.get(d.path) ? <a href={urls.get(d.path)} target="_blank" rel="noreferrer" className="text-blue-700 underline">{d.file_name}</a> : d.file_name} <span className="text-xs text-slate-400">{fmtDate(d.uploaded_at)}</span></li>)}</ul> : <p className="mb-2 text-sm text-slate-400">No documents uploaded yet.</p>}
      {canEdit && <div className="space-y-3"><div className="rounded-lg border-2 border-green-600 p-2"><p className="mb-1 text-sm font-semibold">Signed Consent Form</p><DocsUploader ben={id} me={s.id} fixed="consent_form" /></div><DocsUploader ben={id} me={s.id} /></div>}</section>
    <section className="rounded-xl border bg-white p-3"><h2 className="mb-1 font-semibold">Verification and approval</h2>
      <Grid r={[['Registered by', b.created_by === s.id ? 'You' : 'Staff member'], ['Registration date', fmtDate(b.registration_date)], ['Status', rev?.approval_status ?? 'pending'], ['Verified by', verifier ?? (rev?.verified_by ? 'Staff member' : '')], ['Approval date', rev?.approval_date ? fmtDate(rev.approval_date) : ''], ['Remarks', rev?.remarks]]} />
      {canReview && <form action={saveReview} className="mt-2 flex flex-wrap items-end gap-2 print:hidden"><input type="hidden" name="id" value={id} />
        <select name="status" defaultValue={rev?.approval_status ?? 'pending'} className="input w-40">{REVIEW_STATUS.map(x => <option key={x}>{x}</option>)}</select>
        <input name="remarks" defaultValue={rev?.remarks ?? ''} placeholder="Remarks (needed to reject)" className="input flex-1" /><button className="btn">Save review</button></form>}
      <p className="mt-1 text-xs text-slate-400">This is a record of checking. It does not stop the widow from being enrolled.</p></section>
    <Link href={`/progress?w=${id}`} className="btn inline-block print:hidden">Open progress dashboard</Link></div>);
}
