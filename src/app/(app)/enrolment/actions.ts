'use server';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';
import { back, friendly } from '@/lib/format';
const P = '/enrolment';
export async function createCohort(fd: FormData) {
  const name = String(fd.get('name') ?? '').trim(), start = String(fd.get('start') ?? ''), target = Number(fd.get('target') ?? 20);
  if (!name || !start) back(P, 'Cohort name and start date are required.');
  const { error } = await (await supabaseServer()).from('programme_cohorts').insert({ name, start_date: start, target_beneficiaries: target });
  if (error) back(P, friendly(error.message));
  revalidatePath(P); back(P, 'Cohort created.', true);
}
export async function requestEnrolment(fd: FormData) {
  const { error } = await (await supabaseServer()).rpc('request_enrolment', { p_beneficiary: String(fd.get('beneficiary') ?? ''), p_cohort: String(fd.get('cohort') ?? '') });
  if (error) back(P, friendly(error.message));
  revalidatePath(P); back(P, 'Enrolment requested. The Project Director must approve it.', true);
}
export async function decideEnrolment(fd: FormData) {
  const approve = fd.get('decision') === 'approve';
  const { error } = await (await supabaseServer()).rpc('decide_enrolment', { p_id: String(fd.get('id')), p_approve: approve, p_reason: String(fd.get('reason') ?? '') || null });
  if (error) back(P, friendly(error.message));
  revalidatePath(P); back(P, approve ? 'Enrolment approved.' : 'Enrolment rejected.', true);
}
