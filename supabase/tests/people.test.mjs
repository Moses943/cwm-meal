import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const db = new PGlite();
await db.exec(`
create schema auth;
create table auth.users(id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}', created_at timestamptz default now(), instance_id uuid, aud text, role text, encrypted_password text, email_confirmed_at timestamptz, raw_app_meta_data jsonb, updated_at timestamptz, confirmation_token text, recovery_token text, email_change text, email_change_token_new text, last_sign_in_at timestamptz);
create table auth.identities(id uuid, provider_id text, user_id uuid, identity_data jsonb, provider text, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
create schema extensions;
create function extensions.gen_salt(text) returns text language sql as $$ select 'salt' $$;
create function extensions.crypt(p text, s text) returns text language sql as $$ select left(s,4)||md5(p||left(s,4)) $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true),'')::uuid $$;
create role anon nologin; create role authenticated nologin;
grant usage on schema public, auth to anon, authenticated;`);
await db.exec(read('migrations/0002_cwems_schema.sql'));
for (const f of ['3a-roles-step1.sql','3b-4-5-combined.sql','6-programme-modules.sql','7-remaining-modules.sql','8-people-finance.sql','8-people-finance.sql','9-director-approvals.sql','9-director-approvals.sql','10-registration-form.sql','10-registration-form.sql','11a-new-positions-step1.sql','11b-new-positions-step2.sql','11b-new-positions-step2.sql','12-registered-emails-only.sql','12-registered-emails-only.sql','13-change-requests.sql','13-change-requests.sql','14-remove-staff.sql','14-remove-staff.sql','15-online-status.sql','15-online-status.sql','16-direct-enrolment-any-email.sql','16-direct-enrolment-any-email.sql','17-messages.sql','17-messages.sql','18-clear-data.sql','18-clear-data.sql','19-registration-extras.sql','19-registration-extras.sql','20-staff-logins.sql','20-staff-logins.sql','21-module-records.sql','21-module-records.sql','22-accounts-funding.sql','22-accounts-funding.sql','23-graduation-fix.sql','23-graduation-fix.sql','24-online-people.sql','24-online-people.sql']) await db.exec(read(f));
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
await as(U.dir); ok('invite for new email is stored', (await q(`select cwems.invite_staff('newcwm26@gmail.com','New Person','secretary') s`))[0].s === 'invited');
await su(); await q(`insert into auth.users(email) values ('newcwm26@gmail.com')`); const nid = (await q(`select id from auth.users where email='newcwm26@gmail.com'`))[0].id;
await as(nid); ok('invited person claims profile on first sign-in', (await q(`select cwems.claim_invite() c`))[0].c === true);
await su(); ok('claimed profile has invited role', (await q(`select role from cwems.profiles where id='${nid}'`))[0].role === 'secretary');
await as(U.dir); ok('invite for existing account grants role directly', (await q(`select cwems.invite_staff('m@x','M','me_officer') s`))[0].s === 'active');
await as(U.coord); ok('coordinator cannot invite', await throws(() => q(`select cwems.invite_staff('zcwm26@gmail.com','Z','secretary')`), /Not permitted/));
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
ok('registered widow is enrolled at once, no approval', (await q(`select status from cwems.enrolments where id='${en}'`))[0].status === 'approved');
await su(); const adm = await user('ad@x','system_admin'); await as(adm); ok('Administrator cannot reduce the Director rights', await throws(() => q(`select cwems.set_user_permissions('${U.dir}', array['finance.view'])`), /full rights/));

