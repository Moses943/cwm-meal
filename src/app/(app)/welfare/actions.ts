'use server';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';
import { back, friendly } from '@/lib/format';
const P = '/welfare';
export async function recordPayment(fd: FormData) {
  const month = String(fd.get('month') ?? '') + '-01';
  const { error } = await (await supabaseServer()).from('welfare_payments').insert({ beneficiary_id: String(fd.get('beneficiary')), cohort_id: String(fd.get('cohort')), month, amount_zmw: Number(fd.get('amount')) });
  if (error) back(P, friendly(error.message));
  revalidatePath(P); back(P, 'Payment recorded. The Project Director must approve it.', true);
}
export async function approvePayment(fd: FormData) {
  const { error } = await (await supabaseServer()).from('welfare_payments').update({ status: 'approved' }).eq('id', String(fd.get('id')));
  if (error) back(P, friendly(error.message));
  revalidatePath(P); back(P, 'Payment approved.', true);
}
export async function reversePayment(fd: FormData) {
  const { error } = await (await supabaseServer()).from('welfare_payments').update({ status: 'reversed', reversal_reason: String(fd.get('reason') ?? '') }).eq('id', String(fd.get('id')));
  if (error) back(P, friendly(error.message));
  revalidatePath(P); back(P, 'Payment reversed.', true);
}
