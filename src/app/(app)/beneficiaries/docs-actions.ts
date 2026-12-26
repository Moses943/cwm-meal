'use server';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';
import { friendly } from '@/lib/format';
import { NEW_KEYS } from '@/lib/regfields';
export async function addDocument(ben: string, kind: string, path: string, name: string, type: string, size: number): Promise<{ error?: string }> {
  const { error } = await (await supabaseServer()).rpc('add_beneficiary_document', { p_beneficiary: ben, p_kind: kind, p_path: path, p_name: name, p_type: type, p_size: size });
  if (error) return { error: friendly(error.message) };
  revalidatePath(`/beneficiaries/${ben}`); return {};
}
export async function saveReview(fd: FormData) {
  const id = String(fd.get('id'));
  const { error } = await (await supabaseServer()).rpc('set_registration_review', { p_beneficiary: id, p_status: String(fd.get('status')), p_remarks: String(fd.get('remarks') ?? '') });
  const { redirect } = await import('next/navigation');
  redirect(`/beneficiaries/${id}?${error ? 'err' : 'ok'}=${encodeURIComponent(error ? friendly(error.message) : 'Review saved.')}`);
}
export async function saveExtras(fd: FormData) {
  const id = String(fd.get('id')); const data: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (k.startsWith('x_')) data[k.slice(2)] = String(v).trim();
  const { error } = await (await supabaseServer()).rpc('update_beneficiary_profile', { p_beneficiary: id, p_data: data });
  const { redirect } = await import('next/navigation');
  revalidatePath(`/beneficiaries/${id}`);
  redirect(`/beneficiaries/${id}?${error ? 'err' : 'ok'}=${encodeURIComponent(error ? friendly(error.message) : 'Record updated.')}`);
}
void NEW_KEYS;
