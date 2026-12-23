import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
// Probes every table and function the system needs. A "missing" code means: the SQL step was not run, or the item is not exposed in Settings > Data API.
const MISSING = ['PGRST202', 'PGRST205', '42P01', '42883', 'PGRST200'];
const TABLES: [string, string][] = [['user_permissions', '8'], ['staff_invites', '8'], ['budgets', '8'], ['finance_transactions', '8'], ['beneficiary_profiles', '10'], ['beneficiary_programmes', '10'], ['change_requests', '13'], ['presence', '15'], ['messages', '17'], ['chat_reads', '17']];
const FUNCS: [string, string, object][] = [['payment_roster', '8', {}], ['my_permissions', '8', {}], ['set_user_permissions', '8', { p_user: '00000000-0000-0000-0000-000000000000', p_allow: [] }], ['invite_staff', '8 / 16', { p_email: 'a@b', p_full_name: 'x', p_role: 'secretary' }], ['register_full', '10', { p: {}, p_data: {}, p_programmes: [] }], ['request_enrolment', '16', { p_beneficiary: '00000000-0000-0000-0000-000000000000', p_cohort: '00000000-0000-0000-0000-000000000000' }],
  ['request_change', '13', { p_table: 'x', p_id: '00000000-0000-0000-0000-000000000000', p_action: 'x', p_changes: {}, p_reason: '', p_label: '' }], ['decide_change', '13', { p_id: '00000000-0000-0000-0000-000000000000', p_approve: false, p_reason: null }], ['remove_staff', '14', { p_user: '00000000-0000-0000-0000-000000000000', p_reason: 'x' }], ['touch_presence', '15', {}],
  ['send_message', '17', { p_to: null, p_body: '', p_attachments: [] }], ['unread_counts', '17', {}], ['chat_people', '17', {}], ['mark_chat_read', '17', { p_thread: 'x' }], ['clear_counts', '18', {}]];
export default async function Check() {
  const s = await requireSession(); const db = await supabaseServer();
  if (s.role !== 'project_director') return <p className="text-sm text-red-600">Only the Project Director can open this page.</p>;
  const rows: { name: string; step: string; ok: boolean; note: string }[] = [];
  for (const [t, step] of TABLES) { const { error } = await db.from(t).select('*', { head: true, count: 'exact' }).limit(1); rows.push({ name: `Table ${t}`, step, ok: !error || !MISSING.includes(error.code ?? ''), note: error ? `${error.code}: ${error.message}` : '' }); }
  for (const [f, step, args] of FUNCS) { const { error } = await db.rpc(f, args); rows.push({ name: `Function ${f}`, step, ok: !error || !MISSING.includes(error.code ?? ''), note: error && MISSING.includes(error.code ?? '') ? `${error.code}: ${error.message}` : '' }); }
  const bad = rows.filter(r => !r.ok);
  return (<div className="max-w-3xl space-y-3"><h1 className="text-xl font-bold">System Check</h1>
    {bad.length === 0 ? <p className="rounded-lg border border-green-400 bg-green-50 p-3 text-sm text-green-900">✓ Everything the system needs is installed and exposed.</p>
      : <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800"><b>{bad.length} item(s) are missing.</b> This is why dropdowns are empty, approvals fail or data does not update. Run the SQL step shown next to each (the file <b>RUN-ALL-steps-8-to-18.sql</b> does them all), then in Settings › Data API expose the missing items, then run <code>notify pgrst, 'reload schema';</code> alone.</p>}
    <div className="rounded-xl border bg-white">{rows.map(r => <div key={r.name} className="flex items-start justify-between gap-2 border-t px-3 py-1.5 text-sm first:border-0"><span>{r.ok ? '✅' : '❌'} {r.name}{!r.ok && <span className="block text-xs text-red-600">{r.note}</span>}</span><span className="shrink-0 text-xs text-slate-400">step {r.step}</span></div>)}</div></div>);
}
