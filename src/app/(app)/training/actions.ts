'use server';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';
import { back, friendly } from '@/lib/format';
export async function createSession(fd: FormData) {
  const { error } = await (await supabaseServer()).from('training_sessions').insert({ cohort_id: String(fd.get('cohort')), title: String(fd.get('title') ?? '').trim(), session_date: String(fd.get('date')), facilitator: String(fd.get('facilitator') ?? '') || null });
  if (error) back('/training', friendly(error.message));
  revalidatePath('/training'); back('/training', 'Training session created.', true);
}
export async function saveAttendance(fd: FormData) {
  const id = String(fd.get('session')), P = `/training/${id}`;
  const present = new Set(fd.getAll('present').map(String)), all = fd.getAll('all').map(String);
  const rows = all.map(b => ({ session_id: id, beneficiary_id: b, present: present.has(b) }));
  const { error } = await (await supabaseServer()).from('training_attendance').upsert(rows, { onConflict: 'session_id,beneficiary_id' });
  if (error) back(P, friendly(error.message));
  revalidatePath(P); back(P, 'Attendance saved.', true);
}
