import { supabaseServer } from '@/lib/supabase/server';
// One record as a CSV file. The NRC is never included.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const db = await supabaseServer();
  const { data: b } = await db.from('beneficiaries').select('*').eq('id', id).maybeSingle();
  if (!b) return new Response('Not found', { status: 404 });
  const { data: p } = await db.from('beneficiary_profiles').select('data').eq('beneficiary_id', id).maybeSingle();
  const { data: r } = await db.from('registration_review').select('approval_status,approval_date,remarks').eq('beneficiary_id', id).maybeSingle();
  const skip = new Set(['id', 'created_by', 'assigned_field_officer']);
  const row: Record<string, unknown> = { ...Object.fromEntries(Object.entries(b).filter(([k]) => !skip.has(k))), ...((p?.data ?? {}) as object), review_status: r?.approval_status ?? 'pending', review_date: r?.approval_date, review_remarks: r?.remarks };
  const q = (v: unknown) => { let s = v == null ? '' : String(v); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const keys = Object.keys(row);
  return new Response(keys.map(q).join(',') + '\n' + keys.map(k => q(row[k])).join(',') + '\n', { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${b.beneficiary_no}.csv"` } });
}
