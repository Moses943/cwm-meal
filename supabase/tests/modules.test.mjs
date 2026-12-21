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

for (const f of ['3a-roles-step1.sql','3b-4-5-combined.sql','6-programme-modules.sql','6-programme-modules.sql']) await db.exec(read(f));
let pass = 0, fail = 0;
const ok = (n, c) => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n); };
const as = async u => { await db.exec(`reset role; select set_config('request.jwt.sub','${u ?? ''}',false); set role authenticated;`); };
const su = () => db.exec('reset role;');
const throws = async (fn, re) => { try { await fn(); return false; } catch (e) { return re ? re.test(e.message) : true; } };
const user = async (email, role) => { await db.query(`insert into auth.users(email) values ('${email}')`); return (await db.query(`select cwems.add_staff('${email}','${email}','${role}') id`)).rows[0].id; };
const q = async (s, p) => (await db.query(s, p)).rows;
const U = { dir: await user('d@x','project_director'), coord: await user('c@x','project_coordinator'), sec: await user('s@x','secretary'), acc: await user('a@x','accounts_officer'), me: await user('m@x','me_officer'), fo: await user('f@x','founder') };
const reg = async (n, nrc) => (await q(`select cwems.register_beneficiary($1::jsonb) r`, [JSON.stringify({ full_name: n, nrc, approx_age: 55, province: 'Copperbelt', district: 'Chingola', community: 'N' })]))[0].r.id;
await as(U.sec); const w1 = await reg('W One','111111/11/1'), w2 = await reg('W Two','222222/22/2'), w3 = await reg('W Three','333333/33/3');
await su();
const cohort = (await q(`insert into cwems.programme_cohorts(name,target_beneficiaries,start_date) values ('C1',2,'2026-01-01') returning id`))[0].id;
// enrolment
await as(U.coord); const e1 = (await q(`select cwems.request_enrolment('${w1}','${cohort}') id`))[0].id;
ok('coordinator requests enrolment', !!e1);
ok('duplicate request refused', await throws(() => q(`select cwems.request_enrolment('${w1}','${cohort}')`), /ALREADY_ENROLLED/));
ok('coordinator cannot approve', await throws(() => q(`select cwems.decide_enrolment('${e1}',true)`), /Not permitted/));
await as(U.dir); await q(`select cwems.request_enrolment('${w2}','${cohort}')`);
await as(U.coord); ok('cohort full', await throws(() => q(`select cwems.request_enrolment('${w3}','${cohort}')`), /COHORT_FULL/));
await as(U.dir);
const e2 = (await q(`select id from cwems.enrolments where beneficiary_id='${w2}'`))[0].id;
ok('before step 9 director cannot approve own request', await throws(() => q(`select cwems.decide_enrolment('${e2}',true)`), /own request/));
ok('reject needs reason', await throws(() => q(`select cwems.decide_enrolment('${e1}',false)`), /reason/));
await q(`select cwems.decide_enrolment('${e1}',true)`);
ok('approved widow becomes enrolled', (await q(`select status from cwems.beneficiaries where id='${w1}'`))[0].status === 'enrolled');
ok('programme dates set', (await q(`select programme_end::text d from cwems.enrolments where id='${e1}'`))[0].d === '2026-06-30');

// training + attendance
await as(U.coord); const ses = (await q(`insert into cwems.training_sessions(cohort_id,title,session_date) values ('${cohort}','Business basics','2026-02-01') returning id`))[0].id;
ok('coordinator creates session', !!ses);
await q(`insert into cwems.training_attendance(session_id,beneficiary_id,present) values ('${ses}','${w1}',true)`);
ok('attendance recorded for enrolled widow', true);
ok('duplicate attendance refused', await throws(() => q(`insert into cwems.training_attendance(session_id,beneficiary_id) values ('${ses}','${w1}')`)));
ok('attendance for non-enrolled widow refused', await throws(() => q(`insert into cwems.training_attendance(session_id,beneficiary_id) values ('${ses}','${w3}')`), /not enrolled/));
await as(U.me); ok('M&E cannot create session', await throws(() => q(`insert into cwems.training_sessions(cohort_id,title,session_date) values ('${cohort}','x','2026-02-01')`)));
// welfare
await as(U.acc);
const pay = (await q(`insert into cwems.welfare_payments(beneficiary_id,cohort_id,month,amount_zmw) values ('${w1}','${cohort}','2026-02-15',500) returning id,month::text m`))[0];
ok('accounts records payment, month normalised', pay.m === '2026-02-01');
ok('duplicate month refused', await throws(() => q(`insert into cwems.welfare_payments(beneficiary_id,cohort_id,month,amount_zmw) values ('${w1}','${cohort}','2026-02-01',500)`)));
ok('month outside cohort refused', await throws(() => q(`insert into cwems.welfare_payments(beneficiary_id,cohort_id,month,amount_zmw) values ('${w1}','${cohort}','2026-09-01',500)`), /outside/));
ok('non-enrolled payment refused', await throws(() => q(`insert into cwems.welfare_payments(beneficiary_id,cohort_id,month,amount_zmw) values ('${w3}','${cohort}','2026-02-01',500)`), /not enrolled/));
await q(`update cwems.welfare_payments set status='approved' where id='${pay.id}'`).catch(()=>{});
ok('recorder cannot approve (accounts lacks approve or own)', (await q(`select status from cwems.welfare_payments where id='${pay.id}'`))[0].status === 'recorded');
await as(U.dir); await q(`update cwems.welfare_payments set status='approved' where id='${pay.id}'`);
ok('director approves', (await q(`select status from cwems.welfare_payments where id='${pay.id}'`))[0].status === 'approved');
ok('amount cannot be edited', await throws(() => q(`update cwems.welfare_payments set amount_zmw=900 where id='${pay.id}'`), /cannot be changed/));
ok('reverse needs reason', await throws(() => q(`update cwems.welfare_payments set status='reversed' where id='${pay.id}'`), /reason/));
await q(`update cwems.welfare_payments set status='reversed', reversal_reason='Wrong widow' where id='${pay.id}'`);
ok('reversed', true);
await su(); ok('payment cannot be deleted', await throws(() => q(`delete from cwems.welfare_payments where id='${pay.id}'`)));
await as(U.acc); await q(`insert into cwems.welfare_payments(beneficiary_id,cohort_id,month,amount_zmw) values ('${w1}','${cohort}','2026-02-01',500)`); ok('month re-recordable after reversal', true);
// food
await as(U.coord);
await q(`insert into cwems.food_distributions(beneficiary_id,cohort_id,distribution_date) values ('${w1}','${cohort}','2026-02-02')`); ok('coordinator records food', true);
ok('future date refused', await throws(() => q(`insert into cwems.food_distributions(beneficiary_id,cohort_id,distribution_date) values ('${w1}','${cohort}','2099-01-01')`), /future/));
ok('food for non-enrolled refused', await throws(() => q(`insert into cwems.food_distributions(beneficiary_id,cohort_id,distribution_date) values ('${w3}','${cohort}','2026-02-02')`), /not enrolled/));
await su(); ok('food cannot be edited', await throws(() => q(`update cwems.food_distributions set package='x'`)));
await as(U.sec); ok('secretary cannot record food', await throws(() => q(`insert into cwems.food_distributions(beneficiary_id,cohort_id,distribution_date) values ('${w1}','${cohort}','2026-02-02')`)));
await su(); ok('audit rows written', (await q(`select count(*)::int c from cwems.audit_logs where table_name in ('welfare_payments','food_distributions','training_sessions')`))[0].c >= 5);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