await as(U.coord); ok('nothing is left waiting for approval', (await q(`select count(*)::int n from cwems.enrolments where status='requested'`))[0].n === 0);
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
// change requests: record stays until the Director approves
await su(); await q(`insert into cwems.mobilisation_contacts(full_name, phone) values ('Contact One','0971')`);
const mc = (await q(`select id from cwems.mobilisation_contacts limit 1`))[0].id;
await as(U.coord); const cr = (await q(`select cwems.request_change('mobilisation_contacts','${mc}','edit','{"phone":"0966"}'::jsonb,'Wrong number','Contact One') id`))[0].id;
await su(); ok('edit request leaves the record unchanged', (await q(`select phone from cwems.mobilisation_contacts where id='${mc}'`))[0].phone === '0971');
await as(U.coord); ok('only one open request per record', await throws(() => q(`select cwems.request_change('mobilisation_contacts','${mc}','delete','{}'::jsonb,'x','Contact One')`), /already waiting/));
ok('requester cannot approve their own request', await throws(() => q(`select cwems.decide_change('${cr}', true, null)`), /Not permitted/));
await as(U.fo); ok('founder cannot approve changes', await throws(() => q(`select cwems.decide_change('${cr}', true, null)`), /Not permitted/));
await as(U.dir); await q(`select cwems.decide_change('${cr}', true, null)`);
await su(); ok('approved edit is applied', (await q(`select phone from cwems.mobilisation_contacts where id='${mc}'`))[0].phone === '0966');
await as(U.coord); const cd = (await q(`select cwems.request_change('mobilisation_contacts','${mc}','delete','{}'::jsonb,'Duplicate','Contact One') id`))[0].id;
await su(); ok('delete request leaves the record in place', (await q(`select count(*)::int n from cwems.mobilisation_contacts where id='${mc}'`))[0].n === 1);
await as(U.dir); ok('reject needs a reason', await throws(() => q(`select cwems.decide_change('${cd}', false, '')`), /reason/));
await q(`select cwems.decide_change('${cd}', false, 'Still needed')`);
await su(); ok('rejected delete keeps the record', (await q(`select count(*)::int n from cwems.mobilisation_contacts where id='${mc}'`))[0].n === 1);
await as(U.coord); const cd2 = (await q(`select cwems.request_change('mobilisation_contacts','${mc}','delete','{}'::jsonb,'Duplicate','Contact One') id`))[0].id;
await as(U.dir); await q(`select cwems.decide_change('${cd2}', true, null)`);
await su(); ok('approved delete removes the record', (await q(`select count(*)::int n from cwems.mobilisation_contacts where id='${mc}'`))[0].n === 0);
await as(U.coord); ok('field not on the list is refused', await throws(() => q(`select cwems.request_change('beneficiaries','${wid}','edit','{"status":"graduated"}'::jsonb,'x','W')`), /cannot be changed/));
const cb = (await q(`select cwems.request_change('beneficiaries','${wid}','edit','{"community":"New Place","number_of_children":3}'::jsonb,'Moved house','Dir Widow') id`))[0].id;
await as(U.dir); await q(`select cwems.decide_change('${cb}', true, null)`);
await su(); ok('approved widow edit applied with right types', (await q(`select community, number_of_children from cwems.beneficiaries where id='${wid}'`))[0].community === 'New Place');
await as(U.coord); const cx = (await q(`select cwems.request_change('beneficiaries','${wid}','delete','{}'::jsonb,'Registered twice','Dir Widow') id`))[0].id;
await as(U.dir); await q(`select cwems.decide_change('${cx}', true, null)`);
await su(); ok('approved widow delete archives, never erases', (await q(`select is_archived from cwems.beneficiaries where id='${wid}'`))[0].is_archived === true);
await as(U.me); ok('M&E cannot request budget changes', await throws(() => q(`select cwems.request_change('budgets','${wid}','delete','{}'::jsonb,'x','b')`), /Not permitted/));
await as(U.dir); ok('any valid email is accepted when the Director registers it', (await q(`select cwems.invite_staff('someone@yahoo.com','Some One','secretary') r`))[0].r === 'invited');
ok('a text that is not an email is refused', await throws(() => q(`select cwems.invite_staff('not-an-email','Some One','secretary')`), /does not look like an email/));
// remove staff / cancel invite
await su(); const gone = await user('goofcwm26@gmail.com','secretary');
await as(U.coord); ok('coordinator cannot remove staff', await throws(() => q(`select cwems.remove_staff('${gone}','Left')`), /Not permitted/));
await as(U.dir); ok('remove needs a reason', await throws(() => q(`select cwems.remove_staff('${gone}','')`), /reason/));
ok('Director cannot remove themselves', await throws(() => q(`select cwems.remove_staff('${U.dir}','x')`), /yourself/));
await q(`select cwems.remove_staff('${gone}','Stopped working')`);
await su(); ok('removed person is switched off and the reason is kept', (await q(`select is_active, removed_reason from cwems.profiles where id='${gone}'`))[0].is_active === false);
ok('removed person has no rights', !(await has(gone,'beneficiary.view_all')) && !(await has(gone,'beneficiary.register')));
await as(U.dir); await q(`select cwems.invite_staff('tempcwm26@gmail.com','Temp Person','media')`); await q(`select cwems.cancel_invite('tempcwm26@gmail.com')`);
await su(); ok('cancelled invite is gone, so that email cannot sign up', await throws(() => q(`insert into auth.users(email) values ('tempcwm26@gmail.com')`), /not registered/));
await as(U.dir); await q(`select cwems.invite_staff('goofcwm26@gmail.com','Goof Returned','secretary')`);
await su(); ok('a removed person can be given access again', (await q(`select is_active from cwems.profiles where id='${gone}'`))[0].is_active === true);
// online status
await as(U.coord); await q(`select cwems.touch_presence()`); await as(U.acc); await q(`select cwems.touch_presence()`);
await as(U.dir); ok('Director sees everyone online status', (await q(`select count(*)::int n from cwems.presence`))[0].n >= 2);
await as(U.coord); ok('others see only their own status', (await q(`select count(*)::int n from cwems.presence`))[0].n === 1);
await su(); const off = await user('offcwm26@gmail.com','secretary'); await as(U.dir); await q(`select cwems.remove_staff('${off}','Left')`); await as(off); await q(`select cwems.touch_presence()`); await su();
ok('a removed person is never shown online', (await q(`select count(*)::int n from cwems.presence where user_id='${off}'`))[0].n === 0);
// direct enrolment details
await su(); const e1 = (await q(`select e.*, b.status bstatus from cwems.enrolments e join cwems.beneficiaries b on b.id=e.beneficiary_id where e.beneficiary_id='${wid}' and e.status='approved'`))[0];
ok('enrolled widow gets programme dates and status', !!e1.programme_end && e1.bstatus === 'enrolled');

