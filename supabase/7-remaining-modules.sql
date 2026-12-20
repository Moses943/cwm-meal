-- STEP 7. Run after step 6. Safe to run twice.
-- Mobilisation, baseline/endline, training assessments, business plans + businesses, follow-ups,
-- testimonials, graduation + certificates, post-graduation checks, editable targets.

insert into cwems.permissions(code, description) values
 ('business.manage','Record business plans, businesses and follow-ups'),
 ('business.approve','Approve or reject business plans')
on conflict do nothing;
insert into cwems.role_permissions(role, permission) values
 ('project_coordinator','business.manage'),('me_officer','business.manage')
on conflict do nothing;
insert into cwems.role_permissions(role, permission) select 'project_director', code from cwems.permissions on conflict do nothing;

insert into cwems.system_settings(key,value) values
 ('target_attendance_rate','80'),('target_graduation_rate','80'),('target_business_rate','60'),('target_income_increase_pct','50')
on conflict (key) do nothing;

-- Mobilisation
create table if not exists cwems.mobilisation_contacts (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (btrim(full_name)<>''),
  phone text, community text, district text, source text,
  status text not null default 'contacted' check (status in ('contacted','interested','registered','declined')),
  notes text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);

-- Baseline / endline
create table if not exists cwems.assessments (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('baseline','endline')),
  beneficiary_id uuid not null references cwems.beneficiaries(id),
  assessed_on date not null default current_date,
  monthly_income_zmw numeric(12,2) not null default 0 check (monthly_income_zmw>=0),
  household_size int check (household_size>=0),
  meals_per_day int check (meals_per_day between 0 and 10),
  has_business boolean not null default false,
  savings_zmw numeric(12,2) not null default 0 check (savings_zmw>=0),
  skills_score int check (skills_score between 1 and 5),
  confidence_score int check (confidence_score between 1 and 5),
  notes text,
  recorded_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (beneficiary_id, kind)
);

-- Training assessments (scores per session)
create table if not exists cwems.training_assessments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references cwems.training_sessions(id),
  beneficiary_id uuid not null references cwems.beneficiaries(id),
  score int not null check (score between 0 and 100),
  notes text,
  recorded_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (session_id, beneficiary_id)
);
drop trigger if exists trg_chk_assess on cwems.training_assessments;
create trigger trg_chk_assess before insert on cwems.training_assessments for each row execute function cwems.chk_attendance();

-- Business plans (approval by Project Director, never by the author)
create table if not exists cwems.business_plans (
  id uuid primary key default gen_random_uuid(),
  beneficiary_id uuid not null references cwems.beneficiaries(id),
  business_name text not null check (btrim(business_name)<>''),
  business_type text,
  startup_cost_zmw numeric(12,2) not null default 0 check (startup_cost_zmw>=0),
  expected_monthly_income_zmw numeric(12,2) not null default 0 check (expected_monthly_income_zmw>=0),
  summary text,
  status text not null default 'submitted' check (status in ('submitted','approved','rejected')),
  created_by uuid references auth.users(id) default auth.uid(),
  decided_by uuid references auth.users(id),
  decision_reason text,
  created_at timestamptz not null default now()
);
create or replace function cwems.plan_before() returns trigger language plpgsql security definer set search_path = cwems as $$
begin
  if tg_op='INSERT' then
    if not exists(select 1 from cwems.enrolments where beneficiary_id=new.beneficiary_id and status='approved') then raise exception 'Widow is not enrolled'; end if;
    new.status:='submitted'; new.decided_by:=null; new.created_by:=auth.uid(); return new;
  end if;
  if current_setting('cwems.plan_rpc', true) is distinct from 'on' then raise exception 'Plans can only be decided by the Project Director'; end if;
  return new;
