import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const db = new PGlite();
await db.exec(`
create schema auth;
create table auth.users(id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}', created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true),'')::uuid $$;
create role anon nologin; create role authenticated nologin;
grant usage on schema public, auth to anon, authenticated;`);
await db.exec(read('migrations/0002_cwems_schema.sql'));
for (const f of ['3a-roles-step1.sql','3b-4-5-combined.sql','6-programme-modules.sql','7-remaining-modules.sql','8-people-finance.sql','8-people-finance.sql','9-director-approvals.sql','9-director-approvals.sql','10-registration-form.sql','10-registration-form.sql','11a-new-positions-step1.sql','11b-new-positions-step2.sql','11b-new-positions-step2.sql','12-registered-emails-only.sql','12-registered-emails-only.sql']) await db.exec(read(f));
let pass = 0, fail = 0;
const ok = (n, c) => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n); };
const as = async u => { await db.exec(`reset role; select set_config('request.jwt.sub','${u ?? ''}',false); set role authenticated;`); };
const su = () => db.exec('reset role;');
const throws = async (fn, re) => { try { await fn(); return false; } catch (e) { return re ? re.test(e.message) : true; } };
const user = async (email, role) => { await db.exec(`alter table auth.users disable trigger user`); await db.query(`insert into auth.users(email) values ('${email}')`); await db.exec(`alter table auth.users enable trigger user`); return (await db.query(`select cwems.add_staff('${email}','${email}','${role}') id`)).rows[0].id; };
const q = async (s, p) => (await db.query(s, p)).rows;
const U = { dir: await user('d@x','project_director'), coord: await user('c@x','project_coordinator'), acc: await user('a@x','accounts_officer'), fo: await user('f@x','founder'), me: await user('m@x','me_officer') };
const has = async (u, p) => { await as(u); return (await q(`select cwems.has_permission('${p}') h`))[0].h; };
// defaults
ok('accounts officer can view finance by default', await has(U.acc, 'finance.view'));
ok('founder can view finance', await has(U.fo, 'finance.view'));
ok('coordinator cannot view finance by default', !(await has(U.coord, 'finance.view')));
// overrides
await as(U.dir); await q(`select cwems.set_user_permissions('${U.coord}', (select array_agg(permission) from cwems.role_permissions where role='project_coordinator') || array['finance.view'])`);
ok('director grants extra right to coordinator', await has(U.coord, 'finance.view'));
ok('my_permissions includes granted right', (await q(`select 'finance.view' = any(cwems.my_permissions()) h`))[0].h);
await as(U.dir); await q(`select cwems.set_user_permissions('${U.coord}', (select array_agg(permission) from cwems.role_permissions where role='project_coordinator'))`);
ok('removing the extra right restores default', !(await has(U.coord, 'finance.view')));
await as(U.dir); await q(`select cwems.set_user_permissions('${U.acc}', array['finance.record'])`);
ok('director can take rights away', !(await has(U.acc, 'finance.view')) && await has(U.acc, 'finance.record'));
await as(U.dir); await q(`select cwems.set_user_permissions('${U.acc}', (select array_agg(permission) from cwems.role_permissions where role='accounts_officer'))`);
ok('override rows cleaned when equal to default', (await q(`select count(*)::int c from cwems.user_permissions where user_id='${U.acc}'`))[0].c === 0);
ok('director cannot change own access', await throws(() => q(`select cwems.set_user_permissions('${U.dir}', array['users.manage'])`), /own access/));
await as(U.coord); ok('coordinator cannot set access', await throws(() => q(`select cwems.set_user_permissions('${U.me}', array['finance.view'])`), /Not permitted/));
// invites
await as(U.dir); ok('invite for new email is stored', (await q(`select cwems.invite_staff('new@x','New Person','secretary') s`))[0].s === 'invited');
await su(); await q(`insert into auth.users(email) values ('new@x')`); const nid = (await q(`select id from auth.users where email='new@x'`))[0].id;
await as(nid); ok('invited person claims profile on first sign-in', (await q(`select cwems.claim_invite() c`))[0].c === true);
await su(); ok('claimed profile has invited role', (await q(`select role from cwems.profiles where id='${nid}'`))[0].role === 'secretary');
await as(U.dir); ok('invite for existing account grants role directly', (await q(`select cwems.invite_staff('m@x','M','me_officer') s`))[0].s === 'active');
await as(U.coord); ok('coordinator cannot invite', await throws(() => q(`select cwems.invite_staff('z@x','Z','secretary')`), /Not permitted/));
// finance
await su(); const cohort = (await q(`insert into cwems.programme_cohorts(name,start_date) values ('C1','2026-01-01') returning id`))[0].id;
await as(U.acc);
const t1 = (await q(`insert into cwems.finance_transactions(kind,category,description,amount_zmw,cohort_id) values ('income','Donation','Church offering',5000,'${cohort}') returning id`))[0].id;
ok('accounts officer records income', !!t1);
await q(`insert into cwems.finance_transactions(kind,category,description,amount_zmw) values ('expense','Transport','Field transport',300)`);
ok('accounts officer records expense', true);
ok('future date refused', await throws(() => q(`insert into cwems.finance_transactions(txn_date,kind,category,description,amount_zmw) values ('2099-01-01','expense','x','y',1)`)));
ok('zero amount refused', await throws(() => q(`insert into cwems.finance_transactions(kind,category,description,amount_zmw) values ('expense','x','y',0)`)));
await q(`update cwems.finance_transactions set status='approved' where id='${t1}'`).catch(() => {});
ok('recorder cannot approve own entry', (await q(`select status from cwems.finance_transactions where id='${t1}'`))[0].status === 'recorded');
await as(U.dir); await q(`update cwems.finance_transactions set status='approved' where id='${t1}'`);
ok('director approves', (await q(`select status from cwems.finance_transactions where id='${t1}'`))[0].status === 'approved');
ok('amount cannot be edited', await throws(() => q(`update cwems.finance_transactions set amount_zmw=9 where id='${t1}'`), /cannot be changed/));
ok('reverse needs reason', await throws(() => q(`update cwems.finance_transactions set status='reversed' where id='${t1}'`), /reason/));
await q(`update cwems.finance_transactions set status='reversed', reversal_reason='Wrong amount' where id='${t1}'`); ok('reversed with reason', true);
await su(); ok('entry cannot be deleted', await throws(() => q(`delete from cwems.finance_transactions where id='${t1}'`)));
await as(U.fo); ok('founder can read ledger', (await q(`select count(*)::int c from cwems.finance_transactions`))[0].c === 2);
ok('founder cannot record', await throws(() => q(`insert into cwems.finance_transactions(kind,category,description,amount_zmw) values ('expense','x','y',1)`)));
await as(U.coord); ok('coordinator cannot read ledger', (await q(`select count(*)::int c from cwems.finance_transactions`))[0].c === 0);
// budgets
await as(U.acc); await q(`insert into cwems.budgets(cohort_id,category,amount_zmw) values ('${cohort}','Food packages',20000)`); ok('accounts officer sets budget', true);
ok('duplicate budget line refused', await throws(() => q(`insert into cwems.budgets(cohort_id,category,amount_zmw) values ('${cohort}','food packages',1)`)));
await q(`update cwems.budgets set amount_zmw=25000 where category='Food packages'`); ok('budget can be revised', (await q(`select amount_zmw::int a from cwems.budgets`))[0].a === 25000);
await as(U.fo); ok('founder reads budgets', (await q(`select count(*)::int c from cwems.budgets`))[0].c === 1);
await as(U.me); ok('M&E cannot read budgets', (await q(`select count(*)::int c from cwems.budgets`))[0].c === 0);
// accounts officer limited to money work
await su(); await as(U.acc); ok('accounts officer has no general widow-view right', !(await has(U.acc, 'beneficiary.view_all')));
ok('accounts officer can still record payments', await has(U.acc, 'finance.record'));
ok('accounts officer can read payment roster', await throws(() => q(`select * from cwems.payment_roster()`)) === false);
await as(U.me); ok('M&E cannot read payment roster', await throws(() => q(`select * from cwems.payment_roster()`), /Not allowed/));
// Director approves own requests; others cannot
await as(U.dir); const wd = (await q(`select cwems.register_beneficiary('{"full_name":"Dir Widow","nrc":"333333/33/3","approx_age":40,"province":"CB","district":"Chingola","community":"X"}'::jsonb) r`))[0].r;
const wid = wd.id ?? wd.beneficiary_id;
await as(U.dir); const en = (await q(`select cwems.request_enrolment('${wid}','${cohort}') id`))[0].id;
await q(`select cwems.decide_enrolment('${en}',true)`);
ok('Director can approve own enrolment request', (await q(`select status from cwems.enrolments where id='${en}'`))[0].status === 'approved');
await su(); const adm = await user('ad@x','system_admin'); await as(adm); ok('Administrator cannot reduce the Director rights', await throws(() => q(`select cwems.set_user_permissions('${U.dir}', array['finance.view'])`), /full rights/));
await as(U.coord); ok('coordinator cannot approve enrolments', await throws(() => q(`select cwems.decide_enrolment('${en}',true)`)));
// full registration form
await as(U.dir);
const rf = (await q(`select cwems.register_full('{"full_name":"Form Widow","nrc":"444444/44/4","approx_age":45,"province":"CB","district":"Chingola","community":"Y"}'::jsonb, '{"next_of_kin":"Son","crops":"Maize"}'::jsonb, array['Farming','Tailoring']) r`))[0].r;
ok('register_full returns an id and number', !!rf.id && /CWM-/.test(rf.beneficiary_no));
ok('each programme stored separately', (await q(`select count(*)::int n from cwems.beneficiary_programmes where beneficiary_id='${rf.id}'`))[0].n === 2);
ok('extra details stored', (await q(`select data->>'next_of_kin' k from cwems.beneficiary_profiles where beneficiary_id='${rf.id}'`))[0].k === 'Son');
ok('duplicate NRC refused through register_full', await throws(() => q(`select cwems.register_full('{"full_name":"Dup","nrc":"444444444","approx_age":45,"province":"CB","district":"C","community":"Y"}'::jsonb,'{}'::jsonb,array[]::text[])`), /DUPLICATE_NRC/));
ok('duplicate leaves no half-saved widow', (await q(`select count(*)::int n from cwems.beneficiaries where full_name='Dup'`))[0].n === 0);
ok('unknown programme refused', await throws(() => q(`select cwems.register_full('{"full_name":"Bad Prog","nrc":"555555/55/5","approx_age":45,"province":"CB","district":"C","community":"Y"}'::jsonb,'{}'::jsonb,array['Pottery'])`)));
await as(U.me); ok('M&E cannot register', await throws(() => q(`select cwems.register_full('{"full_name":"No","nrc":"666666/66/6","approx_age":45,"province":"CB","district":"C","community":"Y"}'::jsonb,'{}'::jsonb,array[]::text[])`), /Not permitted/));
// official positions
ok('exactly nine official positions', (await q(`select count(*)::int n from cwems.roles where official`))[0].n === 9);
ok('Accounts Officer and Secretary are official, Administrator is not', (await q(`select count(*)::int n from cwems.roles where official and role in ('accounts_officer','secretary')`))[0].n === 2 && (await q(`select official from cwems.roles where role='system_admin'`))[0].official === false);
ok('position labels follow CWM wording', (await q(`select label from cwems.roles where role='project_director'`))[0].label === 'Director' && (await q(`select label from cwems.roles where role='community_mobilizer'`))[0].label === 'Community Mobilizer');
await as(U.dir); const mob = await q(`select cwems.invite_staff('johncwm26@gmail.com','John Banda','community_mobilizer') r`); ok('Director can register a Community Mobilizer by CWM email', mob[0].r === 'invited');
await su(); const mu = await user('mediacwm@x','media'); await as(mu); ok('Media gets view-assigned only', (await has(mu,'beneficiary.view_assigned')) && !(await has(mu,'beneficiary.view_all')) && !(await has(mu,'finance.view')));
await as(U.dir); ok('Director can still give Media extra rights per person', (await q(`select cwems.set_user_permissions('${mu}', array['beneficiary.view_assigned','me.manage','finance.record']) r`)).length === 1);
// only registered emails can sign up
await su();
ok('unregistered email cannot create an account', await throws(() => q(`insert into auth.users(email) values ('stranger@gmail.com')`), /not registered/));
await q(`select 1`); await as(U.dir); await q(`select cwems.invite_staff('Sarahcwm26@gmail.com','Sarah Phiri','secretary')`); await su();
ok('registered (invited) email can create an account, any letter case', await throws(() => q(`insert into auth.users(email) values ('sarahcwm26@gmail.com')`)) === false);
ok('existing staff email can still be recreated by auth (reset flows)', (await q(`select count(*)::int n from auth.users where email='sarahcwm26@gmail.com'`))[0].n === 1);
await su(); ok('audit rows written', (await q(`select count(*)::int c from cwems.audit_logs where table_name in ('finance_transactions','budgets','user_permissions')`))[0].c >= 5);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
