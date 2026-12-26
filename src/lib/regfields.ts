// Registration fields added in step 19. They are stored in the widow's profile details, so no existing column changes.
export type RegField = { n: string; l: string; opts?: string[]; area?: boolean };
export const NEW_FIELDS: RegField[] = [
  { n: 'gender', l: 'Gender', opts: ['Female', 'Male'] },
  { n: 'marital_status', l: 'Marital status', opts: ['Widowed', 'Married', 'Divorced', 'Separated', 'Single'] },
  { n: 'household_economic_status', l: 'Household economic status', opts: ['Very poor', 'Poor', 'Moderate', 'Better off'] },
  { n: 'existing_skills', l: 'Existing skills' },
  { n: 'work_experience', l: 'Work experience' },
  { n: 'skills_assessment', l: 'Skills assessment', opts: ['None', 'Basic', 'Intermediate', 'Advanced'] },
];
export const NEW_KEYS = NEW_FIELDS.map(f => f.n);
export const DOC_KINDS: [string, string][] = [['photo', 'Beneficiary photograph'], ['nrc', 'NRC attachment'], ['registration_form', 'Registration form'], ['consent_form', 'Consent form'], ['other', 'Other supporting document']];
export const REVIEW_STATUS = ['pending', 'verified', 'approved', 'rejected'];
