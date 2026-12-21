'use server';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';
import { back, friendly } from '@/lib/format';
import { num, txt } from '@/lib/data';

const path = (fd: FormData) => String(fd.get('_path') ?? '/dashboard');
async function done(fd: FormData, error: { message: string } | null, msg: string) {
  const p = path(fd);
  if (error) back(p, friendly(error.message));
  revalidatePath(p); back(p, msg, true);
}
const db = async () => await supabaseServer();
const bool = (fd: FormData, k: string) => fd.get(k) === 'on' || fd.get(k) === 'yes';

export async function addContact(fd: FormData) {
  const { error } = await (await db()).from('mobilisation_contacts').insert({ full_name: txt(fd.get('full_name')) ?? '', phone: txt(fd.get('phone')), community: txt(fd.get('community')), district: txt(fd.get('district')), source: txt(fd.get('source')), notes: txt(fd.get('notes')) });
  await done(fd, error, 'Contact saved.');
}
export async function setContactStatus(fd: FormData) {
  const { error } = await (await db()).from('mobilisation_contacts').update({ status: String(fd.get('status')) }).eq('id', String(fd.get('id')));
  await done(fd, error, 'Status updated.');
}
export async function saveAssessment(fd: FormData) {
  const { error } = await (await db()).from('assessments').insert({ kind: String(fd.get('kind')), beneficiary_id: String(fd.get('beneficiary')), monthly_income_zmw: num(fd.get('income')) ?? 0, household_size: num(fd.get('household')), meals_per_day: num(fd.get('meals')), has_business: bool(fd, 'has_business'), savings_zmw: num(fd.get('savings')) ?? 0, skills_score: num(fd.get('skills')), confidence_score: num(fd.get('confidence')), notes: txt(fd.get('notes')) });
  await done(fd, error, 'Assessment saved.');
}
export async function saveScores(fd: FormData) {
  const session = String(fd.get('session'));
  const rows = [...fd.entries()].filter(([k, v]) => k.startsWith('score_') && String(v) !== '').map(([k, v]) => ({ session_id: session, beneficiary_id: k.slice(6), score: Number(v) }));
  if (!rows.length) back(path(fd), 'Enter at least one score.');
  const { error } = await (await db()).from('training_assessments').upsert(rows, { onConflict: 'session_id,beneficiary_id' });
  await done(fd, error, 'Scores saved.');
}
export async function addPlan(fd: FormData) {
  const { error } = await (await db()).from('business_plans').insert({ beneficiary_id: String(fd.get('beneficiary')), business_name: txt(fd.get('name')) ?? '', business_type: txt(fd.get('type')), startup_cost_zmw: num(fd.get('cost')) ?? 0, expected_monthly_income_zmw: num(fd.get('income')) ?? 0, summary: txt(fd.get('summary')) });
  await done(fd, error, 'Business plan submitted for approval.');
}
export async function decidePlan(fd: FormData) {
  const approve = fd.get('decision') === 'approve';
  const { error } = await (await db()).rpc('decide_business_plan', { p_id: String(fd.get('id')), p_approve: approve, p_reason: txt(fd.get('reason')) });
  await done(fd, error, approve ? 'Plan approved.' : 'Plan rejected.');
}
export async function addBusiness(fd: FormData) {
  const [plan, ben, name, type] = String(fd.get('plan') ?? '').split('|');
  const { error } = await (await db()).from('businesses').insert({ plan_id: plan, beneficiary_id: ben, name, business_type: type || null, capital_zmw: num(fd.get('capital')) ?? 0, start_date: txt(fd.get('start')) ?? undefined });
  await done(fd, error, 'Business recorded.');
}
export async function closeBusiness(fd: FormData) {
  const { error } = await (await db()).from('businesses').update({ status: 'closed' }).eq('id', String(fd.get('id')));
  await done(fd, error, 'Business marked closed.');
}
export async function addFollowUp(fd: FormData) {
  const { error } = await (await db()).from('follow_ups').insert({ beneficiary_id: String(fd.get('beneficiary')), visit_date: txt(fd.get('date')) ?? undefined, kind: String(fd.get('kind') ?? 'visit'), business_running: bool(fd, 'running'), monthly_income_zmw: num(fd.get('income')), challenges: txt(fd.get('challenges')), action_needed: txt(fd.get('action')) });
  await done(fd, error, 'Follow-up recorded.');
}
export async function addTestimonial(fd: FormData) {
  const { error } = await (await db()).from('testimonials').insert({ beneficiary_id: String(fd.get('beneficiary')), story: txt(fd.get('story')) ?? '', consent_public: bool(fd, 'public') });
  await done(fd, error, 'Testimonial saved as draft. The Project Director must approve it.');
}
export async function approveTestimonial(fd: FormData) {
  const { error } = await (await db()).from('testimonials').update({ status: 'approved' }).eq('id', String(fd.get('id')));
  await done(fd, error, 'Testimonial approved.');
}
export async function requestGraduation(fd: FormData) {
  const { error } = await (await db()).rpc('request_graduation', { p_beneficiary: String(fd.get('beneficiary')) });
  await done(fd, error, 'Graduation requested. The Project Director must approve it.');
}
export async function decideGraduation(fd: FormData) {
  const approve = fd.get('decision') === 'approve';
  const { error } = await (await db()).rpc('decide_graduation', { p_id: String(fd.get('id')), p_approve: approve, p_reason: txt(fd.get('reason')) });
  await done(fd, error, approve ? 'Graduation approved. Certificate number issued.' : 'Graduation rejected.');
}
export async function addPostGrad(fd: FormData) {
  const { error } = await (await db()).from('post_graduation_checks').insert({ beneficiary_id: String(fd.get('beneficiary')), months_after: num(fd.get('months')), check_date: txt(fd.get('date')) ?? undefined, business_running: bool(fd, 'running'), monthly_income_zmw: num(fd.get('income')), notes: txt(fd.get('notes')) });
  await done(fd, error, 'Check recorded.');
}
export async function saveSettings(fd: FormData) {
  const supa = await db();
  for (const k of ['monthly_support_zmw', 'target_attendance_rate', 'target_graduation_rate', 'target_business_rate', 'target_income_increase_pct']) {
    const v = num(fd.get(k)); if (v === null || v < 0) continue;
    const { error } = await supa.from('system_settings').upsert({ key: k, value: v });
    if (error) back(path(fd), friendly(error.message));
  }
  await done(fd, null, 'Settings saved.');
}
export async function saveCohort(fd: FormData) {
  const { error } = await (await db()).from('programme_cohorts').update({ target_beneficiaries: num(fd.get('target')) ?? 20, monthly_support_zmw: num(fd.get('support')) ?? 500, is_active: bool(fd, 'active') }).eq('id', String(fd.get('id')));
  await done(fd, error, 'Cohort saved.');
}
export async function addCohort(fd: FormData) {
  const { error } = await (await db()).from('programme_cohorts').insert({ name: txt(fd.get('name')) ?? '', start_date: txt(fd.get('start')), target_beneficiaries: num(fd.get('target')) ?? 20 });
  await done(fd, error, 'Cohort created.');
}

