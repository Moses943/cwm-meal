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
for (const f of ['3a-roles-step1.sql','3b-4-5-combined.sql','6-programme-modules.sql','7-remaining-modules.sql','7-remaining-modules.sql','9-director-approvals.sql','9-director-approvals.sql']) await db.exec(read(f));
let pass = 0, fail = 0;
const ok = (n, c) => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n); };
const as = async u => { await db.exec(`reset role; select set_config('request.jwt.sub','${u ?? ''}',false); set role authenticated;`); };
const su = () => db.exec('reset role;');
const throws = async (fn, re) => { try { await fn(); return false; } catch (e) { return re ? re.test(e.message) : true; } };
const user = async (email, role) => { await db.query(`insert into auth.users(email) values ('${email}')`); return (await db.query(`select cwems.add_staff('${email}','${email}','${role}') id`)).rows[0].id; };
const q = async (s, p) => (await db.query(s, p)).rows;
const U = { dir: await user('d@x','project_director'), coord: await user('c@x','project_coordinator'), sec: await user('s@x','secretary'), acc: await user('a@x','accounts_officer'), me: await user('m@x','me_officer') };
const reg = async (n, nrc) => (await q(`select cwems.register_beneficiary($1::jsonb) r`, [JSON.stringify({ full_name: n, nrc, approx_age: 55, province: 'Copperbelt', district: 'Chingola', community: 'N' })]))[0].r.id;
await as(U.sec); const w1 = await reg('W One','111111/11/1'), w2 = await reg('W Two','222222/22/2');
await su(); const cohort = (await q(`insert into cwems.programme_cohorts(name,start_date) values ('C1','2026-01-01') returning id`))[0].id;
await as(U.coord); const e1 = (await q(`select cwems.request_enrolment('${w1}','${cohort}') id`))[0].id;
await as(U.dir); await q(`select cwems.decide_enrolment('${e1}',true)`);
// mobilisation
await as(U.sec); await q(`insert into cwems.mobilisation_contacts(full_name,community) values ('Anna','Nchanga')`); ok('secretary records mobilisation contact', true);
await as(U.acc); ok('accounts cannot record mobilisation', await throws(() => q(`insert into cwems.mobilisation_contacts(full_name) values ('x')`)));
// assessments
await as(U.me); await q(`insert into cwems.assessments(kind,beneficiary_id,monthly_income_zmw) values ('baseline','${w1}',200)`); ok('M&E records baseline', true);
ok('duplicate baseline refused', await throws(() => q(`insert into cwems.assessments(kind,beneficiary_id) values ('baseline','${w1}')`)));
await as(U.coord); ok('coordinator cannot record assessment', await throws(() => q(`insert into cwems.assessments(kind,beneficiary_id) values ('endline','${w1}')`)));
// training assessments
const ses = (await q(`insert into cwems.training_sessions(cohort_id,title,session_date) values ('${cohort}','T','2026-02-01') returning id`))[0].id;
await q(`insert into cwems.training_assessments(session_id,beneficiary_id,score) values ('${ses}','${w1}',80)`); ok('training score recorded', true);
ok('score for non-enrolled refused', await throws(() => q(`insert into cwems.training_assessments(session_id,beneficiary_id,score) values ('${ses}','${w2}',80)`), /not enrolled/));
ok('score above 100 refused', await throws(() => q(`insert into cwems.training_assessments(session_id,beneficiary_id,score) values ('${ses}','${w1}',101)`)));
// business plan
const plan = (await q(`insert into cwems.business_plans(beneficiary_id,business_name,status) values ('${w1}','Tailoring','approved') returning id,status`))[0];
ok('plan always starts as submitted', plan.status === 'submitted');
ok('coordinator cannot approve plan', await throws(() => q(`select cwems.decide_business_plan('${plan.id}',true)`), /Not permitted/));
ok('plan cannot be edited directly', await throws(() => q(`update cwems.business_plans set status='approved' where id='${plan.id}'`)) || (await q(`select status from cwems.business_plans where id='${plan.id}'`))[0].status === 'submitted');
ok('business needs approved plan', await throws(() => q(`insert into cwems.businesses(beneficiary_id,plan_id,name) values ('${w1}','${plan.id}','Tailoring')`), /approved first/));
await as(U.dir); ok('reject needs reason', await throws(() => q(`select cwems.decide_business_plan('${plan.id}',false)`), /reason/));
await q(`select cwems.decide_business_plan('${plan.id}',true)`);
await as(U.coord); await q(`insert into cwems.businesses(beneficiary_id,plan_id,name) values ('${w1}','${plan.id}','Tailoring')`); ok('business created after approval', true);
await as(U.dir); const plan2 = (await q(`insert into cwems.business_plans(beneficiary_id,business_name) values ('${w1}','Farm') returning id`))[0].id;
await q(`select cwems.decide_business_plan('${plan2}',true)`); ok('director CAN decide own plan', (await q(`select status from cwems.business_plans where id='${plan2}'`))[0].status === 'approved');
// follow-ups
await as(U.me); await q(`insert into cwems.follow_ups(beneficiary_id,business_running,monthly_income_zmw) values ('${w1}',true,600)`); ok('follow-up recorded', true);
ok('future follow-up refused', await throws(() => q(`insert into cwems.follow_ups(beneficiary_id,visit_date) values ('${w1}','2099-01-01')`)));
await as(U.sec); ok('secretary cannot record follow-up', await throws(() => q(`insert into cwems.follow_ups(beneficiary_id) values ('${w1}')`)));
// testimonials
await as(U.me);
ok('public testimonial needs consent', await throws(() => q(`insert into cwems.testimonials(beneficiary_id,story,consent_public) values ('${w1}','Story',true)`), /consent/));
const t1 = (await q(`insert into cwems.testimonials(beneficiary_id,story) values ('${w1}','My story') returning id`))[0].id;
await q(`update cwems.testimonials set status='approved' where id='${t1}'`).catch(() => {});
ok('M&E cannot approve testimonial', (await q(`select status from cwems.testimonials where id='${t1}'`))[0].status === 'draft');
await as(U.dir); await q(`update cwems.testimonials set status='approved' where id='${t1}'`); ok('director approves testimonial', (await q(`select status from cwems.testimonials where id='${t1}'`))[0].status === 'approved');
ok('story cannot be edited', await throws(() => q(`update cwems.testimonials set story='changed' where id='${t1}'`)));
// graduation
await as(U.me); ok('cannot graduate non-enrolled', await throws(() => q(`select cwems.request_graduation('${w2}')`), /not enrolled/));
const g = (await q(`select cwems.request_graduation('${w1}') id`))[0].id;
ok('duplicate graduation request refused', await throws(() => q(`select cwems.request_graduation('${w1}')`), /ALREADY_REQUESTED/));
ok('M&E cannot approve graduation', await throws(() => q(`select cwems.decide_graduation('${g}',true)`), /Not permitted/));
await as(U.dir); await q(`select cwems.decide_graduation('${g}',true)`);
const gr = (await q(`select g.certificate_no, b.status from cwems.graduations g join cwems.beneficiaries b on b.id=g.beneficiary_id where g.id='${g}'`))[0];
ok('approved: certificate number issued', /^CWM-CERT-\d{4}-001$/.test(gr.certificate_no));
ok('approved: widow status graduated', gr.status === 'graduated');
// post-graduation
await as(U.me); ok('post-grad check refused for non-graduate', await throws(() => q(`insert into cwems.post_graduation_checks(beneficiary_id,months_after) values ('${w2}',3)`), /not graduated/));
await q(`insert into cwems.post_graduation_checks(beneficiary_id,months_after,business_running,monthly_income_zmw) values ('${w1}',3,true,700)`);
await su(); ok('first check moves widow to post_graduation', (await q(`select status from cwems.beneficiaries where id='${w1}'`))[0].status === 'post_graduation');
ok('audit rows written', (await q(`select count(*)::int c from cwems.audit_logs where table_name in ('graduations','business_plans','testimonials')`))[0].c >= 4);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
