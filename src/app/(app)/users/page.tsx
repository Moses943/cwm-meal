import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import Link from 'next/link';
import AutoRefresh from '@/components/auto-refresh';
import Presence, { isOnline } from '@/components/presence';
import { ROLE_FALLBACK } from '@/lib/modules';
import { grantRole, inviteStaff, updateStaff, removeStaff, cancelInvite, resetPassword } from './actions';
import CreateLogin from './create-login';

export default async function Users({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession();
  const sp = await searchParams;
  if (!s.permissions.includes('users.manage'))
    return <p className="rounded-lg border bg-white p-4 text-sm">Your role ({s.role.replace(/_/g, ' ')}) cannot manage staff. Only the Project Director and the Administrator can.</p>;
  const supabase = await supabaseServer();
  const [{ data: rolesRaw }, { data: staff }, { data: pending }, { data: presenceRows }, { data: invites }, { data: defPw }] = await Promise.all([
    supabase.from('roles').select('*').order('label'),
    supabase.from('profiles').select('*').order('full_name'),
    supabase.rpc('pending_signups'),
    supabase.from('presence').select('user_id,last_seen_at'),
    supabase.from('staff_invites').select('email,full_name,role').is('claimed_at', null),
    supabase.rpc('default_password_users'),
  ]);
  const onDefault = new Set(((defPw ?? []) as { user_id: string }[]).map(x => x.user_id));
  const roles = rolesRaw?.length ? rolesRaw : ROLE_FALLBACK;
  const seenOf = (id: string) => (presenceRows ?? []).find((p: any) => p.user_id === id)?.last_seen_at as string | undefined;
  const onlineNow = (staff ?? []).filter(u => isOnline(seenOf(u.id))).length;
  const isAdmin = s.permissions.includes('admin.manage');
  const options = (roles ?? []).filter(r => isAdmin || r.role !== 'system_admin');
  const newOptions = options.filter((r: any) => r.official !== false || !('official' in r));
  const label = (r: string) => roles?.find(x => x.role === r)?.label ?? r;
  return (
    <div className="max-w-4xl space-y-6"><AutoRefresh />
      <div><h1 className="text-xl font-bold">Staff and User Management</h1>
        <p className="text-sm text-slate-500">Register each person first (Add a person, or Staff Email Directory). Only registered emails can create an account and sign in.</p></div>
      {sp.ok && <p className="rounded-lg border border-green-300 bg-green-50 p-3 text-sm text-green-800">{sp.ok}</p>}
      {sp.err && <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.err}</p>}

      <section className="space-y-2"><h2 className="font-semibold">Waiting for access ({pending?.length ?? 0})</h2>
        {!pending?.length && <p className="text-sm text-slate-400">No one is waiting.</p>}
        {pending?.map((p: { id: string; email: string; full_name: string }) => (
          <form key={p.id} action={grantRole} className="flex flex-wrap items-end gap-2 rounded-xl border bg-white p-3">
            <input type="hidden" name="email" value={p.email} />
            <div className="min-w-40 flex-1"><label className="label">Name</label><input name="name" defaultValue={p.full_name} className="input" required /></div>
            <div className="min-w-40 flex-1"><label className="label">Email</label><div className="py-2 text-sm">{p.email}</div></div>
            <div><label className="label">Role</label><select name="role" className="input" required defaultValue=""><option value="" disabled>Choose…</option>{options.map(r => <option key={r.role} value={r.role}>{r.label}</option>)}</select></div>
            <button className="btn">Give access</button></form>))}
      </section>

      <section className="space-y-2"><h2 className="font-semibold">Create a login for a new staff member</h2>
        <p className="text-xs text-slate-500">Type the name and choose the position. The system makes the login and the default password (Cwms@2026) straight away. Give both to the person.</p>
        <CreateLogin options={newOptions} /></section>

      <section className="space-y-2"><h2 className="font-semibold">Add a person with their own email</h2>
        <p className="text-xs text-slate-500">Type their name, email and role. If they already have an account they get access now. If not, they get it automatically when they sign up with that email.</p>
        <form action={inviteStaff} className="flex flex-wrap items-end gap-2 rounded-xl border bg-white p-3">
          <div className="min-w-40 flex-1"><label className="label">Full name</label><input name="name" className="input" required /></div>
          <div className="min-w-40 flex-1"><label className="label">Email</label><input name="email" type="email" className="input" required /></div>
          <div><label className="label">Role</label><select name="role" className="input" required defaultValue=""><option value="" disabled>Choose…</option>{newOptions.map(r => <option key={r.role} value={r.role}>{r.label}</option>)}</select></div>
          <button className="btn">Give access</button></form></section>

      {!!invites?.length && <section className="space-y-2"><h2 className="font-semibold">Added, not yet signed up ({invites.length})</h2>{invites.map(i => <form key={i.email} action={cancelInvite} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-white p-3 text-sm"><input type="hidden" name="email" value={i.email} /><span>{i.full_name} · {i.email} · {label(i.role)}</span><button className="rounded-md border border-red-400 px-3 py-1 text-xs text-red-700">Remove invitation</button></form>)}</section>}

      <section className="space-y-2"><h2 className="font-semibold">Staff ({staff?.length ?? 0}) · <span className="text-green-700">{onlineNow} online now</span></h2>
        <div className="space-y-2">{staff?.map(u => {
          const locked = u.role === 'system_admin' && !isAdmin;
          return (
            <div key={u.id} className="space-y-1"><form action={updateStaff} className="flex flex-wrap items-center gap-2 rounded-xl border bg-white p-3">
              <input type="hidden" name="id" value={u.id} />
              <div className="min-w-44 flex-1"><div className="text-sm font-medium">{u.full_name}</div><div className="text-xs text-slate-500">{u.email}</div><Presence seen={seenOf(u.id)} /></div>
              {locked ? <div className="text-sm">{label(u.role)} <span className="text-xs text-slate-400">(needs Administrator rights)</span></div> : <>
                <select name="role" defaultValue={u.role} className="input w-auto">{options.map(r => <option key={r.role} value={r.role}>{r.label}</option>)}</select>
                <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="active" defaultChecked={u.is_active} /> Active</label>
                <button className="btn">Save</button><Link href={`/users/${u.id}`} className="rounded-md border px-3 py-1.5 text-sm">What they can see and do</Link></>}
            </form>
            {!u.removed_at && !locked && <details className="px-1"><summary className="cursor-pointer text-xs underline">Password{onDefault.has(u.id) && <span className="ml-1 rounded bg-amber-100 px-1.5 text-amber-800">still the default password</span>}</summary>
              <form action={resetPassword} className="mt-1 flex flex-wrap items-end gap-2 rounded-lg border bg-slate-50 p-2"><input type="hidden" name="id" value={u.id} />
                <label className="min-w-48 flex-1 text-xs">New password (leave empty to reset to the default)<input name="password" type="text" autoComplete="off" minLength={8} className="input" placeholder="at least 8 characters" /></label>
                <button className="btn">Change password</button></form></details>}
            {u.removed_at ? <p className="px-1 text-xs text-red-700">Removed {u.removed_at.slice(0, 10)}: {u.removed_reason}. To give access again, add them again under Add a person.</p>
              : u.id !== s.id && u.role !== 'project_director' && !locked && <details className="px-1"><summary className="cursor-pointer text-xs text-red-700 underline">Remove this person (stopped working)</summary>
                <form action={removeStaff} className="mt-1 flex flex-wrap items-end gap-2 rounded-lg border border-red-200 bg-red-50 p-2"><input type="hidden" name="id" value={u.id} />
                  <label className="min-w-48 flex-1 text-xs">Reason *<input name="reason" required className="input" placeholder="e.g. Left the ministry" /></label>
                  <button className="rounded-md bg-red-700 px-3 py-1.5 text-sm text-white">Remove</button>
                  <p className="w-full text-[11px] text-slate-600">They can no longer sign in. Records they created stay. You can give access again later.</p></form></details>}</div>);
        })}</div></section>
    </div>);
}
