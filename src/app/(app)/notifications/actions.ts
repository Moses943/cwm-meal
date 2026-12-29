'use server';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';
// Opening Notifications clears the red number on this device. Anything new after that shows again.
export async function markSeen() {
  const { data: { user } } = await (await supabaseServer()).auth.getUser(); if (!user) return;
  (await cookies()).set(`ns_${user.id}`, new Date().toISOString(), { path: '/', maxAge: 31536000, httpOnly: true, sameSite: 'lax', secure: true });
  revalidatePath('/', 'layout');
}
