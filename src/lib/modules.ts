// status 'live' = implemented and connected to the database. 'needs' = the person needs ANY of these rights to see the menu item.
export type Mod = { slug: string; label: string; status: 'live' | 'planned'; phase: number; needs?: string[] };
const VIEW = ['beneficiary.view_all'];
export const MODULES: Mod[] = [
  { slug: 'dashboard', label: 'Dashboard', status: 'live', phase: 1 },
  { slug: 'mobilisation', label: 'Widows Mobilisation', status: 'live', phase: 2, needs: ['beneficiary.register', ...VIEW] },
  { slug: 'beneficiaries/new', label: 'Beneficiary Registration', status: 'live', phase: 2, needs: ['beneficiary.register'] },
  { slug: 'beneficiaries', label: 'Beneficiary Profiles', status: 'live', phase: 2, needs: [...VIEW, 'beneficiary.view_assigned'] },
  { slug: 'baseline', label: 'Baseline Questionnaires', status: 'live', phase: 2, needs: ['me.manage', ...VIEW] },
  { slug: 'enrolment', label: 'Programme Enrolment', status: 'live', phase: 2, needs: ['enrolment.request', 'enrolment.approve', ...VIEW] },
  { slug: 'training', label: 'Training Management', status: 'live', phase: 3, needs: ['training.manage', ...VIEW] },
  { slug: 'attendance', label: 'Training Attendance', status: 'live', phase: 3, needs: ['training.manage', ...VIEW] },
  { slug: 'training-assessments', label: 'Training Assessments', status: 'live', phase: 3, needs: ['training.manage', ...VIEW] },
  { slug: 'performance', label: 'Performance and Graduation Readiness', status: 'live', phase: 5, needs: VIEW },
  { slug: 'welfare', label: 'Welfare Support', status: 'live', phase: 3, needs: ['finance.record', 'finance.approve', ...VIEW] },
  { slug: 'food', label: 'Food Package Distribution', status: 'live', phase: 3, needs: ['food.record', ...VIEW] },
  { slug: 'finance', label: 'Accounts and Financial Records', status: 'live', phase: 3, needs: ['finance.view', 'finance.record', 'finance.approve'] },
  { slug: 'budgets', label: 'Budgets', status: 'live', phase: 3, needs: ['budget.manage', 'finance.view'] },
  { slug: 'business', label: 'Business Development', status: 'live', phase: 4, needs: ['business.manage', ...VIEW] },
  { slug: 'business-plans', label: 'Business Planning', status: 'live', phase: 4, needs: ['business.manage', 'business.approve', ...VIEW] },
  { slug: 'follow-ups', label: 'Field Follow-ups', status: 'live', phase: 4, needs: ['business.manage', 'me.manage', ...VIEW] },
  { slug: 'me', label: 'Monitoring and Evaluation', status: 'live', phase: 5, needs: ['me.manage', ...VIEW] },
  { slug: 'progress', label: 'Individual Progress Dashboard', status: 'live', phase: 5, needs: VIEW },
  { slug: 'testimonials', label: 'Testimonials and Success Stories', status: 'live', phase: 5, needs: ['me.manage', 'report.approve', ...VIEW] },
  { slug: 'endline', label: 'Endline Assessment', status: 'live', phase: 6, needs: ['me.manage', ...VIEW] },
  { slug: 'graduation', label: 'Graduation Management', status: 'live', phase: 6, needs: ['graduation.approve', 'me.manage', ...VIEW] },
  { slug: 'certificates', label: 'Certificates', status: 'live', phase: 6, needs: VIEW },
  { slug: 'post-graduation', label: 'Post-Graduation Monitoring', status: 'live', phase: 6, needs: ['me.manage', ...VIEW] },
  { slug: 'reports', label: 'Reports and Analytics', status: 'live', phase: 5, needs: ['report.approve', ...VIEW] },
  { slug: 'users', label: 'Staff and User Management', status: 'live', phase: 1, needs: ['users.manage'] },
  { slug: 'staff-emails', label: 'Staff Email Directory', status: 'live', phase: 1, needs: ['users.manage'] },
  { slug: 'settings', label: 'System Settings', status: 'live', phase: 1, needs: ['settings.manage', ...VIEW] },
  { slug: 'audit', label: 'Audit Logs', status: 'live', phase: 1, needs: ['audit.view'] },
  { slug: 'backup', label: 'Backup and Data Export', status: 'live', phase: 7, needs: ['settings.manage'] },
];
export const ROLE_FALLBACK = [
  { role: 'project_director', label: 'Project Director' }, { role: 'project_coordinator', label: 'Project Coordinator' },
  { role: 'secretary', label: 'Secretary' }, { role: 'accounts_officer', label: 'Accounts Officer' }, { role: 'me_officer', label: 'M&E Officer' },
  { role: 'founder', label: 'Founder' }, { role: 'co_founder', label: 'Co-Founder' }, { role: 'system_admin', label: 'Administrator' }, { role: 'media', label: 'Media' }, { role: 'community_mobilizer', label: 'Community Mobilizer' }];
