import { MODULES } from './modules';
import { TABS } from './tabs';
import { tabNeeds } from './tabdata';
// The approved 22-module structure. A tab with href null is not built yet and is shown greyed, never as a fake button.
export type Tab = { l: string; href: string | null };
export type Menu = { n: number; label: string; tabs: Tab[] };
const t = (l: string, href: string | null = null): Tab => ({ l, href });
export const MENU: Menu[] = [
  { n: 1, label: 'Dashboard', tabs: [t('Overview', '/dashboard'), t('Programme Statistics', '/t/programme-statistics'), t('Financial Overview', '/t/financial-overview'), t('Welfare Overview', '/t/welfare-overview'), t('Monitoring Overview', '/me'), t('Notifications', '/notifications')] },
  { n: 2, label: 'Beneficiary Registration / Programme Enrolled', tabs: [t('Register a beneficiary', '/beneficiaries/new'), t('Beneficiary records', '/beneficiaries'), t('Programme enrolment', '/enrolment'), t('Data entry dashboard', '/data-entry')] },
  { n: 3, label: 'Baseline Questionnaires', tabs: [t('Questionnaire Management', '/t/questionnaires'), t('Questionnaire Questions', '/t/questions'), t('Baseline Data Collection', '/baseline'), t('Baseline Results', '/t/baseline-results'), t('Baseline Reports', '/t/baseline-reports')] },
  { n: 4, label: 'Training Assessments / Training Attendance', tabs: [t('Training Records', '/training'), t('Training Attendance', '/attendance'), t('Training Assessments', '/training-assessments'), t('Training Progress', '/progress'), t('Training Reports', '/t/training-reports')] },
  { n: 5, label: 'Performance and Graduation Readiness', tabs: [t('Performance Records', '/performance'), t('Graduation Requirements', '/t/graduation-requirements'), t('Readiness Assessment', '/t/readiness-assessment'), t('Graduation Eligibility', '/t/graduation-eligibility'), t('Readiness Reports', '/t/readiness-reports')] },
  { n: 6, label: 'Welfare Support / Food Package Distribution', tabs: [t('Welfare Registration', '/t/welfare-registration'), t('Needs Assessment', '/t/needs-assessment'), t('Welfare Approval', '/welfare'), t('Food Package Distribution', '/food'), t('Other Welfare Support', '/t/other-welfare'), t('Welfare Reports', '/t/welfare-reports')] },
  { n: 7, label: 'Accounts and Financial Records', tabs: [t('Accounts Dashboard', '/accounts'), t('Funding Received', '/accounts/funding'), t('Donors', '/accounts/donors'), t('Income and Expenditure Records', '/finance'), t('Payments', '/welfare'), t('Donor Records', '/t/donors'), t('Financial Statements', '/t/financial-statements')] },
  { n: 8, label: 'Budgets', tabs: [t('Budget Preparation', '/budgets'), t('Budget Approval', '/t/budget-approval'), t('Budget Monitoring', '/t/budget-monitoring'), t('Budget Reports', '/t/budget-reports')] },
  { n: 9, label: 'Business Development / Business Planning', tabs: [t('Business Registration', '/business'), t('Business Assessment', '/t/business-assessment'), t('Business Plan', '/business-plans'), t('Business Support', '/t/business-support'), t('Business Performance', '/t/business-performance'), t('Business Reports', '/t/business-reports')] },
  { n: 10, label: 'Field Follow-ups', tabs: [t('Field Visit Planning', '/t/visit-planning'), t('Field Visit Records', '/follow-ups'), t('Follow-up Actions', '/t/followup-actions'), t('Field Visit Reports', '/t/visit-reports')] },
  { n: 11, label: 'Testimonials and Success Stories / Endline Assessment', tabs: [t('Testimonials', '/testimonials'), t('Success Stories', '/t/success-stories'), t('Endline Assessment', '/endline'), t('Baseline and Endline Comparison', '/t/comparison'), t('Consent and Publication', '/t/consent-publication')] },
  { n: 12, label: 'Graduation Management / Certificates', tabs: [t('Graduation List', '/graduation'), t('Certificates', '/certificates'), t('Graduation Planning', '/t/graduation-planning'), t('Graduation Reports', '/t/graduation-reports')] },
  { n: 13, label: 'Post-Graduation Monitoring', tabs: [t('Graduate Records', '/post-graduation'), t('Follow-up Assessments', '/t/postgrad-assessments'), t('Graduate Progress', '/t/graduate-progress'), t('Graduate Support', '/t/graduate-support'), t('Post-Graduation Reports', '/t/postgrad-reports')] },
  { n: 14, label: 'Reports and Data Analysis', tabs: [t('Reports', '/reports'), t('Data Export', '/backup'), t('Report Filters', '/t/report-filters')] },
  { n: 15, label: 'Staff and User Management', tabs: [t('Staff Registration', '/users'), t('Staff Records', '/staff-emails'), t('User Accounts', '/users'), t('User Permissions', '/users'), t('Staff Reports', '/t/staff-reports')] },
  { n: 16, label: 'Change Requests', tabs: [t('Submit and Approve', '/changes'), t('Implementation Tracking', '/t/change-tracking'), t('Change History', '/t/change-history')] },
  { n: 17, label: 'System Settings', tabs: [t('General and Programme Settings', '/settings'), t('Organisation Profile', '/t/org-profile'), t('Notification Settings', '/t/notification-settings'), t('Document Settings', '/t/document-settings')] },
  { n: 18, label: 'System Checks', tabs: [t('Database Checks', '/system-check'), t('System Performance', '/t/system-performance'), t('Data Quality Checks', '/t/data-quality'), t('Error Monitoring', '/t/error-monitoring')] },
  { n: 19, label: 'User Roles', tabs: [t('Role Management', '/t/roles'), t('Assign Roles', '/users'), t('Permissions', '/users'), t('Access History', '/t/access-history')] },
  { n: 20, label: 'Backup and Export', tabs: [t('Export', '/backup'), t('Database Backup', '/t/database-backup'), t('Automatic Backup', '/t/automatic-backup'), t('Data Restoration', '/t/data-restoration')] },
  { n: 21, label: 'Clear Data', tabs: [t('Data Selection', '/clear-data'), t('Data Clearing Requests', '/t/clear-requests'), t('Authorisation', '/t/clear-authorisation'), t('Data Clearing History', '/t/clear-history')] },
  { n: 22, label: 'Audit Log', tabs: [t('User Activity', '/audit'), t('Record Changes', '/audit'), t('Login History', '/t/login-history'), t('Approval History', '/t/approval-history'), t('Security History', '/t/security-history'), t('Audit Reports', '/t/audit-reports')] },
];
const pageOf = (href: string): { director?: boolean; needs?: string[] } | undefined => {
  if (href.startsWith('/t/')) { const tb = TABS.find(x => x.key === href.slice(3)); return { needs: tb ? tabNeeds(tb) : ['settings.manage'] }; }
  return MODULES.find(m => m.slug === href.slice(1)) ?? MODULES.find(m => m.slug === href.split('/')[1]);
};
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
