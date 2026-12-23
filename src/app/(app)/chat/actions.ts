'use server';
import { supabaseServer } from '@/lib/supabase/server';
import { friendly } from '@/lib/format';
export type Att = { path: string; name: string; type: string; size: number };
export async function sendMessage(to: string | null, body: string, attachments: Att[]): Promise<{ error?: string }> {
  const { error } = await (await supabaseServer()).rpc('send_message', { p_to: to, p_body: body, p_attachments: attachments });
  return error ? { error: friendly(error.message) } : {};
}
