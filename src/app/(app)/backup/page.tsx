import { requireSession } from '@/lib/auth';
import { Page, Card } from '@/components/ui';
const TABLES: [string, string][] = [['beneficiaries', 'Beneficiary profiles'], ['enrolments', 'Enrolments'], ['training_sessions', 'Training sessions'], ['training_attendance', 'Attendance'], ['training_assessments', 'Training scores'],
  ['welfare_payments', 'Welfare payments'], ['food_distributions', 'Food distributions'], ['assessments', 'Baseline and endline'], ['business_plans', 'Business plans'], ['businesses', 'Businesses'], ['follow_ups', 'Follow-ups'],
  ['testimonials', 'Testimonials'], ['graduations', 'Graduations and certificates'], ['post_graduation_checks', 'Post-graduation checks'], ['mobilisation_contacts', 'Mobilisation contacts'], ['finance_transactions', 'Financial records'], ['budgets', 'Budgets'], ['audit_logs', 'Audit log']];
export default async function Backup() {
  const s = await requireSession(); const can = s.permissions.includes('settings.manage');
  return (<Page title="Backup and Data Export">
    {!can ? <p className="text-sm text-red-600">Only the Project Director or an Administrator can export data.</p> : <>
      <p className="text-sm text-slate-600">Download any table as a spreadsheet (CSV) file. National ID numbers are never included. Keep the files safe: they contain personal information.</p>
      <div className="grid gap-2 sm:grid-cols-2">{TABLES.map(([t, l]) => <Card key={t} className="flex items-center justify-between"><span className="text-sm">{l}</span><a className="btn" href={`/backup/export?t=${t}`}>Download</a></Card>)}</div></>}
  </Page>);
}
