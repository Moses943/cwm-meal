'use server';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';
import { back, friendly } from '@/lib/format';
export async function recordFood(fd: FormData) {
  const [beneficiary, cohort] = String(fd.get('who') ?? '').split('|');
  const { error } = await (await supabaseServer()).from('food_distributions').insert({ beneficiary_id: beneficiary, cohort_id: cohort, distribution_date: String(fd.get('date')), package: String(fd.get('package') ?? '') || 'Food package', notes: String(fd.get('notes') ?? '') || null });
  if (error) back('/food', friendly(error.message));
  revalidatePath('/food'); back('/food', 'Distribution recorded.', true);
}