export async function addTxn(fd: FormData) {
  const { error } = await (await db()).from('finance_transactions').insert({ kind: String(fd.get('kind')), txn_date: txt(fd.get('date')) ?? undefined, category: txt(fd.get('category')) ?? '', description: txt(fd.get('description')) ?? '', amount_zmw: num(fd.get('amount')) ?? 0, cohort_id: txt(fd.get('cohort')), counterparty: txt(fd.get('counterparty')), reference: txt(fd.get('reference')) });
  await done(fd, error, 'Entry recorded. The Project Director must approve it.');
}
export async function approveTxn(fd: FormData) {
  const { error } = await (await db()).from('finance_transactions').update({ status: 'approved' }).eq('id', String(fd.get('id')));
  await done(fd, error, 'Entry approved.');
}
export async function reverseTxn(fd: FormData) {
  const { error } = await (await db()).from('finance_transactions').update({ status: 'reversed', reversal_reason: txt(fd.get('reason')) }).eq('id', String(fd.get('id')));
  await done(fd, error, 'Entry reversed.');
}
export async function saveBudget(fd: FormData) {
  const supa = await db(); const cohort = txt(fd.get('cohort')); const category = txt(fd.get('category')) ?? ''; const amount = num(fd.get('amount')) ?? 0;
  let q = supa.from('budgets').select('id').ilike('category', category.replace(/[%_]/g, ''));
  q = cohort ? q.eq('cohort_id', cohort) : q.is('cohort_id', null);
  const { data: existing } = await q.maybeSingle();
  const { error } = existing
    ? await supa.from('budgets').update({ amount_zmw: amount, notes: txt(fd.get('notes')) }).eq('id', existing.id)
    : await supa.from('budgets').insert({ cohort_id: cohort, category, amount_zmw: amount, notes: txt(fd.get('notes')) });
  await done(fd, error, 'Budget saved.');
}