end $$;
drop trigger if exists trg_plan_before on cwems.business_plans;
create trigger trg_plan_before before insert or update on cwems.business_plans for each row execute function cwems.plan_before();
create or replace function cwems.decide_business_plan(p_id uuid, p_approve boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = cwems as $$
declare p cwems.business_plans;
begin
  if not cwems.has_permission('business.approve') then raise exception 'Not permitted' using errcode='42501'; end if;
  select * into p from cwems.business_plans where id=p_id for update;
  if p.id is null or p.status<>'submitted' then raise exception 'Plan not found or already decided'; end if;
  if p.created_by is not distinct from auth.uid() then raise exception 'You cannot decide your own plan'; end if;
  if not p_approve and coalesce(btrim(p_reason),'')='' then raise exception 'A reason is required to reject'; end if;
  perform set_config('cwems.plan_rpc','on',true);
  update cwems.business_plans set status=case when p_approve then 'approved' else 'rejected' end, decided_by=auth.uid(), decision_reason=nullif(btrim(coalesce(p_reason,'')),'') where id=p_id;
end $$;

create table if not exists cwems.businesses (
  id uuid primary key default gen_random_uuid(),
  beneficiary_id uuid not null references cwems.beneficiaries(id),
  plan_id uuid not null references cwems.business_plans(id),
  name text not null check (btrim(name)<>''),
  business_type text,
  start_date date not null default current_date,
  capital_zmw numeric(12,2) not null default 0 check (capital_zmw>=0),
  status text not null default 'running' check (status in ('running','closed')),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create or replace function cwems.business_before() returns trigger language plpgsql security definer set search_path = cwems as $$
begin
  if tg_op='INSERT' and not exists(select 1 from cwems.business_plans where id=new.plan_id and beneficiary_id=new.beneficiary_id and status='approved') then
    raise exception 'The business plan must be approved first'; end if;
  return new;
end $$;
drop trigger if exists trg_business_before on cwems.businesses;
create trigger trg_business_before before insert on cwems.businesses for each row execute function cwems.business_before();

-- Follow-ups
create table if not exists cwems.follow_ups (
  id uuid primary key default gen_random_uuid(),
  beneficiary_id uuid not null references cwems.beneficiaries(id),
  visit_date date not null default current_date check (visit_date <= current_date),
  kind text not null default 'visit' check (kind in ('visit','call')),
  business_running boolean not null default false,
  monthly_income_zmw numeric(12,2) check (monthly_income_zmw>=0),
  challenges text, action_needed text,
  recorded_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);

-- Testimonials
create table if not exists cwems.testimonials (
  id uuid primary key default gen_random_uuid(),
  beneficiary_id uuid not null references cwems.beneficiaries(id),
  story text not null check (btrim(story)<>''),
  consent_public boolean not null default false,
  status text not null default 'draft' check (status in ('draft','approved')),
  created_by uuid references auth.users(id) default auth.uid(),
  approved_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create or replace function cwems.testimonial_before() returns trigger language plpgsql security definer set search_path = cwems as $$
begin
  if tg_op='INSERT' then
    if new.consent_public and not exists(select 1 from cwems.consent_records where beneficiary_id=new.beneficiary_id and consent_type='testimonial_public' and granted) then
      raise exception 'The widow has not given consent for public testimonials'; end if;
    new.status:='draft'; new.approved_by:=null; new.created_by:=auth.uid(); return new;
  end if;
  if new.status='approved' and old.status<>'approved' then
    if not cwems.has_permission('report.approve') then raise exception 'Only the Project Director can approve a testimonial'; end if;
    if old.created_by is not distinct from auth.uid() then raise exception 'You cannot approve your own testimonial'; end if;
    new.approved_by:=auth.uid();
  end if;
  if new.story is distinct from old.story or new.beneficiary_id is distinct from old.beneficiary_id then raise exception 'The story cannot be edited after saving'; end if;
  return new;
end $$;
drop trigger if exists trg_testimonial_before on cwems.testimonials;
create trigger trg_testimonial_before before insert or update on cwems.testimonials for each row execute function cwems.testimonial_before();

-- Graduation + certificates
create table if not exists cwems.graduations (
  id uuid primary key default gen_random_uuid(),
  beneficiary_id uuid not null references cwems.beneficiaries(id),
  cohort_id uuid not null references cwems.programme_cohorts(id),
  status text not null default 'requested' check (status in ('requested','approved','rejected')),
  requested_by uuid references auth.users(id),
  decided_by uuid references auth.users(id),
  decision_reason text,
  graduation_date date,
  certificate_no text unique,
  created_at timestamptz not null default now()
);
create unique index if not exists uq_graduation_open on cwems.graduations(beneficiary_id) where status in ('requested','approved');
create sequence if not exists cwems.certificate_seq;
create or replace function cwems.request_graduation(p_beneficiary uuid) returns uuid
language plpgsql security definer set search_path = cwems as $$
declare v_cohort uuid; v_id uuid;
begin
  if not cwems.has_permission('me.manage') and not cwems.has_permission('enrolment.request') then raise exception 'Not permitted' using errcode='42501'; end if;
  select cohort_id into v_cohort from cwems.enrolments where beneficiary_id=p_beneficiary and status='approved';
  if v_cohort is null then raise exception 'Widow is not enrolled'; end if;
  if exists(select 1 from cwems.graduations where beneficiary_id=p_beneficiary and status in ('requested','approved')) then raise exception 'ALREADY_REQUESTED: graduation already requested or approved'; end if;
  insert into cwems.graduations(beneficiary_id,cohort_id,requested_by) values (p_beneficiary,v_cohort,auth.uid()) returning id into v_id;
  return v_id;
end $$;
create or replace function cwems.decide_graduation(p_id uuid, p_approve boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = cwems as $$
declare g cwems.graduations;
begin
  if not cwems.has_permission('graduation.approve') then raise exception 'Not permitted' using errcode='42501'; end if;
  select * into g from cwems.graduations where id=p_id for update;
  if g.id is null or g.status<>'requested' then raise exception 'Request not found or already decided'; end if;
  if g.requested_by is not distinct from auth.uid() then raise exception 'You cannot decide your own request'; end if;
  if p_approve then
    update cwems.graduations set status='approved', decided_by=auth.uid(), graduation_date=current_date,
      certificate_no='CWM-CERT-'||extract(year from current_date)::int||'-'||lpad(nextval('cwems.certificate_seq')::text,3,'0') where id=p_id;
    perform set_config('cwems.reason','Graduation approved',true);
    update cwems.beneficiaries set status='graduated' where id=g.beneficiary_id;
  else
    if coalesce(btrim(p_reason),'')='' then raise exception 'A reason is required to reject'; end if;
    update cwems.graduations set status='rejected', decided_by=auth.uid(), decision_reason=btrim(p_reason) where id=p_id;
  end if;
end $$;

-- Post-graduation monitoring
create table if not exists cwems.post_graduation_checks (
  id uuid primary key default gen_random_uuid(),
  beneficiary_id uuid not null references cwems.beneficiaries(id),
  check_date date not null default current_date check (check_date <= current_date),
  months_after int not null check (months_after in (3,6,12)),
  business_running boolean not null default false,
  monthly_income_zmw numeric(12,2) check (monthly_income_zmw>=0),
  notes text,
  recorded_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (beneficiary_id, months_after)
);
create or replace function cwems.postgrad_before() returns trigger language plpgsql security definer set search_path = cwems as $$
declare s text;
begin
  select status into s from cwems.beneficiaries where id=new.beneficiary_id;
  if s not in ('graduated','post_graduation') then raise exception 'Widow has not graduated'; end if;
  if s='graduated' then perform set_config('cwems.reason','First post-graduation check',true); update cwems.beneficiaries set status='post_graduation' where id=new.beneficiary_id; end if;
  return new;
end $$;
drop trigger if exists trg_postgrad_before on cwems.post_graduation_checks;
create trigger trg_postgrad_before before insert on cwems.post_graduation_checks for each row execute function cwems.postgrad_before();

-- Audit, RLS, policies
do $$ declare t text; begin
  foreach t in array array['mobilisation_contacts','assessments','training_assessments','business_plans','businesses','follow_ups','testimonials','graduations','post_graduation_checks'] loop
    execute format('drop trigger if exists trg_audit_%1$s on cwems.%1$s', t);
    execute format('create trigger trg_audit_%1$s after insert or update or delete on cwems.%1$s for each row execute function cwems.audit_trigger()', t);
    execute format('alter table cwems.%I enable row level security', t);
    execute format('drop policy if exists p_%1$s_r on cwems.%1$s', t);
    execute format('create policy p_%1$s_r on cwems.%1$s for select to authenticated using (cwems.has_permission(''beneficiary.view_all''))', t);
  end loop; end $$;

drop policy if exists p_mob_w on cwems.mobilisation_contacts; create policy p_mob_w on cwems.mobilisation_contacts for all to authenticated using (cwems.has_permission('beneficiary.register')) with check (cwems.has_permission('beneficiary.register'));
drop policy if exists p_as_w on cwems.assessments; create policy p_as_w on cwems.assessments for all to authenticated using (cwems.has_permission('me.manage')) with check (cwems.has_permission('me.manage'));
drop policy if exists p_tas_w on cwems.training_assessments; create policy p_tas_w on cwems.training_assessments for all to authenticated using (cwems.has_permission('training.manage')) with check (cwems.has_permission('training.manage'));
drop policy if exists p_bp_i on cwems.business_plans; create policy p_bp_i on cwems.business_plans for insert to authenticated with check (cwems.has_permission('business.manage'));
drop policy if exists p_bu_w on cwems.businesses; create policy p_bu_w on cwems.businesses for all to authenticated using (cwems.has_permission('business.manage')) with check (cwems.has_permission('business.manage'));
drop policy if exists p_fu_w on cwems.follow_ups; create policy p_fu_w on cwems.follow_ups for all to authenticated using (cwems.has_permission('business.manage') or cwems.has_permission('me.manage')) with check (cwems.has_permission('business.manage') or cwems.has_permission('me.manage'));
drop policy if exists p_te_i on cwems.testimonials; create policy p_te_i on cwems.testimonials for insert to authenticated with check (cwems.has_permission('me.manage'));
drop policy if exists p_te_u on cwems.testimonials; create policy p_te_u on cwems.testimonials for update to authenticated using (cwems.has_permission('report.approve')) with check (cwems.has_permission('report.approve'));
drop policy if exists p_pg_w on cwems.post_graduation_checks; create policy p_pg_w on cwems.post_graduation_checks for insert to authenticated with check (cwems.has_permission('me.manage'));
-- graduations: written only through request_graduation / decide_graduation

grant select, insert, update, delete on all tables in schema cwems to authenticated;
grant usage on all sequences in schema cwems to authenticated;
grant execute on function cwems.decide_business_plan(uuid,boolean,text), cwems.request_graduation(uuid), cwems.decide_graduation(uuid,boolean,text) to authenticated;

-- After running: expose in Supabase > Data API: tables mobilisation_contacts, assessments, training_assessments,
-- business_plans, businesses, follow_ups, testimonials, graduations, post_graduation_checks;
-- functions decide_business_plan, request_graduation, decide_graduation. Then:
notify pgrst, 'reload schema';
