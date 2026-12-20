-- STEP 6. Run after step 5. Safe to run twice.
-- Programme enrolment, training + attendance, welfare payments, food distribution.

insert into cwems.permissions(code, description) values ('food.record','Record food package distributions') on conflict do nothing;
insert into cwems.role_permissions(role, permission) values ('project_coordinator','food.record'),('accounts_officer','food.record') on conflict do nothing;
insert into cwems.role_permissions(role, permission) select 'project_director', code from cwems.permissions on conflict do nothing;

alter table cwems.enrolments add column if not exists decision_reason text;

create or replace function cwems.is_enrolled(p_ben uuid, p_cohort uuid) returns boolean
language sql stable security definer set search_path = cwems as $$
  select exists(select 1 from cwems.enrolments where beneficiary_id=p_ben and cohort_id=p_cohort and status='approved') $$;

create or replace function cwems.request_enrolment(p_beneficiary uuid, p_cohort uuid) returns uuid
language plpgsql security definer set search_path = cwems as $$
declare v_status text; v_cap int; v_n int; v_id uuid;
begin
  if not cwems.has_permission('enrolment.request') then raise exception 'Not permitted' using errcode='42501'; end if;
  select status into v_status from cwems.beneficiaries where id=p_beneficiary;
  if v_status is null then raise exception 'Widow not found'; end if;
  if exists(select 1 from cwems.enrolments where beneficiary_id=p_beneficiary and status in ('requested','approved')) then
    raise exception 'ALREADY_ENROLLED: this widow already has a pending or approved enrolment'; end if;
  if v_status <> 'registered' then raise exception 'Only a registered widow can be enrolled'; end if;
  select target_beneficiaries into v_cap from cwems.programme_cohorts where id=p_cohort;
  if v_cap is null then raise exception 'Cohort not found'; end if;
  select count(*) into v_n from cwems.enrolments where cohort_id=p_cohort and status in ('requested','approved');
  if v_n >= v_cap then raise exception 'COHORT_FULL: this cohort already has % widows', v_cap; end if;
  insert into cwems.enrolments(beneficiary_id,cohort_id,status,requested_by) values (p_beneficiary,p_cohort,'requested',auth.uid()) returning id into v_id;
  return v_id;
end $$;

