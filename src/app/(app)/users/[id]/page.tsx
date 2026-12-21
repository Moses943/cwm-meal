import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import Flash from '@/app/flash';
import { saveAccess } from '../actions';

const GROUPS: [string, string[]][] = [
  ['Widows and registration', ['beneficiary.register', 'beneficiary.view_all', 'beneficiary.view_assigned', 'beneficiary.view_nrc', 'beneficiary.update']],
  ['Enrolment and graduation', ['enrolment.request', 'enrolment.approve', 'graduation.approve']],
  ['Training, food, business and M&E', ['training.manage', 'food.record', 'business.manage', 'business.approve', 'me.manage', 'report.approve']],
  ['Money', ['finance.view', 'finance.record', 'finance.approve', 'budget.manage']],
  ['Administration', ['users.manage', 'settings.manage', 'audit.view', 'admin.manage']],
];
const LABELS: Record<string, string> = {
  'beneficiary.register': 'Enter (register) new widows into the system',
  'beneficiary.view_all': 'See ALL widows and client records',
  'beneficiary.view_assigned': 'See only the widows assigned to them',
  'beneficiary.view_nrc': 'See the full NRC number',
  'beneficiary.update': 'Change a widow’s details (a reason is recorded)',
  'enrolment.request': 'Put widows forward for the programme (request enrolment)',
  'enrolment.approve': 'Approve enrolment of widows',
  'graduation.approve': 'Approve graduation and certificates',
  'training.manage': 'Run training: sessions, attendance and marks',
  'food.record': 'Record food package distribution',
  'business.manage': 'Record businesses, business plans and capital',
  'business.approve': 'Approve business plans',
  'me.manage': 'Monitoring and evaluation: baseline, endline and follow-ups',
  'report.approve': 'View and approve reports',
  'finance.view': 'See all accounts, budgets and financial reports',
  'finance.record': 'Record payments to widows, staff and expenses',
  'finance.approve': 'Approve or reverse payments and financial entries',
  'budget.manage': 'Create and change budgets',
  'users.manage': 'Add people and set what they can see and do',
  'settings.manage': 'Change system settings and targets',
  'audit.view': 'See the audit log (who did what)',
  'admin.manage': 'Administrator rights',
};
export default async function Access({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const { id } = await params; const sp = await searchParams;
  if (!s.permissions.includes('users.manage')) return <p className="rounded-lg border bg-white p-4 text-sm">Only the Project Director and the Administrator can change access.</p>;
  const db = await supabaseServer();
  const [{ data: person }, { data: perms }, { data: defaults }, { data: over }, { data: roles }] = await Promise.all([
    db.from('profiles').select('id,full_name,email,role').eq('id', id).maybeSingle(),
    db.from('permissions').select('code,description').order('code'),
    db.rpc('role_default_permissions', { p_user: id }),
    db.from('user_permissions').select('permission,allowed').eq('user_id', id),
    db.from('roles').select('role,label')]);
  if (!person) notFound();
  const def = new Set<string>((defaults as string[]) ?? []);
  const ov = new Map((over ?? []).map(o => [o.permission, o.allowed as boolean]));
  const on = (c: string) => (ov.has(c) ? ov.get(c)! : def.has(c));
  const known = new Set(GROUPS.flatMap(g => g[1]));
  const groups: [string, string[]][] = [...GROUPS, ['Other', (perms ?? []).map(p => p.code).filter(c => !known.has(c))]];
  const desc = new Map((perms ?? []).map(p => [p.code, p.description]));
  const self = person.id === s.id;
  return (<div className="max-w-3xl space-y-4">
    <Link href="/users" className="text-sm text-brand underline">← Staff</Link>
    <div><h1 className="text-xl font-bold">{person.full_name}</h1><p className="text-sm text-slate-500">{person.email} · {roles?.find(r => r.role === person.role)?.label ?? person.role}</p></div>
    <Flash ok={sp.ok} err={sp.err} />
    <p className="text-sm text-slate-600">Tick the boxes for the work this person will do. For example, tick “Enter (register) new widows” for an M&E Officer who will register clients. Ticks start from their role. Anything you change here applies only to them. Menu items appear or disappear to match.</p>
    {self && <p className="text-sm text-amber-700">You cannot change your own access.</p>}
    <form action={saveAccess} className="space-y-4"><input type="hidden" name="id" value={id} />
      {groups.filter(g => g[1].length).map(([title, codes]) => <div key={title} className="rounded-xl border bg-white p-3"><h2 className="mb-2 font-semibold">{title}</h2>
        {codes.map(c => <label key={c} className="flex items-start gap-2 py-1 text-sm"><input type="checkbox" name="allow" value={c} defaultChecked={on(c)} disabled={self} className="mt-1" />
          <span>{LABELS[c] ?? desc.get(c) ?? c}{ov.has(c) && <em className="ml-2 text-xs text-amber-600">changed from role default</em>}</span></label>)}</div>)}
      {!self && <button className="btn">Save access</button>}</form>
    <p className="text-xs text-slate-500">Safety rules still apply: nobody can approve their own request, whatever rights they have.</p>
  </div>);
}
