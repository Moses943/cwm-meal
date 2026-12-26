import { MODULES } from './modules';
// The approved 22-module structure. A tab with href null is not built yet and is shown greyed, never as a fake button.
export type Tab = { l: string; href: string | null };
export type Menu = { n: number; label: string; tabs: Tab[] };
const t = (l: string, href: string | null = null): Tab => ({ l, href });
export const MENU: Menu[] = [
  { n: 1, label: 'Dashboard', tabs: [t('Overview', '/dashboard'), t('Programme Statistics'), t('Financial Overview'), t('Welfare Overview'), t('Monitoring Overview', '/me'), t('Notifications', '/notifications')] },
  { n: 2, label: 'Beneficiary Registration / Programme Enrolled', tabs: [t('Register a beneficiary', '/beneficiaries/new'), t('Beneficiary records', '/beneficiaries'), t('Programme enrolment', '/enrolment'), t('Data entry dashboard', '/data-entry')] },
  { n: 3, label: 'Baseline Questionnaires', tabs: [t('Questionnaire Management'), t('Questionnaire Questions'), t('Baseline Data Collection', '/baseline'), t('Baseline Results'), t('Baseline Reports')] },
  { n: 4, label: 'Training Assessments / Training Attendance', tabs: [t('Training Records', '/training'), t('Training Attendance', '/attendance'), t('Training Assessments', '/training-assessments'), t('Training Progress', '/progress'), t('Training Reports')] },
  { n: 5, label: 'Performance and Graduation Readiness', tabs: [t('Performance Records', '/performance'), t('Graduation Requirements'), t('Readiness Assessment'), t('Graduation Eligibility'), t('Readiness Reports')] },
  { n: 6, label: 'Welfare Support / Food Package Distribution', tabs: [t('Welfare Registration'), t('Needs Assessment'), t('Welfare Approval', '/welfare'), t('Food Package Distribution', '/food'), t('Other Welfare Support'), t('Welfare Reports')] },
  { n: 7, label: 'Accounts and Financial Records', tabs: [t('Income and Expenditure Records', '/finance'), t('Payments', '/welfare'), t('Donor Records'), t('Financial Statements')] },
  { n: 8, label: 'Budgets', tabs: [t('Budget Preparation', '/budgets'), t('Budget Approval'), t('Budget Monitoring'), t('Budget Reports')] },
  { n: 9, label: 'Business Development / Business Planning', tabs: [t('Business Registration', '/business'), t('Business Assessment'), t('Business Plan', '/business-plans'), t('Business Support'), t('Business Performance'), t('Business Reports')] },
  { n: 10, label: 'Field Follow-ups', tabs: [t('Field Visit Planning'), t('Field Visit Records', '/follow-ups'), t('Follow-up Actions'), t('Field Visit Reports')] },
  { n: 11, label: 'Testimonials and Success Stories / Endline Assessment', tabs: [t('Testimonials', '/testimonials'), t('Success Stories'), t('Endline Assessment', '/endline'), t('Baseline and Endline Comparison'), t('Consent and Publication')] },
  { n: 12, label: 'Graduation Management / Certificates', tabs: [t('Graduation List', '/graduation'), t('Certificates', '/certificates'), t('Graduation Planning'), t('Graduation Reports')] },
  { n: 13, label: 'Post-Graduation Monitoring', tabs: [t('Graduate Records', '/post-graduation'), t('Follow-up Assessments'), t('Graduate Progress'), t('Graduate Support'), t('Post-Graduation Reports')] },
  { n: 14, label: 'Reports and Data Analysis', tabs: [t('Reports', '/reports'), t('Data Export', '/backup'), t('Report Filters')] },
  { n: 15, label: 'Staff and User Management', tabs: [t('Staff Registration', '/users'), t('Staff Records', '/staff-emails'), t('User Accounts', '/users'), t('User Permissions', '/users'), t('Staff Reports')] },
  { n: 16, label: 'Change Requests', tabs: [t('Submit and Approve', '/changes'), t('Implementation Tracking'), t('Change History')] },
  { n: 17, label: 'System Settings', tabs: [t('General and Programme Settings', '/settings'), t('Organisation Profile'), t('Notification Settings'), t('Document Settings')] },
  { n: 18, label: 'System Checks', tabs: [t('Database Checks', '/system-check'), t('System Performance'), t('Data Quality Checks'), t('Error Monitoring')] },
  { n: 19, label: 'User Roles', tabs: [t('Role Management'), t('Assign Roles', '/users'), t('Permissions', '/users'), t('Access History')] },
  { n: 20, label: 'Backup and Export', tabs: [t('Export', '/backup'), t('Database Backup'), t('Automatic Backup'), t('Data Restoration')] },
  { n: 21, label: 'Clear Data', tabs: [t('Data Selection', '/clear-data'), t('Data Clearing Requests'), t('Authorisation'), t('Data Clearing History')] },
  { n: 22, label: 'Audit Log', tabs: [t('User Activity', '/audit'), t('Record Changes', '/audit'), t('Login History'), t('Approval History'), t('Security History'), t('Audit Reports')] },
];
const pageOf = (href: string) => MODULES.find(m => m.slug === href.slice(1)) ?? MODULES.find(m => m.slug === href.split('/')[1]);
export const firstHref = (m: Menu) => m.tabs.find(x => x.href)?.href ?? '/dashboard';
// A module is shown when the person may open at least one of its built tabs.
export function visibleMenu(perms: string[], role: string): Menu[] {
  return MENU.filter(m => m.tabs.some(x => { if (!x.href) return false; const p = pageOf(x.href); if (!p) return true; return (!p.director || role === 'project_director') && (!p.needs || p.needs.some(n => perms.includes(n))); }));
}
export function tabAllowed(href: string, perms: string[], role: string) { const p = pageOf(href); return !p || ((!p.director || role === 'project_director') && (!p.needs || p.needs.some(n => perms.includes(n)))); }
export function moduleFor(pathname: string, pref?: number): { m: Menu; tab: Tab } | null {
  let best: { m: Menu; tab: Tab; len: number } | null = null;
  const order = pref ? [...MENU.filter(x => x.n === pref), ...MENU.filter(x => x.n !== pref)] : MENU;
  for (const m of order) for (const tb of m.tabs) if (tb.href && (pathname === tb.href || pathname.startsWith(tb.href + '/')) && (!best || tb.href.length > best.len)) best = { m, tab: tb, len: tb.href.length };
  return best;
}
