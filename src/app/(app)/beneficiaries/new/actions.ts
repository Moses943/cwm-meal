'use server';
import { supabaseServer } from '@/lib/supabase/server';
import { formatNrc, nrcDigits } from '@/lib/nrc';
import { NEW_KEYS } from '@/lib/regfields';

export type RegState = { error?: string; duplicate?: boolean; ok?: { beneficiary_no: string; id?: string; enrolled?: boolean; andNew?: boolean } };

const num = (v: FormDataEntryValue | null) => (v === null || v === '' ? null : Number(v));

export async function registerBeneficiary(_: RegState, fd: FormData): Promise<RegState> {
  const g = (k: string) => String(fd.get(k) ?? '').trim();
  const payload = {
    full_name: g('full_name'), nrc: formatNrc(g('nrc')), date_of_birth: g('date_of_birth'), approx_age: num(fd.get('approx_age')),
    phone: g('phone'), alt_contact: g('alt_contact'), province: g('province'), district: g('district'), community: g('community'),
    number_of_children: num(fd.get('number_of_children')) ?? 0, number_of_dependants: num(fd.get('number_of_dependants')) ?? 0,
    household_size: num(fd.get('household_size')), education_background: g('education_background'),
    employment_status: g('employment_status'), income_sources: g('income_sources'), existing_business: g('existing_business'),
    skills: g('skills'), business_interests: g('business_interests'), registration_date: g('registration_date') || undefined,
  };
  if (g('nrc').replace(/\D/g, '').length !== 9) return { error: 'The NRC must have exactly 9 digits, like 123456/78/9.' };
  if (payload.full_name.length < 2) return { error: 'Full name is required.' };
  if (!payload.date_of_birth && !payload.approx_age) return { error: 'Enter date of birth or age.' };
  if (!payload.province || !payload.district || !payload.community) return { error: 'Province, district and community are required.' };

  const extraKeys = [...NEW_KEYS, 'address', 'phone2', 'next_of_kin', 'next_of_kin_contact', 'highest_qualification', 'literacy', 'previous_training', 'runs_business', 'business_type', 'business_location', 'business_income', 'business_experience', 'business_challenges', 'wants_business', 'land_access', 'owns_land', 'farming_now', 'crops', 'farming_experience', 'water_access', 'farming_equipment', 'livestock_now', 'livestock_types', 'livestock_experience', 'animal_shelter', 'livestock_training_needs'];
  const extra: Record<string, string> = {}; for (const k of extraKeys) if (g(k)) extra[k] = g(k);
  const andNew = fd.get('andnew') === '1';
  const programmes = fd.getAll('programmes').map(String);
  const supabase = await supabaseServer();
  let { data, error } = await supabase.rpc('register_full', { p: payload, p_data: extra, p_programmes: programmes });
  if (error && /register_full|schema cache/i.test(error.message)) ({ data, error } = await supabase.rpc('register_beneficiary', { p: payload }));   // step 10 not run yet
  if (error) {
    if (error.message.includes('DUPLICATE_NRC')) return { duplicate: true, error: 'This NRC number is already registered. The record was NOT saved.' };
    if (error.message.includes('Invalid NRC')) return { error: 'Invalid NRC. Use the format 123456/12/1.' };
    if (error.code === '42501') return { error: 'You are not permitted to register beneficiaries.' };
    return { error: 'Could not save: ' + error.message };
  }
  const reg = data as { id?: string; beneficiary_no: string };
  const cohort = g('cohort');
  if (cohort && reg.id) {
    const { error: e2 } = await supabase.rpc('request_enrolment', { p_beneficiary: reg.id, p_cohort: cohort });   // enrols at once, no approval
    if (e2) return { ok: { beneficiary_no: reg.beneficiary_no, id: reg.id, andNew }, error: `Registered as ${reg.beneficiary_no}, but not enrolled: ${e2.message.replace(/^[A-Z_]+:\s*/, '')}. You can enrol her on the Enrolment page.` };
    return { ok: { beneficiary_no: reg.beneficiary_no, id: reg.id, enrolled: true, andNew } };
  }
  return { ok: { beneficiary_no: reg.beneficiary_no, id: reg.id, andNew } };
}

// Early warning while typing. Returns only true/false, never who owns the NRC.
export async function checkNrc(nrc: string): Promise<boolean> {
  if (nrcDigits(nrc).length !== 9) return false;
  const { data } = await (await supabaseServer()).rpc('nrc_exists', { p_nrc: nrc });
  return data === true;
}
