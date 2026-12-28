'use server';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';
import { back, friendly } from '@/lib/format';
export async function addDonor(fd: FormData) {
  const P = String(fd.get('_path') ?? '/accounts/donors');
  const { error } = await (await supabaseServer()).rpc('add_donor', { p_name: String(fd.get('name') ?? ''), p_type: String(fd.get('type') ?? ''), p_contact: String(fd.get('contact') ?? ''), p_notes: String(fd.get('notes') ?? '') });
  if (error) back(P, friendly(error.message));
  revalidatePath('/accounts', 'layout'); back(P, 'Donor saved.', true);
}
export async function recordFunding(fd: FormData) {
  const g = (k: string) => String(fd.get(k) ?? '');
  const { data, error } = await (await supabaseServer()).rpc('record_funding', { p_date: g('date') || null, p_donor: g('donor'), p_source: g('source'), p_project: g('project'), p_amount: Number(g('amount')), p_method: g('method'), p_bank_ref: g('bank_ref'), p_receipt: g('receipt'), p_desc: g('desc') });
  if (error) back('/accounts/funding', friendly(error.message));
  revalidatePath('/accounts', 'layout');
  back('/accounts/funding', `Recorded as ${(data as any).receipt_no}. It counts in the central account once another officer confirms it.`, true);
}
export async function confirmReceipt(fd: FormData) {
  const { error } = await (await supabaseServer()).rpc('confirm_receipt', { p_id: String(fd.get('id')) });
  if (error) back('/accounts/funding', friendly(error.message));
  revalidatePath('/accounts', 'layout'); back('/accounts/funding', 'Confirmed. The central account has been updated.', true);
}
export async function reverseReceipt(fd: FormData) {
  const { error } = await (await supabaseServer()).rpc('reverse_receipt', { p_id: String(fd.get('id')), p_reason: String(fd.get('reason') ?? '') });
  if (error) back('/accounts/funding', friendly(error.message));
  revalidatePath('/accounts', 'layout'); back('/accounts/funding', 'Reversed. The record is kept with your reason.', true);
}
export async function addFundingDoc(receipt: string, path: string, name: string, type: string, size: number): Promise<{ error?: string }> {
  const { error } = await (await supabaseServer()).rpc('add_funding_document', { p_receipt: receipt, p_path: path, p_name: name, p_type: type, p_size: size });
  if (error) return { error: friendly(error.message) };
  revalidatePath('/accounts/funding'); return {};
}
export async function mergeOld() {
  const { data, error } = await (await supabaseServer()).rpc('merge_old_finance');
  if (error) back('/accounts', friendly(error.message));
  revalidatePath('/accounts', 'layout'); back('/accounts', `${data} earlier income record(s) brought into the central account.`, true);
}