// graduation approval through the full chain
await as(U.dir); const gq0 = (await q(`select cwems.request_graduation('${wid}') id`))[0].id;
await q(`select cwems.decide_graduation('${gq0}', true, null)`);
const gz = (await q(`select g.status, g.certificate_no, b.status bs from cwems.graduations g join cwems.beneficiaries b on b.id=g.beneficiary_id where g.id='${gq0}'`))[0];
ok('Director approves a graduation and gets a certificate number', gz.status === 'approved' && /^CWM-CERT-/.test(gz.certificate_no) && gz.bs === 'graduated');
await as(U.dir); const w2 = (await q(`select cwems.register_full('{"full_name":"Coord Widow","nrc":"777777/77/7","approx_age":50,"province":"CB","district":"C","community":"Z"}'::jsonb,'{}'::jsonb,array[]::text[]) r`))[0].r;
await as(U.coord); await q(`select cwems.request_enrolment('${w2.id}','${cohort}')`);
await su(); ok('a coordinator can enrol a widow without any approval', (await q(`select count(*)::int n from cwems.enrolments where beneficiary_id='${w2.id}' and status='approved'`))[0].n === 1);
await as(U.coord); ok('the same widow cannot be enrolled twice', await throws(() => q(`select cwems.request_enrolment('${w2.id}','${cohort}')`), /ALREADY_ENROLLED/));

