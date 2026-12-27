'use server';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';
import { back, friendly } from '@/lib/format';

export async function requestChange(fd: FormData) {
  const p = String(fd.get('_path') ?? '/changes'), action = String(fd.get('action'));
  const changes: Record<string, string | null> = {};
  if (action === 'edit') for (const [k, v] of fd.entries()) if (k.startsWith('f_')) {
    const col = k.slice(2), now = String(v).trim(), was = String(fd.get('o_' + col) ?? '').trim();
    if (now !== was) changes[col] = now === '' ? null : now;
  }
  const db = await supabaseServer();
  const { data: rid, error } = await db.rpc('request_change', { p_table: String(fd.get('table')), p_id: String(fd.get('id')), p_action: action, p_changes: changes, p_reason: String(fd.get('reason') ?? ''), p_label: String(fd.get('label') ?? '') });
  if (error) back(p, friendly(error.message));
  // The Director does not need to approve their own request: it is applied at once.
  const { data: me } = await db.rpc('my_permissions');
  if (((me ?? []) as string[]).includes('changes.approve') && rid) {
    const { error: e2 } = await db.rpc('decide_change', { p_id: rid, p_approve: true, p_reason: null });
    if (e2) back(p, friendly(e2.message));
    revalidatePath(p, 'layout'); revalidatePath('/changes');
    back(p, action === 'delete' ? 'Deleted.' : 'Changes saved.', true);
  }
  revalidatePath(p); revalidatePath('/changes');
  back(p, action === 'delete' ? 'Delete request sent. The record stays until the Director approves.' : 'Change request sent. The old information stays until the Director approves.', true);
}
export async function decideChange(fd: FormData) {
  const approve = fd.get('decision') === 'approve';
  const { error } = await (await supabaseServer()).rpc('decide_change', { p_id: String(fd.get('id')), p_approve: approve, p_reason: String(fd.get('reason') ?? '') || null });
  if (error) back('/changes', friendly(error.message));
  revalidatePath('/changes'); back('/changes', approve ? 'Approved and applied.' : 'Request rejected. Nothing was changed.', true);
}
export async function cancelChange(fd: FormData) {
  const { error } = await (await supabaseServer()).rpc('cancel_change', { p_id: String(fd.get('id')) });
  if (error) back('/changes', friendly(error.message));
  revalidatePath('/changes'); back('/changes', 'Your request was cancelled.', true);
}
