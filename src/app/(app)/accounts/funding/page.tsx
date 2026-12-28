import { requireSession } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { zmw, fmtDate } from '@/lib/format';
import Flash from '@/app/flash';
import { Page, FormBar, Field, Table, Td, Empty } from '@/components/ui';
import { recordFunding, confirmReceipt, reverseReceipt } from '../actions';
import DocUploader from '../doc-uploader';
export default async function Funding({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireSession(); const sp = await searchParams; const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  const [{ data: donors }, { data }, { data: docs }] = await Promise.all([db.from('donors').select('id,name').order('name'), db.from('funding_receipts').select('*,donor:donors(name)').order('created_at', { ascending: false }).limit(300), db.from('funding_documents').select('receipt_id,path,file_name')]);
  const paths = (docs ?? []).map((x: any) => x.path); const url = new Map<string, string>();
  if (paths.length) { const { data: su } = await db.storage.from('accounts-docs').createSignedUrls(paths, 3600); for (const x of su ?? []) if (x.path && x.signedUrl) url.set(x.path, x.signedUrl); }
  const today = new Date().toISOString().slice(0, 10);
  return (<Page title="Funding Received"><Flash ok={sp.ok} err={sp.err} />
    {s.permissions.includes('finance.record') && <FormBar action={recordFunding} path="/accounts/funding" button="Record funding">
      <Field label="Date received"><input type="date" name="date" max={today} defaultValue={today} required className="input" /></Field>
      <Field label="Donor *"><select name="donor" required defaultValue="" className="input min-w-[12rem]"><option value="" disabled>{donors?.length ? 'Choose…' : 'Add a donor first'}</option>{donors?.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
      <Field label="Funding source *"><input name="source" required className="input" placeholder="Grant, donation…" /></Field>
      <Field label="Project (if restricted)"><input name="project" className="input" /></Field>
      <Field label="Amount (ZMW) *"><input type="number" name="amount" min="0.01" step="0.01" required className="input w-32" /></Field>
      <Field label="Payment method"><select name="method" className="input"><option>Bank transfer</option><option>Cash</option><option>Mobile money</option><option>Cheque</option></select></Field>
      <Field label="Bank reference"><input name="bank_ref" className="input" /></Field><Field label="Receipt number"><input name="receipt" className="input" /></Field><Field label="Description"><input name="desc" className="input" /></Field></FormBar>}
    <p className="text-xs text-slate-500">Money counts in the central account only after a different officer confirms it. Currency: ZMW.</p>
    <Empty n={data?.length ?? 0} text="No funding recorded yet." />
    {!!data?.length && <Table head={['No', 'Date', 'Donor', 'Source', 'Project', 'Amount', 'Reference', 'Documents', 'Status', 'Action']}>{data.map((r: any) => { const mine = (docs ?? []).filter((d: any) => d.receipt_id === r.id); return (<tr key={r.id}><Td>{r.receipt_no}</Td><Td>{fmtDate(r.date_received)}</Td><Td>{r.donor?.name}</Td><Td>{r.funding_source}</Td><Td>{r.project_name}</Td><Td>{zmw(r.amount_zmw)}</Td><Td>{[r.bank_reference, r.receipt_number].filter(Boolean).join(' / ')}</Td>
      <Td><div className="space-y-1">{mine.map((d: any) => <a key={d.path} href={url.get(d.path)} target="_blank" className="block text-xs underline">{d.file_name}</a>)}{s.permissions.includes('finance.record') && r.status !== 'reversed' && user && <DocUploader receipt={r.id} me={user.id} />}</div></Td>
      <Td className="capitalize">{r.status}{r.reversal_reason ? ` (${r.reversal_reason})` : ''}</Td>
      <Td><div className="flex flex-col gap-1 print:hidden">{r.status === 'recorded' && s.permissions.includes('finance.approve') && r.recorded_by !== user?.id && <form action={confirmReceipt}><input type="hidden" name="id" value={r.id} /><button className="btn">Confirm</button></form>}
        {r.status === 'recorded' && r.recorded_by === user?.id && <span className="text-xs text-slate-400">Another officer must confirm</span>}
        {r.status !== 'reversed' && s.permissions.includes('finance.approve') && <form action={reverseReceipt} className="flex gap-1"><input type="hidden" name="id" value={r.id} /><input name="reason" required placeholder="Reason to correct" className="input w-32" /><button className="btn">Reverse</button></form>}</div></Td></tr>); })}</Table>}</Page>);
}