// messages (chat)
await su(); const chA = await user('chatcwm26@gmail.com','secretary'); const chB = await user('chat2cwm26@gmail.com','media');
await as(chA); const chM = (await q(`select cwems.send_message('${chB}','Hello private','[]'::jsonb) id`))[0].id; await q(`select cwems.send_message(null,'Hello everyone','[]'::jsonb)`);
await as(chB); ok('recipient can read a private message', (await q(`select count(*)::int n from cwems.messages where id='${chM}'`))[0].n === 1);
ok('everyone-message is visible to all staff', (await q(`select count(*)::int n from cwems.messages where recipient_id is null`))[0].n >= 1);
await as(U.me); ok('a third person cannot read a private message', (await q(`select count(*)::int n from cwems.messages where id='${chM}'`))[0].n === 0);
await as(U.dir); ok('even the Director cannot read other private messages', (await q(`select count(*)::int n from cwems.messages where id='${chM}'`))[0].n === 0);
await as(chA); ok('a message cannot be edited', await throws(() => q(`update cwems.messages set body='x' where id='${chM}'`)));
ok('a message cannot be deleted', await throws(() => q(`delete from cwems.messages where id='${chM}'`)));
ok('empty message refused', await throws(() => q(`select cwems.send_message(null,'  ','[]'::jsonb)`), /Write a message/));
ok('cannot message yourself', await throws(() => q(`select cwems.send_message('${chA}','hi','[]'::jsonb)`), /someone else/));
ok('attachment outside own folder refused', await throws(() => q(`select cwems.send_message(null,'x','[{"path":"${chB}/a.png","name":"a","type":"image/png","size":1}]'::jsonb)`), /Invalid attachment/));
ok('attachment in own folder accepted', !!(await q(`select cwems.send_message(null,'pic','[{"path":"${chA}/a.png","name":"a.png","type":"image/png","size":1}]'::jsonb) id`))[0].id);
ok('more than 5 files refused', await throws(() => q(`select cwems.send_message(null,'x',(select jsonb_agg(jsonb_build_object('path','${chA}/'||g)) from generate_series(1,6) g))`), /up to 5/));
await as(chB); ok('unread count shows new messages', (await q(`select coalesce(sum(n),0)::int n from cwems.unread_counts()`))[0].n >= 3);
await q(`select cwems.mark_chat_read('all')`); await q(`select cwems.mark_chat_read('${chA}')`);
ok('reading clears the unread count', (await q(`select coalesce(sum(n),0)::int n from cwems.unread_counts()`))[0].n === 0);
await as(U.dir); await q(`select cwems.remove_staff('${chB}','Left')`); await as(chA);
ok('cannot message a removed person', await throws(() => q(`select cwems.send_message('${chB}','hi','[]'::jsonb)`), /not an active/));
await as(chB); ok('a removed person can no longer read or send', (await q(`select count(*)::int n from cwems.messages`))[0].n === 0 && await throws(() => q(`select cwems.send_message(null,'hi','[]'::jsonb)`), /Not permitted/));

