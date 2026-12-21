import { redirect } from 'next/navigation';
import { supabaseServer } from './supabase/server';

export type Session = { id: string; fullName: string; role: string; permissions: string[] };

export async function requireSession(): Promise<Session> {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  let { data: profile } = await supabase.from('profiles').select('full_name, role, is_active').eq('id', user.id).maybeSingle();
  if (!profile) {
    // A person the Project Director added by email gets their profile the first time they sign in.
    const { data: claimed } = await supabase.rpc('claim_invite');
    if (claimed) ({ data: profile } = await supabase.from('profiles').select('full_name, role, is_active').eq('id', user.id).maybeSingle());
  }
  if (!profile) redirect('/pending');
  if (!profile.is_active) redirect('/pending?r=inactive');
  let permissions: string[] = [];
  const { data: mine, error } = await supabase.rpc('my_permissions');
  if (!error && Array.isArray(mine)) permissions = mine as string[];
  else {
    const { data: perms } = await supabase.from('role_permissions').select('permission').eq('role', profile.role);
    permissions = (perms ?? []).map(p => p.permission);
  }
  return { id: user.id, fullName: profile.full_name, role: profile.role, permissions };
}
