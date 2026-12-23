import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import Flash from '@/app/flash';
import { clearData } from './actions';
const GROUPS: [string, string, string][] = [
  ['widows', 'All widows and everything about them', 'Profiles, registration forms, enrolments, attendance, scores, payments, food, businesses, follow-ups, testimonials, graduations. Widow numbers start again.'],
  ['mobilisation', 'Mobilisation contacts', 'People contacted before registration.'],
  ['enrolments', 'Enrolments only', 'Which widow is in which cohort.'],
  ['training', 'Training sessions, attendance and scores', ''],
  ['welfare', 'Welfare payments', 'The K500 monthly payments.'],
  ['food', 'Food package records', ''],
  ['finance', 'Financial records', 'Income and expenses entered by Accounts.'],
  ['budgets', 'Budgets', ''],
  ['business', 'Business plans and businesses', ''],
  ['followups', 'Field follow-ups', ''],
  ['testimonials', 'Testimonials', ''],
  ['graduation', 'Graduations and post-graduation checks', ''],
  ['cohorts', 'Cohorts', 'Only works when no widow or record still uses the cohort.'],
  ['changes', 'Change requests', 'Pending and past edit or delete requests.'],
  ['messages', 'Messages (chat)', 'Messages only. Attached files stay in storage.']];
export default async function ClearData({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams;
  if (s.role !== 'project_director') return <p className="text-sm text-red-600">Only the Project Director can clear data.</p>;
  const { data, error } = await (await supabaseServer()).rpc('clear_counts'); const n = (data ?? {}) as Record<string, number>;
  return (<div className="max-w-3xl space-y-4"><h1 className="text-xl font-bold">Clear Data</h1><Flash ok={sp.ok} err={sp.err} />
    <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"><b>This cannot be undone.</b> Download a copy first from <a className="underline" href="/backup">Backup and Data Export</a>. Staff accounts, positions, access rights, settings and the audit log are never cleared. Every clearing is written in the audit log.</p>
    {error && <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">Not ready: {error.message}. Run SQL step 18 and expose the functions clear_counts and clear_data in Supabase › Data API.</p>}
    {GROUPS.map(([k, label, note]) => (<form key={k} action={clearData} className="space-y-2 rounded-xl border bg-white p-3"><input type="hidden" name="scope" value={k} />
      <div className="flex items-start justify-between gap-2"><div><div className="font-semibold">{label}</div>{note && <div className="text-xs text-slate-500">{note}</div>}</div><span className="shrink-0 rounded-full bg-slate-100 px-2 text-xs">{n[k] ?? '–'} records</span></div>
      <div className="flex gap-2"><input name="confirm" placeholder="Type DELETE" autoComplete="off" className="input w-36" /><button className="rounded-md border border-red-400 px-3 text-sm text-red-700">Clear</button></div></form>))}
    <form action={clearData} className="space-y-2 rounded-xl border-2 border-red-500 bg-red-50 p-3"><input type="hidden" name="scope" value="all" />
      <div className="font-bold text-red-800">Clear EVERYTHING</div><div className="text-xs text-red-700">Removes all widows, records, finance, budgets, cohorts and messages in one go.</div>
      <div className="flex gap-2"><input name="confirm" placeholder="Type DELETE ALL DATA" autoComplete="off" className="input w-56" /><button className="rounded-md bg-red-600 px-3 text-sm font-semibold text-white">Clear everything</button></div></form></div>);
}
