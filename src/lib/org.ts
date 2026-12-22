export const ORG_NAME = 'CORNERSTONE WIDOWS MINISTRY (CWM)';
export const ORG_MOTTO = 'Empowered Widows, Transformed Lives.';
export const ORG_EMAIL = 'cornerstonewm26@gmail.com';
// Official policy: firstname + cwm26 @gmail.com, for example mary -> marycwm26@gmail.com
export const suggestEmail = (fullName: string) => {
  const first = fullName.trim().split(/\s+/)[0]?.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '') ?? '';
  return first ? `${first}cwm26@gmail.com` : '';
};
export const followsPolicy = (email: string) => /^[a-z]+cwm26@gmail\.com$/.test(email.trim().toLowerCase());
export const signature = (name: string, position: string, email: string) =>
  `${ORG_NAME}\n${ORG_MOTTO}\n\nStaff Name: ${name}\nOfficial Position: ${position}\nIndividual CWM Email: ${email}\nOfficial Organisation Email: ${ORG_EMAIL}`;
export const OFFICIAL_FALLBACK = [
  { role: 'founder', label: 'Founder' }, { role: 'co_founder', label: 'Co-Founder' }, { role: 'project_director', label: 'Director' },
  { role: 'project_coordinator', label: 'Coordinator' }, { role: 'secretary', label: 'Secretary' }, { role: 'accounts_officer', label: 'Accounts Officer' }, { role: 'me_officer', label: 'Monitoring and Evaluation (M&E)' }];
