'use server';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';
import { back, friendly } from '@/lib/format';
export async function clearData(fd: FormData) {
  const scope = String(fd.get('scope')); const confirm = String(fd.get('confirm') ?? '');
  const { data, error } = await (await supabaseServer()).rpc('clear_data', { p_scope: scope, p_confirm: confirm });
  if (error) back('/clear-data', friendly(error.message));
  const total = Object.values((data ?? {}) as Record<string, number>).reduce((a, x) => a + Number(x), 0);
  revalidatePath('/', 'layout'); back('/clear-data', `Cleared. ${total} record(s) removed.`, true);
}
