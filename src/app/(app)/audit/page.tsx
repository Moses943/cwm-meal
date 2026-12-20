import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { Page, Table, Td, Empty } from '@/components/ui';
export default async function Audit() {
  const s = await requireSession(); const db = await supabaseServer();
  const can = s.permissions.includes('audit.view');
  const { data } = can ? await db.from('audit_logs').select('id,occurred_at,user_id,action,table_name,record_id,reason').order('id', { ascending: false }).limit(200) : { data: [] as any[] };
  const { data: names } = await db.from('profiles').select('id,full_name');
  const nm = new Map((names ?? []).map(n => [n.id, n.full_name]));
  return (<Page title="Audit Logs">{!can && <p className="text-sm text-red-600">Your role cannot view the audit log.</p>}
    <p className="text-sm text-slate-500">Latest 200 actions. The log cannot be changed or deleted.</p>
    <Empty n={can ? data?.length ?? 0 : 1} text="No entries yet." />
    {!!data?.length && <Table head={['When', 'Who', 'Action', 'Table', 'Record', 'Reason']}>{data.map((a: any) => <tr key={a.id}><Td className="whitespace-nowrap">{new Date(a.occurred_at).toLocaleString('en-GB')}</Td><Td>{nm.get(a.user_id) ?? 'System'}</Td><Td>{a.action}</Td><Td>{a.table_name}</Td><Td className="font-mono text-xs">{String(a.record_id ?? '').slice(0, 8)}</Td><Td>{a.reason}</Td></tr>)}</Table>}</Page>);
}
