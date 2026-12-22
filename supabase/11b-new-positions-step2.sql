-- STEP 11b: official CWM positions (run after 11a). Nine official positions are marked official.
alter table cwems.roles add column if not exists official boolean not null default false;
insert into cwems.roles(role,label,description) values
 ('founder','Founder','Overall institutional leadership; oversight (view only)'),
 ('co_founder','Co-Founder','Governance and strategic guidance (view only)'),
 ('project_director','Director','Oversees the project and approves; full rights'),
 ('project_coordinator','Coordinator','Daily implementation: registers widows, requests enrolment, runs training'),
 ('secretary','Secretary','Administration, documentation and records'),
 ('accounts_officer','Accounts Officer','Money records: payments, expenses and budgets; cannot approve what they record'),
 ('media','Media','Photos, stories and testimonials; sees only widows assigned to them'),
 ('me_officer','Monitoring and Evaluation (M&E)','Data, indicators, assessments and reporting'),
 ('community_mobilizer','Community Mobilizer','Reaches widows in the community and registers them')
on conflict (role) do update set label = excluded.label, description = excluded.description;
update cwems.roles set official = role in ('founder','co_founder','project_director','project_coordinator','secretary','accounts_officer','media','me_officer','community_mobilizer');
-- Starting rights (the Director can tick more or fewer for each person).
insert into cwems.role_permissions(role,permission) values
 ('media','beneficiary.view_assigned'),('media','me.manage'),
 ('community_mobilizer','beneficiary.register'),('community_mobilizer','beneficiary.view_assigned'),('community_mobilizer','enrolment.request')
on conflict do nothing;
insert into cwems.role_permissions(role, permission) select 'project_director', code from cwems.permissions on conflict do nothing;
notify pgrst, 'reload schema';
