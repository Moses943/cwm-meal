'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';

const back = (msg: string, ok = false, to = '/users') => redirect(`${to}?${ok ? 'ok' : 'err'}=${encodeURIComponent(msg)}`);
const clean = (m: string) => m.replace(/^.*?(No account|Only an|Only the|You cannot|You are not|Not permitted|That person|Name and email|The login|That login|The password|Person not found)/, '$1');

export async function grantRole(fd: FormData) {
  const email = String(fd.get('email') ?? '').trim(), name = String(fd.get('name') ?? '').trim(), role = String(fd.get('role') ?? '');
  if (!email || !name || !role) back('Name, email and role are required.');
  const { error } = await (await supabaseServer()).rpc('grant_role', { p_email: email, p_full_name: name, p_role: role });
  if (error) back(clean(error.message));
  revalidatePath('/users'); back(`Access given to ${name}.`, true);
}

export async function inviteStaff(fd: FormData) {
  const email = String(fd.get('email') ?? '').trim(), name = String(fd.get('name') ?? '').trim(), role = String(fd.get('role') ?? '');
  const to = String(fd.get('_to') ?? '/users').startsWith('/') ? String(fd.get('_to') ?? '/users') : '/users';
  if (!email || !name || !role) back('Name, email and role are required.', false, to);
  const { data, error } = await (await supabaseServer()).rpc('invite_staff', { p_email: email, p_full_name: name, p_role: role });
  if (error) back(clean(error.message), false, to);
  revalidatePath('/users'); revalidatePath(to);
  back(data === 'active' ? `${name} already had an account and now has access.` : `${name} is added. When they sign up with ${email}, they will get access automatically.`, true, to);
}

export async function updateStaff(fd: FormData) {
  const id = String(fd.get('id')), role = String(fd.get('role')), active = fd.get('active') === 'on';
  const { error } = await (await supabaseServer()).from('profiles').update({ role, is_active: active }).eq('id', id);
  if (error) back(clean(error.message));
  revalidatePath('/users'); back('Saved.', true);
}

export async function saveAccess(fd: FormData) {
  const id = String(fd.get('id')); const to = `/users/${id}`;
  const allow = fd.getAll('allow').map(String);
  const { error } = await (await supabaseServer()).rpc('set_user_permissions', { p_user: id, p_allow: allow });
  if (error) back(clean(error.message), false, to);
  revalidatePath(to); back('Access saved.', true, to);
}

export async function removeStaff(fd: FormData) {
  const id = String(fd.get('id')), reason = String(fd.get('reason') ?? '').trim(), to = String(fd.get('_to') ?? '/users');
  const { error } = await (await supabaseServer()).rpc('remove_staff', { p_user: id, p_reason: reason });
  if (error) back(clean(error.message), false, to);
  revalidatePath('/users'); revalidatePath('/staff-emails'); back('Removed. This person can no longer sign in. Their past records are kept.', true, to);
}
export async function cancelInvite(fd: FormData) {
  const to = String(fd.get('_to') ?? '/users');
  const { error } = await (await supabaseServer()).rpc('cancel_invite', { p_email: String(fd.get('email')) });
  if (error) back(clean(error.message), false, to);
  revalidatePath('/users'); revalidatePath('/staff-emails'); back('Invitation removed. That email can no longer create an account.', true, to);
}

export async function createLogin(fd: FormData) {
  const name = String(fd.get('name') ?? '').trim(), login = String(fd.get('login') ?? '').trim(), role = String(fd.get('role') ?? '');
  if (!name || !login || !role) back('Name, login and position are required.');
  const { data, error } = await (await supabaseServer()).rpc('create_staff_account', { p_full_name: name, p_login: login, p_role: role });
  if (error) back(clean(error.message));
  revalidatePath('/users');
  back(`Login created for ${name}. Login: ${(data as any).login}  Default password: ${(data as any).password}. Give these to ${name}.`, true);
}
export async function resetPassword(fd: FormData) {
  const id = String(fd.get('id')); const pw = String(fd.get('password') ?? '');
  const { error } = await (await supabaseServer()).rpc('reset_staff_password', { p_user: id, p_password: pw || null });
  if (error) back(clean(error.message));
  revalidatePath('/users'); back(pw ? 'New password set.' : 'Password reset to the default (Cwms@2026).', true);
}