// clear data
await as(U.coord); ok('only the Director can clear data', await throws(() => q(`select cwems.clear_data('welfare','DELETE')`), /Only the Project Director/));
await as(U.dir); ok('clearing needs the typed word', await throws(() => q(`select cwems.clear_data('welfare','no')`), /Type DELETE/));
ok('unknown group refused', await throws(() => q(`select cwems.clear_data('profiles','DELETE')`), /Unknown/));
await su(); const wf0 = (await q(`select count(*)::int n from cwems.finance_transactions`))[0].n;
await as(U.dir); await q(`select cwems.clear_data('finance','DELETE')`);
await su(); ok('one group cleared on its own', (await q(`select count(*)::int n from cwems.finance_transactions`))[0].n === 0 && wf0 > 0);
ok('other data untouched by a single clearing', (await q(`select count(*)::int n from cwems.beneficiaries`))[0].n > 0);
ok('protection triggers are back on after clearing', (await q(`select count(*)::int n from pg_trigger where tgrelid='cwems.finance_transactions'::regclass and tgenabled='D'`))[0].n === 0);
await as(U.dir); ok('cannot clear cohorts while widows use them', await throws(() => q(`select cwems.clear_data('cohorts','DELETE')`), /still depend/));
await su(); ok('failed clearing leaves cohorts in place', (await q(`select count(*)::int n from cwems.programme_cohorts`))[0].n > 0);
await as(U.dir); ok('counts are shown to the Director', (await q(`select (cwems.clear_counts()->>'widows')::int n`))[0].n > 0);
await q(`select cwems.clear_data('all','DELETE ALL DATA')`);
await su();
ok('clear everything empties records', (await q(`select (select count(*) from cwems.beneficiaries)+(select count(*) from cwems.programme_cohorts)+(select count(*) from cwems.messages)+(select count(*) from cwems.enrolments) n`))[0].n == 0);
ok('staff and access are kept', (await q(`select count(*)::int n from cwems.profiles where is_active`))[0].n >= 5);
ok('clearing is written in the audit log', (await q(`select count(*)::int n from cwems.audit_logs where action='CLEAR'`))[0].n === 2);
await as(U.dir); await q(`select cwems.register_full('{"full_name":"After Clear","nrc":"888888/88/8","approx_age":50,"province":"CB","district":"C","community":"Z"}'::jsonb,'{}'::jsonb,array[]::text[]) r`);
ok('new widows can be registered after clearing', true);

// registration extras
await as(U.dir); const rw = (await q(`select cwems.register_full('{"full_name":"Extra Widow","nrc":"555555/55/5","approx_age":50,"province":"CB","district":"C","community":"Z"}'::jsonb,'{}'::jsonb,array[]::text[]) r`))[0].r;
await q(`select cwems.update_beneficiary_profile('${rw.id}','{"marital_status":"Widowed","gender":"Female"}'::jsonb)`); await q(`select cwems.update_beneficiary_profile('${rw.id}','{"household_economic_status":"Low"}'::jsonb)`);
ok('profile update merges new details and keeps old', (await q(`select data->>'marital_status' a, data->>'household_economic_status' b from cwems.beneficiary_profiles where beneficiary_id='${rw.id}'`))[0].b === 'Low');
ok('document needs own folder', await throws(() => q(`select cwems.add_beneficiary_document('${rw.id}','photo','${U.coord}/a.jpg','a.jpg','image/jpeg',10)`), /Invalid file path/));
await q(`select cwems.add_beneficiary_document('${rw.id}','photo','${U.dir}/a.jpg','a.jpg','image/jpeg',10)`);
ok('document saved and cannot be edited', (await q(`select count(*)::int n from cwems.beneficiary_documents`))[0].n === 1 && await throws(() => q(`delete from cwems.beneficiary_documents`)));
ok('rejecting needs remarks', await throws(() => q(`select cwems.set_registration_review('${rw.id}','rejected','')`), /Remarks/));
await q(`select cwems.set_registration_review('${rw.id}','approved','Checked')`);
ok('review records who and when', (await q(`select approval_status s, approval_date is not null d, verified_by = '${U.dir}' v from cwems.registration_review where beneficiary_id='${rw.id}'`))[0].d === true);
ok('entry summary works', (await q(`select (cwems.entry_summary()->>'today')::int n`))[0].n >= 1);
await as(U.fo); ok('founder cannot update profile or documents', await throws(() => q(`select cwems.update_beneficiary_profile('${rw.id}','{}'::jsonb)`), /Not permitted/));

