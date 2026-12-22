import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import Flash from '@/app/flash';
import { ORG_EMAIL, OFFICIAL_FALLBACK, followsPolicy, signature } from '@/lib/org';
import StaffEmailForm from './form';
import AutoRefresh from '@/components/auto-refresh';
import Presence, { isOnline } from '@/components/presence';
import { fmtDate } from '@/lib/format';
export default async function StaffEmails({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams;
  if (!s.permissions.includes('users.manage')) return <p className="rounded-lg border bg-white p-4 text-sm">Only the Director can manage staff emails.</p>;
  const db = await supabaseServer();
  const [{ data: presenceRows }, { data: allInvites }] = await Promise.all([db.from('presence').select('user_id,last_seen_at'), db.from('staff_invites').select('email,invited_by,created_at')]);
  const [{ data: rolesRaw }, { data: staff }, { data: invites }] = await Promise.all([
    db.from('roles').select('*'), db.from('profiles').select('*').order('full_name'),
    db.from('staff_invites').select('email,full_name,role').is('claimed_at', null)]);
  const all = (rolesRaw ?? []) as { role: string; label: string; official?: boolean }[];
  const official = all.length && all.some(r => r.official) ? all.filter(r => r.official) : OFFICIAL_FALLBACK;
  const label = (r: string) => all.find(x => x.role === r)?.label ?? OFFICIAL_FALLBACK.find(x => x.role === r)?.label ?? r.replace(/_/g, ' ');
  const rows = [...(staff ?? []).map(u => ({ id: u.id as string | undefined, name: u.full_name, email: u.email ?? '', role: u.role, state: (u as any).removed_at ? 'Removed' : u.is_active ? 'Active' : 'Switched off' })), ...(invites ?? []).map(i => ({ id: undefined as string | undefined, name: i.full_name, email: i.email, role: i.role, state: 'Added, not signed in yet' }))];
  const seenOf = (id?: string) => (presenceRows ?? []).find((p: any) => p.user_id === id)?.last_seen_at as string | undefined;
  const nameOf = (id?: string | null) => (staff ?? []).find(p => p.id === id)?.full_name ?? 'the Director';
  const regOf = (email: string) => (allInvites ?? []).find(i => i.email.toLowerCase() === email.toLowerCase());
  const online = rows.filter(r => isOnline(seenOf(r.id))).length;
  return (<div className="max-w-4xl space-y-4"><AutoRefresh /><Flash ok={sp.ok} err={sp.err} /><h1 className="text-xl font-bold">Staff Email Directory</h1>
    <div className="rounded-xl border bg-white p-3 text-sm"><b>Official organisation email:</b> {ORG_EMAIL}<br /><span className="text-xs text-slate-500">Policy: every person uses their own first name, like <b>marycwm26@gmail.com</b>. Never use job titles such as directorcwm@gmail.com.</span></div>
    <section className="space-y-2"><h2 className="font-semibold">Register a staff member</h2><StaffEmailForm roles={official} /></section>
    <section className="space-y-2"><h2 className="font-semibold">Directory ({rows.length}) · <span className="text-green-700">{online} online now</span></h2>
      {rows.map(r => <details key={r.email} className="rounded-xl border bg-white p-3 text-sm"><summary className="cursor-pointer"><Presence seen={seenOf(r.id)} /> <b>{r.name}</b> · {label(r.role)} · {r.email} <span className="ml-1 text-xs text-slate-500">{r.state}</span>{r.email && !followsPolicy(r.email) && <span className="ml-1 rounded bg-amber-100 px-1 text-xs text-amber-800">not CWM-style</span>}</summary>
        <p className="mt-2 text-xs text-slate-600">{regOf(r.email) ? `Registered and approved by ${nameOf(regOf(r.email)!.invited_by)} on ${fmtDate(regOf(r.email)!.created_at)}.` : 'Existing account.'}</p>
        <p className="mt-1 text-xs text-slate-500">Email signature to paste into Gmail (Settings &gt; Signature):</p>
        <pre className="mt-1 whitespace-pre-wrap rounded bg-slate-50 p-2 text-xs">{signature(r.name, label(r.role), r.email)}</pre></details>)}</section>
    <section className="rounded-xl border bg-white p-3 text-sm"><h2 className="mb-1 font-semibold">Receiving the organisation’s mail</h2>
      <p>Individual Gmail accounts do not receive copies of {ORG_EMAIL} by themselves. In the {ORG_EMAIL} Gmail account open <b>Settings &gt; See all settings &gt; Forwarding and POP/IMAP</b> and add each person’s address (Gmail sends them a code to confirm), or use <b>Settings &gt; Accounts &gt; Grant access to your account</b> (delegation). Do not share passwords.</p>
      <p className="mt-2 text-xs text-slate-500">Reading and sending email inside CWEMS is not built yet. It needs Google’s authorised sign-in (OAuth) for the organisation account.</p></section></div>);
}
