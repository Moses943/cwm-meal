// Configuration of every data-entry and report tab of the 22 modules. One engine (/t/[tab]) runs them all.
export type F = { n: string; l: string; t: 'text' | 'area' | 'number' | 'money' | 'date' | 'select' | 'ben' | 'yn'; req?: boolean; o?: string[] };
export type Entry = { kind: 'entry'; key: string; title: string; module: string; prefix: string; fields: F[]; unique?: string; hint?: string };
export type TableRep = { kind: 'table'; key: string; title: string; table: string; ben?: boolean; order?: string; eq?: [string, string]; inn?: [string, string[]]; group?: string; hint?: string; need?: string[] };
export type RecRep = { kind: 'records'; key: string; title: string; from: string; hint?: string };
export type Stats = { kind: 'stats'; key: string; title: string; items: { l: string; table: string; eq?: [string, string]; sum?: string; money?: boolean }[]; hint?: string };
export type Info = { kind: 'info'; key: string; title: string; text: string[] };
export type Compare = { kind: 'compare'; key: string; title: string };
export type Logins = { kind: 'logins'; key: string; title: string };
export type Builder = { kind: 'builder'; key: string; title: string };
export type Tab = Entry | TableRep | RecRep | Stats | Info | Compare | Logins | Builder;
const ben: F = { n: 'beneficiary', l: 'Widow', t: 'ben', req: true };
const date = (l = 'Date'): F => ({ n: 'date', l, t: 'date', req: true });
const rem: F = { n: 'remarks', l: 'Remarks', t: 'area' };
const E = (key: string, title: string, module: string, prefix: string, fields: F[], extra: Partial<Entry> = {}): Entry => ({ kind: 'entry', key, title, module, prefix, fields, ...extra });
export const TABS: Tab[] = [
  { kind: 'stats', key: 'programme-statistics', title: 'Programme Statistics', items: [
    { l: 'Total beneficiaries', table: 'beneficiaries' }, { l: 'Enrolled', table: 'beneficiaries', eq: ['status', 'enrolled'] }, { l: 'Active', table: 'beneficiaries', eq: ['status', 'active'] }, { l: 'Graduated', table: 'beneficiaries', eq: ['status', 'graduated'] },
    { l: 'Post-graduation', table: 'beneficiaries', eq: ['status', 'post_graduation'] }, { l: 'Withdrawn', table: 'beneficiaries', eq: ['status', 'withdrawn'] }, { l: 'Cohorts', table: 'programme_cohorts' },
    { l: 'Training sessions', table: 'training_sessions' }, { l: 'Businesses', table: 'businesses' }, { l: 'Graduations', table: 'graduations' }] },
  { kind: 'stats', key: 'financial-overview', title: 'Financial Overview', items: [
    { l: 'Funds received (ZMW)', table: 'finance_transactions', eq: ['kind', 'income'], sum: 'amount_zmw', money: true },
    { l: 'Expenditure (ZMW)', table: 'finance_transactions', eq: ['kind', 'expense'], sum: 'amount_zmw', money: true },
    { l: 'Welfare payments (ZMW)', table: 'welfare_payments', sum: 'amount_zmw', money: true }, { l: 'Budgeted (ZMW)', table: 'budgets', sum: 'amount_zmw', money: true },
    { l: 'Transactions recorded', table: 'finance_transactions' }, { l: 'Pending approvals', table: 'finance_transactions', eq: ['status', 'recorded'] }] },
  { kind: 'stats', key: 'welfare-overview', title: 'Welfare Overview', items: [
    { l: 'Welfare payments', table: 'welfare_payments' }, { l: 'Payments awaiting approval', table: 'welfare_payments', eq: ['status', 'recorded'] }, { l: 'Paid (ZMW)', table: 'welfare_payments', eq: ['status', 'approved'], sum: 'amount_zmw', money: true },
    { l: 'Food distributions', table: 'food_distributions' }, { l: 'Welfare registrations', table: 'module_records', eq: ['tab', 'welfare-registration'] }, { l: 'Needs assessments', table: 'module_records', eq: ['tab', 'needs-assessment'] }] },
  E('questionnaires', 'Questionnaire Management', 'baseline', 'QNR', [{ n: 'title', l: 'Questionnaire title', t: 'text', req: true }, { n: 'version', l: 'Version', t: 'text' }, { n: 'status', l: 'Status', t: 'select', o: ['Draft', 'Active', 'Retired'] }, { n: 'purpose', l: 'Purpose', t: 'area' }], { unique: 'title' }),
  E('questions', 'Questionnaire Questions', 'baseline', 'QST', [{ n: 'questionnaire', l: 'Questionnaire title', t: 'text', req: true }, { n: 'question', l: 'Question', t: 'area', req: true }, { n: 'answer_type', l: 'Answer type', t: 'select', o: ['Text', 'Number', 'Yes/No', 'Choice', 'Date'] }, { n: 'required', l: 'Required', t: 'yn' }]),
  { kind: 'table', key: 'baseline-results', title: 'Baseline Results', table: 'assessments', ben: true, eq: ['kind', 'baseline'], order: 'assessed_on' },
  { kind: 'table', key: 'baseline-reports', title: 'Baseline Reports', table: 'assessments', ben: true, eq: ['kind', 'baseline'], order: 'assessed_on', hint: 'Totals and averages of the baseline answers.' },
  { kind: 'table', key: 'training-reports', title: 'Training Reports', table: 'training_attendance', ben: true, order: 'created_at' },
  E('graduation-requirements', 'Graduation Requirements', 'graduation', 'GRQ', [{ n: 'requirement', l: 'Requirement', t: 'text', req: true }, { n: 'minimum', l: 'Minimum / target', t: 'text' }, { n: 'status', l: 'Status', t: 'select', o: ['Active', 'Inactive'] }, { n: 'description', l: 'Description', t: 'area' }], { unique: 'requirement' }),
  E('readiness-assessment', 'Readiness Assessment', 'graduation', 'RDY', [ben, date('Assessed on'), { n: 'attendance_ok', l: 'Attendance met', t: 'yn' }, { n: 'business_ok', l: 'Business running', t: 'yn' }, { n: 'savings_ok', l: 'Saving regularly', t: 'yn' }, { n: 'score', l: 'Score (0-100)', t: 'number' }, rem]),
  E('graduation-eligibility', 'Graduation Eligibility', 'graduation', 'ELG', [ben, date('Decided on'), { n: 'eligible', l: 'Eligible', t: 'select', req: true, o: ['Yes', 'No', 'Conditional'] }, { n: 'reason', l: 'Reason', t: 'area' }]),
  { kind: 'records', key: 'readiness-reports', title: 'Readiness Reports', from: 'readiness-assessment' },
  E('welfare-registration', 'Welfare Registration', 'welfare', 'WLR', [ben, date('Registered on'), { n: 'household', l: 'People in the household', t: 'number' }, { n: 'vulnerabilities', l: 'Vulnerabilities', t: 'area' }]),
  E('needs-assessment', 'Needs Assessment', 'welfare', 'NDS', [ben, date('Assessed on'), { n: 'need', l: 'Main need', t: 'select', req: true, o: ['Food', 'Clothing', 'Health', 'School fees', 'Shelter', 'Other'] }, { n: 'urgency', l: 'Urgency', t: 'select', o: ['Low', 'Medium', 'High'] }, { n: 'details', l: 'Details', t: 'area' }]),
  E('other-welfare', 'Other Welfare Support', 'welfare', 'OWS', [ben, date(), { n: 'support', l: 'Support given', t: 'text', req: true }, { n: 'value', l: 'Value (ZMW)', t: 'money' }, rem]),
  { kind: 'table', key: 'welfare-reports', title: 'Welfare Reports', table: 'welfare_payments', ben: true, order: 'created_at', need: ['finance.view', 'finance.record', 'finance.approve'] },
  E('donors', 'Donor Records', 'accounts', 'DNR', [{ n: 'donor', l: 'Donor name', t: 'text', req: true }, { n: 'type', l: 'Type', t: 'select', o: ['Individual', 'Organisation', 'Church', 'Other'] }, { n: 'contact', l: 'Contact', t: 'text' }, { n: 'amount', l: 'Amount (ZMW)', t: 'money' }, date('Date received'), { n: 'purpose', l: 'Purpose', t: 'text' }, { n: 'receipt', l: 'Receipt number', t: 'text' }]),
  { kind: 'table', key: 'financial-statements', title: 'Financial Statements', table: 'finance_transactions', order: 'txn_date', group: 'kind', need: ['finance.view', 'finance.record', 'finance.approve'] },
  E('budget-approval', 'Budget Approval', 'budgets', 'BAP', [{ n: 'budget', l: 'Budget / reference', t: 'text', req: true }, { n: 'amount', l: 'Amount (ZMW)', t: 'money', req: true }, { n: 'decision', l: 'Decision', t: 'select', req: true, o: ['Approved', 'Rejected', 'Returned for changes'] }, date('Decision date'), rem]),
  E('budget-monitoring', 'Budget Monitoring', 'budgets', 'BMN', [{ n: 'budget', l: 'Budget / reference', t: 'text', req: true }, { n: 'period', l: 'Period', t: 'text', req: true }, { n: 'planned', l: 'Planned (ZMW)', t: 'money' }, { n: 'actual', l: 'Actual spent (ZMW)', t: 'money' }, rem]),
  { kind: 'table', key: 'budget-reports', title: 'Budget Reports', table: 'budgets', order: 'created_at', group: 'category', need: ['budget.manage', 'finance.view', 'finance.approve'] },
  E('business-assessment', 'Business Assessment', 'business', 'BAS', [ben, date('Assessed on'), { n: 'business', l: 'Business type', t: 'text' }, { n: 'capital', l: 'Capital (ZMW)', t: 'money' }, { n: 'sales', l: 'Monthly sales (ZMW)', t: 'money' }, { n: 'viability', l: 'Viability', t: 'select', o: ['Strong', 'Fair', 'Weak'] }, rem]),
  E('business-support', 'Business Support', 'business', 'BSP', [ben, date(), { n: 'support', l: 'Support given', t: 'text', req: true }, { n: 'value', l: 'Value (ZMW)', t: 'money' }, rem]),
  E('business-performance', 'Business Performance', 'business', 'BPF', [ben, { n: 'month', l: 'Month', t: 'text', req: true }, { n: 'revenue', l: 'Revenue (ZMW)', t: 'money' }, { n: 'expenses', l: 'Expenses (ZMW)', t: 'money' }, { n: 'savings', l: 'Savings (ZMW)', t: 'money' }, rem]),
  { kind: 'table', key: 'business-reports', title: 'Business Reports', table: 'businesses', ben: true, order: 'created_at' },
  E('visit-planning', 'Field Visit Planning', 'followups', 'FVP', [ben, { n: 'date', l: 'Planned date', t: 'date', req: true }, { n: 'purpose', l: 'Purpose', t: 'text', req: true }, { n: 'officer', l: 'Officer going', t: 'text' }, { n: 'status', l: 'Status', t: 'select', o: ['Planned', 'Done', 'Postponed', 'Cancelled'] }]),
  E('followup-actions', 'Follow-up Actions', 'followups', 'FUA', [ben, { n: 'action', l: 'Action', t: 'area', req: true }, { n: 'responsible', l: 'Responsible person', t: 'text' }, { n: 'date', l: 'Due date', t: 'date' }, { n: 'status', l: 'Status', t: 'select', o: ['Open', 'In progress', 'Done'] }]),
  { kind: 'table', key: 'visit-reports', title: 'Field Visit Reports', table: 'follow_ups', ben: true, order: 'visit_date' },
  E('success-stories', 'Success Stories', 'testimonials', 'SST', [ben, { n: 'title', l: 'Title', t: 'text', req: true }, date(), { n: 'story', l: 'Story', t: 'area', req: true }, { n: 'consent', l: 'Widow agreed to publication', t: 'yn' }]),
  { kind: 'compare', key: 'comparison', title: 'Baseline and Endline Comparison' },
  { kind: 'table', key: 'consent-publication', title: 'Consent and Publication', table: 'consent_records', ben: true, order: 'created_at' },
  E('graduation-planning', 'Graduation Planning', 'graduation', 'GPL', [{ n: 'title', l: 'Ceremony / event', t: 'text', req: true }, { n: 'date', l: 'Date', t: 'date' }, { n: 'venue', l: 'Venue', t: 'text' }, { n: 'expected', l: 'Expected graduates', t: 'number' }, rem]),
  { kind: 'table', key: 'graduation-reports', title: 'Graduation Reports', table: 'graduations', ben: true, order: 'created_at', group: 'status' },
  E('postgrad-assessments', 'Follow-up Assessments', 'postgrad', 'PGA', [ben, date('Assessed on'), { n: 'income', l: 'Monthly income (ZMW)', t: 'money' }, { n: 'business', l: 'Business still running', t: 'yn' }, rem]),
  E('graduate-progress', 'Graduate Progress', 'postgrad', 'PGP', [ben, date(), { n: 'progress', l: 'Progress', t: 'select', req: true, o: ['Improving', 'Stable', 'Declining'] }, rem]),
  E('graduate-support', 'Graduate Support', 'postgrad', 'PGS', [ben, date(), { n: 'support', l: 'Support given', t: 'text', req: true }, { n: 'value', l: 'Value (ZMW)', t: 'money' }, rem]),
  { kind: 'table', key: 'postgrad-reports', title: 'Post-Graduation Reports', table: 'post_graduation_checks', ben: true, order: 'created_at' },
  { kind: 'builder', key: 'report-filters', title: 'Report Filters' },
  { kind: 'table', key: 'staff-reports', title: 'Staff Reports', table: 'profiles', order: 'created_at', group: 'role', need: ['users.manage'] },
  { kind: 'table', key: 'change-tracking', title: 'Implementation Tracking', table: 'change_requests', eq: ['status', 'approved'], order: 'decided_at' },
  { kind: 'table', key: 'change-history', title: 'Change History', table: 'change_requests', order: 'requested_at', group: 'status' },
  E('org-profile', 'Organisation Profile', 'settings', 'ORG', [{ n: 'name', l: 'Organisation name', t: 'text', req: true }, { n: 'address', l: 'Address', t: 'text' }, { n: 'phone', l: 'Phone', t: 'text' }, { n: 'email', l: 'Email', t: 'text' }, { n: 'registration', l: 'Registration number', t: 'text' }, { n: 'mission', l: 'Mission', t: 'area' }], { unique: 'name' }),
  E('notification-settings', 'Notification Settings', 'settings', 'NTF', [{ n: 'event', l: 'Event', t: 'text', req: true }, { n: 'who', l: 'Who is told', t: 'text' }, { n: 'channel', l: 'Channel', t: 'select', o: ['In the system', 'Email', 'SMS'] }, { n: 'active', l: 'Active', t: 'yn' }], { unique: 'event' }),
  E('document-settings', 'Document Settings', 'settings', 'DOC', [{ n: 'document', l: 'Document type', t: 'text', req: true }, { n: 'retention', l: 'Keep for (years)', t: 'number' }, { n: 'signature', l: 'Needs a signature', t: 'yn' }, { n: 'notes', l: 'Notes', t: 'area' }], { unique: 'document' }),
  { kind: 'stats', key: 'system-performance', title: 'System Performance', hint: 'How much information the system is holding.', items: [{ l: 'Beneficiaries', table: 'beneficiaries' }, { l: 'Finance transactions', table: 'finance_transactions' }, { l: 'Messages', table: 'messages' }, { l: 'Audit entries', table: 'audit_logs' }, { l: 'Module records', table: 'module_records' }, { l: 'Staff', table: 'profiles' }] },
  { kind: 'stats', key: 'data-quality', title: 'Data Quality Checks', hint: 'Records that need attention.', items: [{ l: 'Beneficiaries', table: 'beneficiaries' }, { l: 'Without phone', table: 'beneficiaries', eq: ['phone', ''] }, { l: 'Withdrawn', table: 'beneficiaries', eq: ['status', 'withdrawn'] }, { l: 'Pending enrolments', table: 'enrolments', eq: ['status', 'requested'] }, { l: 'Pending change requests', table: 'change_requests', eq: ['status', 'pending'] }, { l: 'Transactions awaiting approval', table: 'finance_transactions', eq: ['status', 'recorded'] }] },
  { kind: 'info', key: 'error-monitoring', title: 'Error Monitoring', text: ['Errors the system meets are shown to the person on screen in plain words, and every change is recorded in the Audit Log.', 'Server errors are kept by the hosting service. Open Vercel > your project > Logs to see them. The System Check page tells you which database steps are missing.'] },
  { kind: 'table', key: 'roles', title: 'Role Management', table: 'roles', order: 'role', need: ['users.manage'] },
  { kind: 'table', key: 'access-history', title: 'Access History', table: 'audit_logs', order: 'occurred_at', inn: ['action', ['GRANT', 'REVOKE', 'CREATE_LOGIN', 'PASSWORD_RESET', 'SET_PERMISSIONS']], need: ['audit.view'] },
  { kind: 'info', key: 'database-backup', title: 'Database Backup', text: ['Your data is kept by Supabase. Supabase makes its own daily backups on paid plans; the free plan has none that you can download.', 'What you can do now: open Backup and Export and download every table (CSV) regularly, for example every Friday, and keep the files safe.', 'A one-click full database backup needs a secret server key. For safety this system never stores one.'] },
  { kind: 'info', key: 'automatic-backup', title: 'Automatic Backup', text: ['Automatic backups need a scheduler, which the free plan does not include. Supabase Pro (daily backups) is the safe way to get them.', 'Until then: a person is made responsible to download the exports weekly. Record it in Document Settings.'] },
  { kind: 'info', key: 'data-restoration', title: 'Data Restoration', text: ['Restoring is done in Supabase (Database > Backups) when a backup exists, or by importing the exported CSV files with the Table Editor.', 'It is not offered as a button here because a wrong restore can overwrite good data.'] },
  E('clear-requests', 'Data Clearing Requests', 'settings', 'DCR', [{ n: 'what', l: 'What should be cleared', t: 'text', req: true }, { n: 'reason', l: 'Reason', t: 'area', req: true }, date('Date requested')]),
  E('clear-authorisation', 'Authorisation', 'settings', 'DCA', [{ n: 'request', l: 'Request number', t: 'text', req: true }, { n: 'decision', l: 'Decision', t: 'select', req: true, o: ['Authorised', 'Refused'] }, date('Decision date'), rem]),
  { kind: 'table', key: 'clear-history', title: 'Data Clearing History', table: 'audit_logs', order: 'occurred_at', eq: ['action', 'CLEAR'], need: ['audit.view'] },
  { kind: 'logins', key: 'login-history', title: 'Login History' },
  { kind: 'table', key: 'approval-history', title: 'Approval History', table: 'audit_logs', order: 'occurred_at', group: 'table_name', need: ['audit.view'] },
  { kind: 'table', key: 'security-history', title: 'Security History', table: 'audit_logs', order: 'occurred_at', inn: ['action', ['CREATE_LOGIN', 'PASSWORD_RESET', 'CLEAR', 'GRANT', 'REVOKE']], need: ['audit.view'] },
  { kind: 'table', key: 'audit-reports', title: 'Audit Reports', table: 'audit_logs', order: 'occurred_at', group: 'action', need: ['audit.view'] },
];
export const tabByKey = (k: string) => TABS.find(t => t.key === k);