create or replace function cwems.decide_enrolment(p_id uuid, p_approve boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = cwems as $$
declare e cwems.enrolments; c cwems.programme_cohorts;
begin
  if not cwems.has_permission('enrolment.approve') then raise exception 'Not permitted' using errcode='42501'; end if;
  select * into e from cwems.enrolments where id=p_id for update;
  if e.id is null or e.status <> 'requested' then raise exception 'Request not found or already decided'; end if;
  if e.requested_by is not distinct from auth.uid() then raise exception 'You cannot decide your own request'; end if;
  if p_approve then
    select * into c from cwems.programme_cohorts where id=e.cohort_id;
    update cwems.enrolments set status='approved', approved_by=auth.uid(), enrolment_date=current_date,
      programme_start=c.start_date, programme_end=(c.start_date + make_interval(months => c.duration_months + c.extension_months) - interval '1 day')::date
      where id=p_id;
    perform set_config('cwems.reason','Enrolment approved',true);
    update cwems.beneficiaries set status='enrolled' where id=e.beneficiary_id;
  else
    if coalesce(btrim(p_reason),'')='' then raise exception 'A reason is required to reject'; end if;
    update cwems.enrolments set status='rejected', decision_reason=btrim(p_reason) where id=p_id;
  end if;
end $$;

create or replace function cwems.block_change() returns trigger language plpgsql as $$
begin raise exception 'This record cannot be changed or deleted'; end $$;

create table if not exists cwems.training_sessions (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references cwems.programme_cohorts(id),
  title text not null check (btrim(title)<>''),
  session_date date not null,
  facilitator text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists cwems.training_attendance (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references cwems.training_sessions(id),
  beneficiary_id uuid not null references cwems.beneficiaries(id),
  present boolean not null default true,
  recorded_by uuid references auth.users(id) default auth.uid(),
  recorded_at timestamptz not null default now(),
  unique (session_id, beneficiary_id)
);
create or replace function cwems.chk_attendance() returns trigger language plpgsql security definer set search_path = cwems as $$
declare v_c uuid;
begin
  select cohort_id into v_c from cwems.training_sessions where id=new.session_id;
  if not cwems.is_enrolled(new.beneficiary_id, v_c) then raise exception 'Widow is not enrolled in this cohort'; end if;
  return new;
end $$;
drop trigger if exists trg_chk_attendance on cwems.training_attendance;
create trigger trg_chk_attendance before insert on cwems.training_attendance for each row execute function cwems.chk_attendance();

create table if not exists cwems.welfare_payments (
  id uuid primary key default gen_random_uuid(),
  beneficiary_id uuid not null references cwems.beneficiaries(id),
  cohort_id uuid not null references cwems.programme_cohorts(id),
  month date not null,
  amount_zmw numeric(12,2) not null check (amount_zmw>0),
  status text not null default 'recorded' check (status in ('recorded','approved','reversed')),
  recorded_by uuid references auth.users(id) default auth.uid(),
  approved_by uuid references auth.users(id),
  reversal_reason text,
  created_at timestamptz not null default now(),
  constraint welfare_approver_not_recorder check (approved_by is null or approved_by is distinct from recorded_by)
);
create unique index if not exists uq_welfare_month on cwems.welfare_payments(beneficiary_id, month) where status<>'reversed';

create or replace function cwems.welfare_before() returns trigger language plpgsql security definer set search_path = cwems as $$
declare c cwems.programme_cohorts;
begin
  if tg_op='INSERT' then
    select * into c from cwems.programme_cohorts where id=new.cohort_id;
    new.month := date_trunc('month', new.month)::date;
    if new.month < date_trunc('month', c.start_date)::date or new.month > c.end_date then raise exception 'Month is outside the cohort dates'; end if;
    if not cwems.is_enrolled(new.beneficiary_id, new.cohort_id) then raise exception 'Widow is not enrolled in this cohort'; end if;
    if new.amount_zmw is null then new.amount_zmw := c.monthly_support_zmw; end if;
    new.status := 'recorded'; new.approved_by := null; new.recorded_by := auth.uid();
    return new;
  end if;
  if (new.beneficiary_id,new.cohort_id,new.month,new.amount_zmw,new.recorded_by) is distinct from (old.beneficiary_id,old.cohort_id,old.month,old.amount_zmw,old.recorded_by)
    then raise exception 'Payment details cannot be changed'; end if;
  if old.status='reversed' then raise exception 'Reversed payments cannot be changed'; end if;
  if new.status='approved' then
    if old.status<>'recorded' then raise exception 'Only a recorded payment can be approved'; end if;
    new.approved_by := auth.uid();
    if new.approved_by = old.recorded_by then raise exception 'You cannot approve a payment you recorded'; end if;
  elsif new.status='reversed' then
    if coalesce(btrim(new.reversal_reason),'')='' then raise exception 'A reason is required to reverse a payment'; end if;
  else raise exception 'Invalid status change'; end if;
  return new;
end $$;
drop trigger if exists trg_welfare_before on cwems.welfare_payments;
create trigger trg_welfare_before before insert or update on cwems.welfare_payments for each row execute function cwems.welfare_before();
drop trigger if exists trg_welfare_nodel on cwems.welfare_payments;
create trigger trg_welfare_nodel before delete on cwems.welfare_payments for each row execute function cwems.block_change();

create table if not exists cwems.food_distributions (
  id uuid primary key default gen_random_uuid(),
  beneficiary_id uuid not null references cwems.beneficiaries(id),
  cohort_id uuid not null references cwems.programme_cohorts(id),
  distribution_date date not null,
  package text not null default 'Food package',
  notes text,
  recorded_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create or replace function cwems.food_before() returns trigger language plpgsql security definer set search_path = cwems as $$
begin
  if tg_op='INSERT' then
    if new.distribution_date > current_date then raise exception 'Distribution date cannot be in the future'; end if;
    if not cwems.is_enrolled(new.beneficiary_id, new.cohort_id) then raise exception 'Widow is not enrolled in this cohort'; end if;
    new.recorded_by := auth.uid(); return new;
  end if;
  raise exception 'This record cannot be changed or deleted';
end $$;
drop trigger if exists trg_food_before on cwems.food_distributions;
create trigger trg_food_before before insert or update or delete on cwems.food_distributions for each row execute function cwems.food_before();

do $$ declare t text; begin
  foreach t in array array['training_sessions','training_attendance','welfare_payments','food_distributions'] loop
    execute format('drop trigger if exists trg_audit_%1$s on cwems.%1$s', t);
    execute format('create trigger trg_audit_%1$s after insert or update or delete on cwems.%1$s for each row execute function cwems.audit_trigger()', t);
    execute format('alter table cwems.%I enable row level security', t);
  end loop; end $$;

drop policy if exists p_ts_r on cwems.training_sessions; create policy p_ts_r on cwems.training_sessions for select to authenticated using (cwems.has_permission('beneficiary.view_all'));
drop policy if exists p_ts_w on cwems.training_sessions; create policy p_ts_w on cwems.training_sessions for all to authenticated using (cwems.has_permission('training.manage')) with check (cwems.has_permission('training.manage'));
drop policy if exists p_ta_r on cwems.training_attendance; create policy p_ta_r on cwems.training_attendance for select to authenticated using (cwems.has_permission('beneficiary.view_all'));
drop policy if exists p_ta_w on cwems.training_attendance; create policy p_ta_w on cwems.training_attendance for all to authenticated using (cwems.has_permission('training.manage')) with check (cwems.has_permission('training.manage'));
drop policy if exists p_wp_r on cwems.welfare_payments; create policy p_wp_r on cwems.welfare_payments for select to authenticated using (cwems.has_permission('beneficiary.view_all'));
drop policy if exists p_wp_i on cwems.welfare_payments; create policy p_wp_i on cwems.welfare_payments for insert to authenticated with check (cwems.has_permission('finance.record'));
drop policy if exists p_wp_u on cwems.welfare_payments; create policy p_wp_u on cwems.welfare_payments for update to authenticated using (cwems.has_permission('finance.approve')) with check (cwems.has_permission('finance.approve'));
drop policy if exists p_fd_r on cwems.food_distributions; create policy p_fd_r on cwems.food_distributions for select to authenticated using (cwems.has_permission('beneficiary.view_all'));
drop policy if exists p_fd_i on cwems.food_distributions; create policy p_fd_i on cwems.food_distributions for insert to authenticated with check (cwems.has_permission('food.record'));

grant select, insert, update, delete on all tables in schema cwems to authenticated;
grant usage on all sequences in schema cwems to authenticated;
grant execute on function cwems.request_enrolment(uuid,uuid), cwems.decide_enrolment(uuid,boolean,text), cwems.is_enrolled(uuid,uuid) to authenticated;

-- After running: Supabase > Settings > Data API > expose tables training_sessions, training_attendance,
-- welfare_payments, food_distributions and functions request_enrolment, decide_enrolment; then run:
notify pgrst, 'reload schema';
