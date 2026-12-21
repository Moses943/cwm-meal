export type Widow = { id: string; no: string; name: string; cohort: string; status: string };
export async function enrolledWidows(db: any): Promise<Widow[]> {
  const { data } = await db.from('enrolments').select('cohort_id,beneficiary:beneficiaries(id,beneficiary_no,full_name,status)').eq('status', 'approved');
  return (data ?? []).filter((e: any) => e.beneficiary).map((e: any) => ({ id: e.beneficiary.id, no: e.beneficiary.beneficiary_no, name: e.beneficiary.full_name, cohort: e.cohort_id, status: e.beneficiary.status }));
}
export async function allWidows(db: any): Promise<Widow[]> {
  const { data } = await db.from('beneficiaries').select('id,beneficiary_no,full_name,status').eq('is_archived', false).order('beneficiary_no');
  return (data ?? []).map((b: any) => ({ id: b.id, no: b.beneficiary_no, name: b.full_name, cohort: '', status: b.status }));
}
export const label = (w: { no: string; name: string }) => `${w.no} · ${w.name}`;
export const num = (v: FormDataEntryValue | null) => (v === null || v === '' ? null : Number(v));
export const txt = (v: FormDataEntryValue | null) => { const s = String(v ?? '').trim(); return s === '' ? null : s; };
export async function getSettings(db: any): Promise<Record<string, number>> {
  const { data } = await db.from('system_settings').select('key,value');
  const o: Record<string, number> = { target_attendance_rate: 80, target_graduation_rate: 80, target_business_rate: 60, target_income_increase_pct: 50, monthly_support_zmw: 500 };
  for (const r of data ?? []) { const n = Number(r.value); if (!Number.isNaN(n)) o[r.key] = n; }
  return o;
}
export async function indicators(db: any) {
  const st = await getSettings(db);
  const [{ data: att }, { data: enr }, { data: grads }, { data: biz }, { data: asm }, { data: cohort }, { data: c }] = await Promise.all([
    db.from('training_attendance').select('present'), db.from('enrolments').select('id').eq('status', 'approved'),
    db.from('graduations').select('id').eq('status', 'approved'), db.from('businesses').select('id').eq('status', 'running'),
    db.from('assessments').select('beneficiary_id,kind,monthly_income_zmw'),
    db.from('programme_cohorts').select('name,target_beneficiaries').eq('is_active', true).order('start_date', { ascending: false }).limit(1).maybeSingle(),
    db.from('v_dashboard_counts').select('*').single()]);
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null);
  const present = (att ?? []).filter((a: any) => a.present).length;
  const by: Record<string, { b?: number; e?: number }> = {};
  for (const a of asm ?? []) { by[a.beneficiary_id] ??= {}; by[a.beneficiary_id][a.kind === 'baseline' ? 'b' : 'e'] = Number(a.monthly_income_zmw); }
  const ups = Object.values(by).filter(x => x.b && x.b > 0 && x.e !== undefined).map(x => ((x.e! - x.b!) / x.b!) * 100);
  const incomeUp = ups.length ? Math.round(ups.reduce((a, b) => a + b, 0) / ups.length) : null;
  return { st, cohort, counts: c, enrolled: (enr ?? []).length,
    rows: [
      { name: 'Registered vs cohort target', value: pct(c?.registered ?? 0, cohort?.target_beneficiaries ?? 0), target: 100, note: `${c?.registered ?? 0} of ${cohort?.target_beneficiaries ?? '–'}` },
      { name: 'Attendance rate', value: pct(present, (att ?? []).length), target: st.target_attendance_rate, note: `${present} of ${(att ?? []).length} records` },
      { name: 'Graduation rate', value: pct((grads ?? []).length, (enr ?? []).length), target: st.target_graduation_rate, note: `${(grads ?? []).length} of ${(enr ?? []).length} enrolled` },
      { name: 'Widows with a running business', value: pct((biz ?? []).length, (enr ?? []).length), target: st.target_business_rate, note: `${(biz ?? []).length} of ${(enr ?? []).length} enrolled` },
      { name: 'Average income increase (baseline to endline)', value: incomeUp, target: st.target_income_increase_pct, note: `${ups.length} widows with both assessments` }] };
}
export const EXPENSE_CATEGORIES = ['Welfare support', 'Staff payments', 'Food packages', 'Training', 'Transport', 'Business start-up capital', 'Administration', 'Monitoring and evaluation', 'Other expense'];
export const INCOME_CATEGORIES = ['Donation', 'Church support', 'Grant', 'Other income'];