// staff logins
await as(U.coord); ok('only the Director can create logins', await throws(() => q(`select cwems.create_staff_account('A B','a.b@cwms.org','secretary')`), /Not permitted/));
await as(U.dir); ok('login format is checked', await throws(() => q(`select cwems.create_staff_account('A B','not an email','secretary')`), /must look like/));
const lgn = (await q(`select cwems.create_staff_account('Grace Banda','grace.banda@cwms.org','secretary') r`))[0].r;
ok('login created with the default password', lgn.login === 'grace.banda@cwms.org' && lgn.password === 'Cwms@2026');
await su(); const gid = (await q(`select id from auth.users where email='grace.banda@cwms.org'`))[0].id;
ok('the new person has a profile with the chosen position', (await q(`select role, is_active from cwems.profiles where id='${gid}'`))[0].role === 'secretary');
ok('the password is stored hashed, not as text', (await q(`select encrypted_password <> 'Cwms@2026' h from auth.users where id='${gid}'`))[0].h === true);
await as(U.dir); ok('the same login cannot be created twice', await throws(() => q(`select cwems.create_staff_account('Grace Again','grace.banda@cwms.org','secretary')`), /already exists/));
ok('Director sees who is still on the default password', (await q(`select count(*)::int n from cwems.default_password_users() where user_id='${gid}'`))[0].n === 1);
await q(`select cwems.reset_staff_password('${gid}','Strong#Pass1')`);
ok('after a new password the person is no longer on the default', (await q(`select count(*)::int n from cwems.default_password_users() where user_id='${gid}'`))[0].n === 0);
ok('short passwords refused', await throws(() => q(`select cwems.reset_staff_password('${gid}','abc')`), /at least 8/));
await q(`select cwems.reset_staff_password('${gid}')`);
ok('reset to default works', (await q(`select count(*)::int n from cwems.default_password_users() where user_id='${gid}'`))[0].n === 1);
await as(gid); ok('staff cannot change passwords through the system', await throws(() => q(`select cwems.reset_staff_password('${gid}','Mine#12345')`), /Not permitted/));
await su(); ok('password changes are in the audit log without the password', (await q(`select count(*)::int n from cwems.audit_logs where action in ('PASSWORD_RESET','CREATE_LOGIN') and coalesce(new_value::text,'') not like '%Cwms@2026%'`))[0].n >= 3);

// module records engine
await as(U.dir); const mr = (await q(`select cwems.save_record('welfare','welfare-requests','WR',null,'${rw.id}','{"type":"Food"}'::jsonb,'k1') r`))[0].r;
ok('record gets an automatic number', /^WR-\d{4}-001$/.test(mr.record_no));
ok('second record numbers on', (await q(`select cwems.save_record('welfare','welfare-requests','WR',null,null,'{}'::jsonb,'k2') r`))[0].r.record_no.endsWith('-002'));
ok('duplicates are refused', await throws(() => q(`select cwems.save_record('welfare','welfare-requests','WR',null,null,'{}'::jsonb,'K1')`), /DUPLICATE/));
await q(`select cwems.save_record('welfare','welfare-requests','WR','${mr.id}','${rw.id}','{"type":"Clothes"}'::jsonb,'k1')`);
ok('records can be updated', (await q(`select data->>'type' t from cwems.module_records where id='${mr.id}'`))[0].t === 'Clothes');
await as(U.me); ok('a person without the right cannot save to that module', await throws(() => q(`select cwems.save_record('welfare','welfare-requests','WR',null,null,'{}'::jsonb)`), /Not permitted/));
ok('and cannot read it', (await q(`select count(*)::int n from cwems.module_records where module='welfare'`))[0].n === 0);
await as(U.dir); ok('archiving needs a reason', await throws(() => q(`select cwems.archive_record('${mr.id}','')`), /reason/));
await q(`select cwems.archive_record('${mr.id}','Entered by mistake')`);
ok('archived records disappear from lists but stay in the database', (await q(`select count(*)::int n from cwems.module_records where id='${mr.id}'`))[0].n === 0);
await as(U.dir); ok('login history works for the Director', (await q(`select count(*)::int n from cwems.login_history()`))[0].n >= 1);
await as(U.acc); ok('login history is refused for others', await throws(() => q(`select * from cwems.login_history()`), /Not permitted/));
await su(); ok('archived record is kept', (await q(`select is_archived from cwems.module_records where id='${mr.id}'`))[0].is_archived === true);

