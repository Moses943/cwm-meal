import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { NEW_FIELDS } from '@/lib/regfields';
import { saveExtras } from '../../docs-actions';
const MORE: [string, string][] = [['address', 'Residential address'], ['phone2', 'Phone number 2'], ['next_of_kin', 'Next of kin'], ['next_of_kin_contact', 'Next of kin contact'], ['household_size', 'Household size'], ['highest_qualification', 'Highest qualification'], ['previous_training', 'Previous training']];
export default async function EditExtras({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession(); const { id } = await params; const db = await supabaseServer();
  if (!(s.permissions.includes('beneficiary.update') || s.permissions.includes('beneficiary.register'))) return <p className="text-sm text-red-600">You cannot update beneficiary records.</p>;
  const { data: b } = await db.from('beneficiaries').select('id,full_name,beneficiary_no').eq('id', id).maybeSingle(); if (!b) notFound();
  const { data: p } = await db.from('beneficiary_profiles').select('data').eq('beneficiary_id', id).maybeSingle(); const d = (p?.data ?? {}) as Record<string, string>;
  return (<div className="max-w-2xl space-y-3"><Link href={`/beneficiaries/${id}`} className="text-sm underline">‹ Back to record</Link>
    <h1 className="text-xl font-bold">Update details: {b.full_name} ({b.beneficiary_no})</h1>
    <p className="text-sm text-slate-500">These details are saved at once and recorded in the Audit Log. To correct the name, NRC, phone or address columns, use Edit on the record. Those go to the Director for approval.</p>
    <form action={saveExtras} className="grid gap-3 rounded-xl border bg-white p-3 md:grid-cols-2"><input type="hidden" name="id" value={id} />
      {NEW_FIELDS.map(f => <div key={f.n}><label className="label" htmlFor={'x_' + f.n}>{f.l}</label>{f.opts ? <select id={'x_' + f.n} name={'x_' + f.n} defaultValue={d[f.n] ?? ''} className="input"><option value="">–</option>{f.opts.map(o => <option key={o}>{o}</option>)}</select> : <input id={'x_' + f.n} name={'x_' + f.n} defaultValue={d[f.n] ?? ''} className="input" />}</div>)}
      {MORE.map(([k, l]) => <div key={k}><label className="label" htmlFor={'x_' + k}>{l}</label><input id={'x_' + k} name={'x_' + k} defaultValue={d[k] ?? ''} className="input" /></div>)}
      <div className="flex gap-2 md:col-span-2"><button className="btn">Update</button><Link href={`/beneficiaries/${id}`} className="rounded-md border bg-white px-3 py-1.5 text-sm">Cancel</Link></div></form></div>);
}
