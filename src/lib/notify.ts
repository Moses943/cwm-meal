import type { SupabaseClient } from '@supabase/supabase-js';
export type Note = { kind: 'todo' | 'info'; text: string; href: string; when?: string };
type S = { id: string; role: string; permissions: string[] };
// What needs this person's attention, and what was decided on their requests. Every query is limited by RLS.
export async function getNotes(db: SupabaseClient, s: S): Promise<Note[]> {
  const can = (p: string) => s.permissions.includes(p);
  const dir = s.role === 'project_director';
  const notes: Note[] = [];
  const name = (x: any) => x?.beneficiary?.full_name ?? 'A widow';
  const jobs: Promise<void>[] = [];
  if (can('enrolment.approve')) jobs.push((async () => {
    const { data } = await db.from('enrolments').select('id,requested_by,created_at,beneficiary:beneficiaries(full_name),cohort:programme_cohorts(name)').eq('status', 'requested');
    for (const e of (data ?? []) as any[]) if (dir || e.requested_by !== s.id) notes.push({ kind: 'todo', text: `Approve enrolment: ${name(e)} → ${e.cohort?.name ?? ''}`, href: '/enrolment', when: e.created_at });
  })());
  if (can('graduation.approve')) jobs.push((async () => {
    const { data } = await db.from('graduations').select('id,requested_by,created_at,beneficiary:beneficiaries(full_name)').eq('status', 'requested');
    for (const g of (data ?? []) as any[]) if (dir || g.requested_by !== s.id) notes.push({ kind: 'todo', text: `Approve graduation: ${name(g)}`, href: '/graduation', when: g.created_at });
  })());
  if (can('business.approve')) jobs.push((async () => {
    const { data } = await db.from('business_plans').select('id,created_by,created_at,business_name,beneficiary:beneficiaries(full_name)').eq('status', 'submitted');
    for (const p of (data ?? []) as any[]) if (dir || p.created_by !== s.id) notes.push({ kind: 'todo', text: `Approve business plan: ${p.business_name} (${name(p)})`, href: '/business-plans', when: p.created_at });
  })());
  if (can('report.approve')) jobs.push((async () => {
    const { data } = await db.from('testimonials').select('id,created_by,created_at,beneficiary:beneficiaries(full_name)').eq('status', 'draft');
    for (const t of (data ?? []) as any[]) if (dir || t.created_by !== s.id) notes.push({ kind: 'todo', text: `Approve testimonial: ${name(t)}`, href: '/testimonials', when: t.created_at });
  })());
  if (can('finance.approve')) jobs.push((async () => {
    const { data } = await db.from('finance_transactions').select('id,recorded_by,created_at,kind,category,amount_zmw').eq('status', 'recorded');
    for (const f of (data ?? []) as any[]) if (f.recorded_by !== s.id) notes.push({ kind: 'todo', text: `Approve ${f.kind}: ${f.category} K${Number(f.amount_zmw).toLocaleString('en-ZM')}`, href: '/finance', when: f.created_at });
    const { data: w } = await db.from('welfare_payments').select('id,recorded_by,created_at,amount_zmw').eq('status', 'recorded');
    for (const p of (w ?? []) as any[]) if (p.recorded_by !== s.id) notes.push({ kind: 'todo', text: `Approve welfare payment K${Number(p.amount_zmw).toLocaleString('en-ZM')}`, href: '/welfare', when: p.created_at });
  })());
  if (can('changes.approve')) jobs.push((async () => {
    const { data } = await db.from('change_requests').select('id,requested_by,requested_at,action,record_label').eq('status', 'pending');
    for (const c of (data ?? []) as any[]) if (dir || c.requested_by !== s.id) notes.push({ kind: 'todo', text: `Approve ${c.action === 'delete' ? 'DELETE' : 'edit'}: ${c.record_label}`, href: '/changes', when: c.requested_at });
  })());
  jobs.push((async () => {
    const { data } = await db.from('change_requests').select('id,status,action,record_label,decided_at').eq('requested_by', s.id).in('status', ['approved', 'rejected']).order('decided_at', { ascending: false }).limit(8);
    for (const c of (data ?? []) as any[]) notes.push({ kind: 'info', text: `Your ${c.action} request for ${c.record_label} was ${c.status}`, href: '/changes', when: c.decided_at });
  })());
  // Decisions on my own requests
  jobs.push((async () => {
    const { data } = await db.from('enrolments').select('id,status,created_at,beneficiary:beneficiaries(full_name)').eq('requested_by', s.id).in('status', ['approved', 'rejected']).order('created_at', { ascending: false }).limit(8);
    for (const e of (data ?? []) as any[]) notes.push({ kind: 'info', text: `Your enrolment request for ${name(e)} was ${e.status}`, href: '/enrolment', when: e.created_at });
    const { data: g } = await db.from('graduations').select('id,status,created_at,beneficiary:beneficiaries(full_name)').eq('requested_by', s.id).in('status', ['approved', 'rejected']).order('created_at', { ascending: false }).limit(8);
    for (const x of (g ?? []) as any[]) notes.push({ kind: 'info', text: `Graduation for ${name(x)} was ${x.status}`, href: '/graduation', when: x.created_at });
  })());
  await Promise.all(jobs.map(j => j.catch(() => undefined)));
  return notes.sort((a, b) => (a.kind === b.kind ? String(b.when).localeCompare(String(a.when)) : a.kind === 'todo' ? -1 : 1));
}