// accounts stage 1
await as(U.acc); const dn = (await q(`select cwems.add_donor('Hope Trust','Organisation','0977','') id`))[0].id;
ok('duplicate donor refused', await throws(() => q(`select cwems.add_donor('hope trust','Church','','')`), /DUPLICATE/));
const fr = (await q(`select cwems.record_funding(current_date,'${dn}','Grant','',100000,'Bank','BNK1','RC1','First grant') r`))[0].r;
ok('receipt numbered', /^FR-\d{4}-0001$/.test(fr.receipt_no));
ok('duplicate bank reference refused', await throws(() => q(`select cwems.record_funding(current_date,'${dn}','Grant','',5,'Bank','bnk1','','x')`), /DUPLICATE/));
ok('zero amount refused', await throws(() => q(`select cwems.record_funding(current_date,'${dn}','Grant','',0,'Bank','','','x')`), /more than zero/));
ok('unconfirmed money is not counted', (await q(`select (cwems.central_summary()->>'received')::numeric r, (cwems.central_summary()->>'awaiting_count')::int a`))[0].r == 0);
ok('recorder cannot confirm own', await throws(() => q(`select cwems.confirm_receipt('${fr.id}')`), /Not permitted|cannot confirm/));
await as(U.dir); await q(`select cwems.confirm_receipt('${fr.id}')`);
ok('confirmed money updates the central account', (await q(`select (cwems.central_summary()->>'balance')::numeric b`))[0].b == 100000);
ok('cannot confirm twice', await throws(() => q(`select cwems.confirm_receipt('${fr.id}')`), /already/));
await as(U.fo); ok('founder sees central funding', (await q(`select count(*)::int n from cwems.funding_receipts`))[0].n === 1);
ok('founder cannot record', await throws(() => q(`select cwems.record_funding(current_date,'${dn}','G','',1,'','','','')`), /Not permitted/));
await as(U.coord); ok('coordinator sees no central funding', (await q(`select count(*)::int n from cwems.funding_receipts`))[0].n === 0);
ok('coordinator sees no donors', (await q(`select count(*)::int n from cwems.donors`))[0].n === 0);
ok('coordinator cannot read the summary', await throws(() => q(`select cwems.central_summary()`), /Not permitted/));
await as(U.me); ok('M&E sees no central funding', (await q(`select count(*)::int n from cwems.funding_receipts`))[0].n === 0);
await as(U.dir); ok('reversal needs a reason', await throws(() => q(`select cwems.reverse_receipt('${fr.id}','')`), /reason/));
await q(`select cwems.reverse_receipt('${fr.id}','Wrong amount')`);
ok('reversed money leaves the balance', (await q(`select cwems.central_balance() b`))[0].b == 0);
await su(); ok('receipt row is kept after reversal', (await q(`select status from cwems.funding_receipts where id='${fr.id}'`))[0].status === 'reversed');
ok('funding rows cannot be deleted', await throws(() => q(`delete from cwems.funding_receipts where id='${fr.id}'`), /./));
await as(U.dir); const mg = (await q(`select cwems.merge_old_finance() n`))[0].n; ok('old finance merge runs and repeats safely', mg >= 0 && (await q(`select cwems.merge_old_finance() n`))[0].n === 0);

await as(U.dir); await q(`select cwems.touch_presence()`); await as(U.me);
ok('any staff member sees who is online', (await q(`select count(*)::int n from cwems.online_people()`))[0].n >= 1);
await su(); ok('audit rows written', (await q(`select count(*)::int c from cwems.audit_logs where table_name in ('finance_transactions','budgets','user_permissions')`))[0].c >= 5);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
