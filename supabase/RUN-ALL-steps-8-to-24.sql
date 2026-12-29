-- RUN-ALL: steps 8 to 24 in one go (every step is safe to run again). Step 11a must already have been run on its own first.
-- (a) Director adds people and decides what each person can do and see.
-- (b) Accounts: financial records and budgets.

insert into cwems.permissions(code, description) values
 ('finance.view','See financial records and budgets'),
 ('budget.manage','Create and change budgets')
on conflict do nothing;
insert into cwems.role_permissions(role, permission) values
 ('founder','finance.view'),('co_founder','finance.view'),('accounts_officer','finance.view'),('accounts_officer','budget.manage')
on conflict do nothing;
insert into cwems.role_permissions(role, permission) select 'project_director', code from cwems.permissions on conflict do nothing;

-- Reference lists readable by signed-in users
alter table cwems.permissions enable row level security;
alter table cwems.role_permissions enable row level security;
drop policy if exists p_perm_read on cwems.permissions; create policy p_perm_read on cwems.permissions for select to authenticated using (true);
drop policy if exists p_rperm_read on cwems.role_permissions; create policy p_rperm_read on cwems.role_permissions for select to authenticated using (true);

-- Per-person overrides of the role's default rights
create table if not exists cwems.user_permissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  permission text not null references cwems.permissions(code) on delete cascade,
  allowed boolean not null,
  set_by uuid references auth.users(id),
  set_at timestamptz not null default now(),
  unique (user_id, permission)
);
alter table cwems.user_permissions enable row level security;
drop policy if exists p_uperm_read on cwems.user_permissions;
create policy p_uperm_read on cwems.user_permissions for select to authenticated using (user_id = auth.uid() or cwems.has_permission('users.manage'));
drop trigger if exists trg_audit_user_permissions on cwems.user_permissions;
create trigger trg_audit_user_permissions after insert or update or delete on cwems.user_permissions for each row execute function cwems.audit_trigger();

create or replace function cwems.has_permission(p text) returns boolean
language sql stable security definer set search_path = cwems as $$
  select exists (select 1 from cwems.profiles pr where pr.id = auth.uid() and pr.is_active)
    and coalesce(
      (select up.allowed from cwems.user_permissions up where up.user_id = auth.uid() and up.permission = p),
      exists (select 1 from cwems.profiles pr join cwems.role_permissions rp on rp.role = pr.role where pr.id = auth.uid() and rp.permission = p))
$$;

create or replace function cwems.my_permissions() returns text[]
language sql stable security definer set search_path = cwems as $$
  select coalesce(array_agg(code order by code), '{}') from cwems.permissions where cwems.has_permission(code) $$;

-- The permissions a person's ROLE gives (before overrides), used by the access screen
create or replace function cwems.role_default_permissions(p_user uuid) returns text[]
language plpgsql stable security definer set search_path = cwems as $$
begin
  if not cwems.has_permission('users.manage') then raise exception 'Not permitted' using errcode='42501'; end if;
  return coalesce((select array_agg(rp.permission) from cwems.profiles pr join cwems.role_permissions rp on rp.role = pr.role where pr.id = p_user), '{}');
end $$;

-- Set exactly which rights a person has. Anything equal to the role default is stored as "no override".
create or replace function cwems.set_user_permissions(p_user uuid, p_allow text[]) returns void
language plpgsql security definer set search_path = cwems as $$
declare c record; v_default boolean; v_want boolean; v_role cwems.app_role;
begin
  if not cwems.has_permission('users.manage') then raise exception 'Not permitted' using errcode='42501'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own access'; end if;
  if exists (select 1 from cwems.profiles where id=p_user and role='project_director') then raise exception 'The Project Director always keeps full rights'; end if;
  select role into v_role from cwems.profiles where id = p_user;
  if v_role is null then raise exception 'That person has no role yet. Give them a role first.'; end if;
  if v_role = 'system_admin' and not cwems.has_permission('admin.manage') then raise exception 'Only the Project Director or an Administrator can change an Administrator'; end if;
  for c in select code from cwems.permissions loop
    v_want := c.code = any(coalesce(p_allow, '{}'));
    v_default := exists (select 1 from cwems.role_permissions where role = v_role and permission = c.code);
    if c.code in ('users.manage','admin.manage') and v_want is distinct from v_default and not cwems.has_permission('admin.manage') then
      raise exception 'Only the Project Director or an Administrator can change who manages staff'; end if;
    if v_want = v_default then
      delete from cwems.user_permissions where user_id = p_user and permission = c.code;
    else
      insert into cwems.user_permissions(user_id, permission, allowed, set_by) values (p_user, c.code, v_want, auth.uid())
      on conflict (user_id, permission) do update set allowed = excluded.allowed, set_by = excluded.set_by, set_at = now();
    end if;
  end loop;
end $$;

-- Invitations: the Director adds a person before they have an account
create table if not exists cwems.staff_invites (
  email text primary key,
  full_name text not null,
  role cwems.app_role not null,
  invited_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  claimed_at timestamptz
);
alter table cwems.staff_invites enable row level security;
drop policy if exists p_invite_read on cwems.staff_invites;
create policy p_invite_read on cwems.staff_invites for select to authenticated using (cwems.has_permission('users.manage'));

create or replace function cwems.invite_staff(p_email text, p_full_name text, p_role cwems.app_role) returns text
language plpgsql security definer set search_path = cwems as $$
declare v_email text := lower(btrim(p_email));
begin
  if not cwems.has_permission('users.manage') then raise exception 'Not permitted' using errcode='42501'; end if;
  if coalesce(btrim(p_full_name),'')='' or v_email = '' then raise exception 'Name and email are required'; end if;
  if p_role = 'system_admin' and not cwems.has_permission('admin.manage') then raise exception 'Only the Project Director or an Administrator can add an Administrator'; end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then
    perform cwems.grant_role(v_email, p_full_name, p_role);
    return 'active';
  end if;
  insert into cwems.staff_invites(email, full_name, role, invited_by) values (v_email, btrim(p_full_name), p_role, auth.uid())
  on conflict (email) do update set full_name = excluded.full_name, role = excluded.role, invited_by = excluded.invited_by, claimed_at = null;
  return 'invited';
end $$;

create or replace function cwems.claim_invite() returns boolean
language plpgsql security definer set search_path = cwems as $$
declare v_email text; i cwems.staff_invites;
begin
  if auth.uid() is null then return false; end if;
  if exists (select 1 from cwems.profiles where id = auth.uid()) then return true; end if;
  select lower(email) into v_email from auth.users where id = auth.uid();
  select * into i from cwems.staff_invites where email = v_email and claimed_at is null;
  if i.email is null then return false; end if;
  insert into cwems.profiles(id, full_name, email, role) values (auth.uid(), i.full_name, v_email, i.role) on conflict (id) do nothing;
  update cwems.staff_invites set claimed_at = now() where email = v_email;
  return true;
end $$;

-- ===== Accounts =====
create table if not exists cwems.budgets (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid references cwems.programme_cohorts(id),
  category text not null check (btrim(category)<>''),
  amount_zmw numeric(14,2) not null check (amount_zmw >= 0),
  notes text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists uq_budget_line on cwems.budgets(coalesce(cohort_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(category));

create table if not exists cwems.finance_transactions (
  id uuid primary key default gen_random_uuid(),
  txn_date date not null default current_date check (txn_date <= current_date),
  kind text not null check (kind in ('income','expense')),
  category text not null check (btrim(category)<>''),
  description text not null check (btrim(description)<>''),
  amount_zmw numeric(14,2) not null check (amount_zmw > 0),
  cohort_id uuid references cwems.programme_cohorts(id),
  counterparty text,
  reference text,
  status text not null default 'recorded' check (status in ('recorded','approved','reversed')),
  recorded_by uuid references auth.users(id) default auth.uid(),
  approved_by uuid references auth.users(id),
  reversal_reason text,
  created_at timestamptz not null default now(),
  constraint fin_approver_not_recorder check (approved_by is null or approved_by is distinct from recorded_by)
);
create or replace function cwems.fin_before() returns trigger language plpgsql security definer set search_path = cwems as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'recorded'; new.approved_by := null; new.recorded_by := auth.uid(); new.reversal_reason := null; return new;
  end if;
  if (new.txn_date,new.kind,new.category,new.description,new.amount_zmw,new.cohort_id,new.recorded_by) is distinct from
     (old.txn_date,old.kind,old.category,old.description,old.amount_zmw,old.cohort_id,old.recorded_by)
    then raise exception 'Financial details cannot be changed. Reverse the entry and record a new one.'; end if;
  if old.status = 'reversed' then raise exception 'Reversed entries cannot be changed'; end if;
  if new.status = 'approved' then
    if old.status <> 'recorded' then raise exception 'Only a recorded entry can be approved'; end if;
    new.approved_by := auth.uid();
    if new.approved_by = old.recorded_by then raise exception 'You cannot approve an entry you recorded'; end if;
  elsif new.status = 'reversed' then
    if coalesce(btrim(new.reversal_reason),'') = '' then raise exception 'A reason is required to reverse an entry'; end if;
  else raise exception 'Invalid status change'; end if;
  return new;
end $$;
drop trigger if exists trg_fin_before on cwems.finance_transactions;
create trigger trg_fin_before before insert or update on cwems.finance_transactions for each row execute function cwems.fin_before();
drop trigger if exists trg_fin_nodel on cwems.finance_transactions;
create trigger trg_fin_nodel before delete on cwems.finance_transactions for each row execute function cwems.block_change();

do $$ declare t text; begin
  foreach t in array array['budgets','finance_transactions'] loop
    execute format('drop trigger if exists trg_audit_%1$s on cwems.%1$s', t);
    execute format('create trigger trg_audit_%1$s after insert or update or delete on cwems.%1$s for each row execute function cwems.audit_trigger()', t);
    execute format('alter table cwems.%I enable row level security', t);
  end loop; end $$;
drop policy if exists p_bud_r on cwems.budgets; create policy p_bud_r on cwems.budgets for select to authenticated using (cwems.has_permission('finance.view') or cwems.has_permission('budget.manage'));
drop policy if exists p_bud_w on cwems.budgets; create policy p_bud_w on cwems.budgets for all to authenticated using (cwems.has_permission('budget.manage')) with check (cwems.has_permission('budget.manage'));
drop policy if exists p_fin_r on cwems.finance_transactions; create policy p_fin_r on cwems.finance_transactions for select to authenticated using (cwems.has_permission('finance.view') or cwems.has_permission('finance.record'));
drop policy if exists p_fin_i on cwems.finance_transactions; create policy p_fin_i on cwems.finance_transactions for insert to authenticated with check (cwems.has_permission('finance.record'));
drop policy if exists p_fin_u on cwems.finance_transactions; create policy p_fin_u on cwems.finance_transactions for update to authenticated using (cwems.has_permission('finance.approve')) with check (cwems.has_permission('finance.approve'));

-- Accounts Officer sees money work only: no general widow records, no food records by default.
delete from cwems.role_permissions where role='accounts_officer' and permission in ('beneficiary.view_all','food.record');
-- Money screens may read welfare payments; the payment roster is a safe list for people who pay widows.
drop policy if exists p_wp_r on cwems.welfare_payments;
create policy p_wp_r on cwems.welfare_payments for select to authenticated using (
  cwems.has_permission('beneficiary.view_all') or cwems.has_permission('finance.view') or cwems.has_permission('finance.record'));
create or replace function cwems.payment_roster()
returns table(beneficiary_id uuid, beneficiary_no text, full_name text, cohort_id uuid, cohort_name text, monthly_support_zmw numeric)
language plpgsql stable security definer set search_path = cwems, public as $$
begin
  if not (cwems.has_permission('finance.record') or cwems.has_permission('finance.view') or cwems.has_permission('finance.approve')) then
    raise exception 'Not allowed';
  end if;
  return query select b.id, b.beneficiary_no::text, b.full_name::text, e.cohort_id, c.name::text, c.monthly_support_zmw
    from cwems.enrolments e join cwems.beneficiaries b on b.id=e.beneficiary_id join cwems.programme_cohorts c on c.id=e.cohort_id
    where e.status='approved' order by b.beneficiary_no;
end $$;
revoke all on function cwems.payment_roster() from public, anon;
grant execute on function cwems.payment_roster() to authenticated;

grant select, insert, update, delete on all tables in schema cwems to authenticated;
grant usage on all sequences in schema cwems to authenticated;
grant execute on function cwems.my_permissions(), cwems.role_default_permissions(uuid), cwems.set_user_permissions(uuid,text[]),
  cwems.invite_staff(text,text,cwems.app_role), cwems.claim_invite() to authenticated;
grant execute on function cwems.payment_roster() to authenticated;

-- After running: expose in Supabase > Data API: tables user_permissions, staff_invites, budgets, finance_transactions;
-- functions payment_roster, my_permissions, role_default_permissions, set_user_permissions, invite_staff, claim_invite. Then:

-- STEP 9: the Project Director may approve requests the Director made (enrolment, graduation, business plans, testimonials).
-- Everyone else still cannot approve their own requests. Payments and money entries keep recorder <> approver.
-- Self-approvals by the Director are written to the audit log through the normal row audit.


-- The enrolment table itself also refused self-approval. Replace that fixed rule with one that lets the Project Director through.
alter table cwems.enrolments drop constraint if exists approver_not_requester;
create or replace function cwems.enrol_self_check() returns trigger language plpgsql security definer set search_path = cwems as $$
begin
  if new.approved_by is not null and new.approved_by is not distinct from new.requested_by
     and cwems.current_role_name() is distinct from 'project_director' then
    raise exception 'approver_not_requester: you cannot approve your own request';
  end if;
  return new;
end $$;
drop trigger if exists trg_enrol_self_check on cwems.enrolments;
create trigger trg_enrol_self_check before insert or update on cwems.enrolments for each row execute function cwems.enrol_self_check();

create or replace function cwems.decide_enrolment(p_id uuid, p_approve boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = cwems as $$
declare e cwems.enrolments; c cwems.programme_cohorts;
begin
  if not cwems.has_permission('enrolment.approve') then raise exception 'Not permitted' using errcode='42501'; end if;
  select * into e from cwems.enrolments where id=p_id for update;
  if e.id is null or e.status <> 'requested' then raise exception 'Request not found or already decided'; end if;
  if e.requested_by is not distinct from auth.uid() and cwems.current_role_name() is distinct from 'project_director' then raise exception 'You cannot decide your own request'; end if;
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

create or replace function cwems.decide_business_plan(p_id uuid, p_approve boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = cwems as $$
declare p cwems.business_plans;
begin
  if not cwems.has_permission('business.approve') then raise exception 'Not permitted' using errcode='42501'; end if;
  select * into p from cwems.business_plans where id=p_id for update;
  if p.id is null or p.status<>'submitted' then raise exception 'Plan not found or already decided'; end if;
  if p.created_by is not distinct from auth.uid() and cwems.current_role_name() is distinct from 'project_director' then raise exception 'You cannot decide your own plan'; end if;
  if not p_approve and coalesce(btrim(p_reason),'')='' then raise exception 'A reason is required to reject'; end if;
  perform set_config('cwems.plan_rpc','on',true);
  update cwems.business_plans set status=case when p_approve then 'approved' else 'rejected' end, decided_by=auth.uid(), decision_reason=nullif(btrim(coalesce(p_reason,'')),'') where id=p_id;
end $$;

create or replace function cwems.decide_graduation(p_id uuid, p_approve boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = cwems as $$
declare g cwems.graduations;
begin
  if not cwems.has_permission('graduation.approve') then raise exception 'Not permitted' using errcode='42501'; end if;
  select * into g from cwems.graduations where id=p_id for update;
  if g.id is null or g.status<>'requested' then raise exception 'Request not found or already decided'; end if;
  if g.requested_by is not distinct from auth.uid() and cwems.current_role_name() is distinct from 'project_director' then raise exception 'You cannot decide your own request'; end if;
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

create or replace function cwems.testimonial_before() returns trigger language plpgsql security definer set search_path = cwems as $$
begin
  if tg_op='INSERT' then
    if new.consent_public and not exists(select 1 from cwems.consent_records where beneficiary_id=new.beneficiary_id and consent_type='testimonial_public' and granted) then
      raise exception 'The widow has not given consent for public testimonials'; end if;
    new.status:='draft'; new.approved_by:=null; new.created_by:=auth.uid(); return new;
  end if;
  if new.status='approved' and old.status<>'approved' then
    if not cwems.has_permission('report.approve') then raise exception 'Only the Project Director can approve a testimonial'; end if;
    if old.created_by is not distinct from auth.uid() and cwems.current_role_name() is distinct from 'project_director' then raise exception 'You cannot approve your own testimonial'; end if;
    new.approved_by:=auth.uid();
  end if;
  if new.story is distinct from old.story or new.beneficiary_id is distinct from old.beneficiary_id then raise exception 'The story cannot be edited after saving'; end if;
  return new;
end $$;



-- STEP 10: full registration form (personal, education, business, farming, livestock, programmes)
create table if not exists cwems.beneficiary_profiles (
  beneficiary_id uuid primary key references cwems.beneficiaries(id),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists cwems.beneficiary_programmes (
  id uuid primary key default gen_random_uuid(),
  beneficiary_id uuid not null references cwems.beneficiaries(id),
  programme text not null check (programme in ('Entrepreneurship','Farming','Livestock Farming','Tailoring')),
  selected_at timestamptz not null default now(),
  unique (beneficiary_id, programme)
);
alter table cwems.beneficiary_profiles enable row level security;
alter table cwems.beneficiary_programmes enable row level security;
-- Readable by exactly the people who may read the widow (the sub-select is itself protected by RLS).
drop policy if exists p_bp_read on cwems.beneficiary_profiles;
create policy p_bp_read on cwems.beneficiary_profiles for select to authenticated using (exists (select 1 from cwems.beneficiaries b where b.id = beneficiary_id));
drop policy if exists p_bprog_read on cwems.beneficiary_programmes;
create policy p_bprog_read on cwems.beneficiary_programmes for select to authenticated using (exists (select 1 from cwems.beneficiaries b where b.id = beneficiary_id));
drop trigger if exists trg_audit_beneficiary_profiles on cwems.beneficiary_profiles;
create trigger trg_audit_beneficiary_profiles after insert or update or delete on cwems.beneficiary_profiles for each row execute function cwems.audit_trigger();
drop trigger if exists trg_audit_beneficiary_programmes on cwems.beneficiary_programmes;
create trigger trg_audit_beneficiary_programmes after insert or update or delete on cwems.beneficiary_programmes for each row execute function cwems.audit_trigger();
revoke all on cwems.beneficiary_profiles, cwems.beneficiary_programmes from anon;
grant select on cwems.beneficiary_profiles, cwems.beneficiary_programmes to authenticated;

-- One call, one transaction: widow + NRC + household + the long form + each chosen programme.
create or replace function cwems.register_full(p jsonb, p_data jsonb, p_programmes text[]) returns jsonb
language plpgsql security definer set search_path = cwems as $$
declare r jsonb; v_id uuid; pr text;
begin
  r := cwems.register_beneficiary(p);          -- checks permission, NRC format and duplicates
  v_id := (r->>'id')::uuid;
  insert into cwems.beneficiary_profiles(beneficiary_id, data) values (v_id, coalesce(p_data,'{}'::jsonb));
  foreach pr in array coalesce(p_programmes, '{}'::text[]) loop
    insert into cwems.beneficiary_programmes(beneficiary_id, programme) values (v_id, pr) on conflict do nothing;
  end loop;
  return r;
end $$;
revoke all on function cwems.register_full(jsonb, jsonb, text[]) from public, anon;
grant execute on function cwems.register_full(jsonb, jsonb, text[]) to authenticated;
-- After running: Settings > Data API: expose tables beneficiary_profiles, beneficiary_programmes and function register_full, then:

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

-- STEP 12: only emails registered by the Director can create an account or sign in.
-- A sign-up is refused unless the email is already a staff member or was added with "Register staff member".
create or replace function cwems.block_unregistered_signup() returns trigger
language plpgsql security definer set search_path = cwems, public as $$
begin
  if exists (select 1 from cwems.profiles where lower(email) = lower(new.email))
     or exists (select 1 from cwems.staff_invites where lower(email) = lower(new.email) and claimed_at is null) then
    return new;
  end if;
  raise exception 'This email is not registered with Cornerstone Widows Ministry. Ask the Director to register it first.';
end $$;
drop trigger if exists trg_block_unregistered_signup on auth.users;
create trigger trg_block_unregistered_signup before insert on auth.users for each row execute function cwems.block_unregistered_signup();

-- STEP 13: Edit and Delete as REQUESTS. The record stays unchanged until the Director approves.
-- Also: new registrations must use the CWM email format (firstnamecwm26@gmail.com).
insert into cwems.permissions(code, description) values ('changes.approve','Approve or reject requests to edit or delete records') on conflict (code) do nothing;
insert into cwems.role_permissions(role, permission) select 'project_director', code from cwems.permissions on conflict do nothing;

create table if not exists cwems.change_requests (
  id uuid primary key default gen_random_uuid(),
  table_name text not null check (table_name in ('beneficiaries','mobilisation_contacts','follow_ups','budgets')),
  record_id uuid not null,
  record_label text,
  action text not null check (action in ('edit','delete')),
  new_values jsonb not null default '{}'::jsonb,
  old_values jsonb not null default '{}'::jsonb,
  reason text not null check (btrim(reason) <> ''),
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  requested_by uuid not null default auth.uid() references auth.users(id),
  requested_at timestamptz not null default now(),
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  decision_reason text
);
create unique index if not exists uq_change_open on cwems.change_requests(table_name, record_id) where status = 'pending';
alter table cwems.change_requests enable row level security;
drop policy if exists p_chg_r on cwems.change_requests;
create policy p_chg_r on cwems.change_requests for select to authenticated using (requested_by = auth.uid() or cwems.has_permission('changes.approve'));
drop trigger if exists trg_audit_change_requests on cwems.change_requests;
create trigger trg_audit_change_requests after insert or update or delete on cwems.change_requests for each row execute function cwems.audit_trigger();
drop trigger if exists trg_change_nodel on cwems.change_requests;
create trigger trg_change_nodel before delete on cwems.change_requests for each row execute function cwems.block_change();
revoke all on cwems.change_requests from anon; grant select on cwems.change_requests to authenticated;

-- which columns may be edited, per table (anything else is refused)
create or replace function cwems.change_columns(p_table text) returns text[] language sql immutable as $$
  select case p_table
    when 'beneficiaries' then array['full_name','date_of_birth','approx_age','phone','alt_contact','province','district','community','number_of_children','number_of_dependants','education_background','employment_status','income_sources','existing_business','skills','business_interests']
    when 'mobilisation_contacts' then array['full_name','phone','community','district','source','notes','status']
    when 'follow_ups' then array['business_running','monthly_income_zmw','challenges','action_needed']
    when 'budgets' then array['amount_zmw','notes']
    else array[]::text[] end $$;
create or replace function cwems.change_perms(p_table text) returns text[] language sql immutable as $$
  select case p_table
    when 'beneficiaries' then array['beneficiary.update']
    when 'mobilisation_contacts' then array['beneficiary.register']
    when 'follow_ups' then array['me.manage','business.manage']
    when 'budgets' then array['budget.manage']
    else array[]::text[] end $$;

create or replace function cwems.request_change(p_table text, p_id uuid, p_action text, p_changes jsonb, p_reason text, p_label text) returns uuid
language plpgsql security definer set search_path = cwems, public as $$
declare k text; v_old jsonb; v_id uuid; ok boolean := false; pm text; cols text[] := cwems.change_columns(p_table);
begin
  foreach pm in array cwems.change_perms(p_table) loop if cwems.has_permission(pm) then ok := true; end if; end loop;
  if not ok then raise exception 'Not permitted to change this kind of record' using errcode='42501'; end if;
  if coalesce(btrim(p_reason),'') = '' then raise exception 'Please give a reason'; end if;
  if p_action not in ('edit','delete') then raise exception 'Unknown action'; end if;
  if p_action = 'edit' then
    if p_changes is null or p_changes = '{}'::jsonb then raise exception 'Nothing was changed'; end if;
    for k in select jsonb_object_keys(p_changes) loop
      if not (k = any(cols)) then raise exception 'Field % cannot be changed here', k; end if;
    end loop;
  else p_changes := '{}'::jsonb; end if;
  execute format('select to_jsonb(t) from cwems.%I t where id = $1', p_table) into v_old using p_id;
  if v_old is null then raise exception 'Record not found'; end if;
  if exists (select 1 from cwems.change_requests where table_name = p_table and record_id = p_id and status = 'pending') then
    raise exception 'A change for this record is already waiting for the Director';
  end if;
  insert into cwems.change_requests(table_name, record_id, record_label, action, new_values, old_values, reason)
  values (p_table, p_id, left(p_label, 200), p_action, p_changes,
          case when p_action = 'edit' then (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(v_old) e where e.key in (select jsonb_object_keys(p_changes))) else '{}'::jsonb end,
          btrim(p_reason))
  returning id into v_id;
  return v_id;
end $$;

create or replace function cwems.decide_change(p_id uuid, p_approve boolean, p_reason text) returns void
language plpgsql security definer set search_path = cwems, public as $$
declare r cwems.change_requests; sets text;
begin
  if not cwems.has_permission('changes.approve') then raise exception 'Not permitted' using errcode='42501'; end if;
  select * into r from cwems.change_requests where id = p_id for update;
  if not found or r.status <> 'pending' then raise exception 'This request is no longer waiting'; end if;
  if r.requested_by is not distinct from auth.uid() and cwems.current_role_name() is distinct from 'project_director' then
    raise exception 'You cannot approve your own request';
  end if;
  if not p_approve then
    if coalesce(btrim(p_reason),'') = '' then raise exception 'A reason is required to reject'; end if;
    update cwems.change_requests set status='rejected', decided_by=auth.uid(), decided_at=now(), decision_reason=btrim(p_reason) where id = p_id;
    return;
  end if;
  perform set_config('cwems.reason', 'Approved change request: ' || r.reason, true);
  if r.action = 'edit' then
    select string_agg(format('%I = n.%I', k, k), ', ') into sets from jsonb_object_keys(r.new_values) k;
    execute format('update cwems.%I t set %s from (select (jsonb_populate_record(null::cwems.%I, $1)).*) n where t.id = $2', r.table_name, sets, r.table_name) using r.new_values, r.record_id;
  elsif r.table_name = 'beneficiaries' then
    update cwems.beneficiaries set is_archived = true where id = r.record_id;      -- "delete" keeps the history: the widow is archived
  else
    execute format('delete from cwems.%I where id = $1', r.table_name) using r.record_id;
  end if;
  update cwems.change_requests set status='approved', decided_by=auth.uid(), decided_at=now(), decision_reason=nullif(btrim(coalesce(p_reason,'')),'') where id = p_id;
end $$;

create or replace function cwems.cancel_change(p_id uuid) returns void
language plpgsql security definer set search_path = cwems, public as $$
begin
  update cwems.change_requests set status='cancelled', decided_by=auth.uid(), decided_at=now()
  where id = p_id and status='pending' and requested_by = auth.uid();
  if not found then raise exception 'Only your own waiting request can be cancelled'; end if;
end $$;
revoke all on function cwems.request_change(text,uuid,text,jsonb,text,text), cwems.decide_change(uuid,boolean,text), cwems.cancel_change(uuid) from public, anon;
grant execute on function cwems.request_change(text,uuid,text,jsonb,text,text), cwems.decide_change(uuid,boolean,text), cwems.cancel_change(uuid) to authenticated;

-- New staff registrations must use firstnamecwm26@gmail.com (people who already have an account are not affected).
create or replace function cwems.invite_staff(p_email text, p_full_name text, p_role cwems.app_role) returns text
language plpgsql security definer set search_path = cwems as $$
declare v_email text := lower(btrim(p_email));
begin
  if not cwems.has_permission('users.manage') then raise exception 'Not permitted' using errcode='42501'; end if;
  if coalesce(btrim(p_full_name),'')='' or v_email = '' then raise exception 'Name and email are required'; end if;
  if p_role = 'system_admin' and not cwems.has_permission('admin.manage') then raise exception 'Only the Project Director or an Administrator can add an Administrator'; end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then
    perform cwems.grant_role(v_email, p_full_name, p_role);
    return 'active';
  end if;
  if v_email !~ '^[a-z]+cwm26@gmail\.com$' then raise exception 'Use the CWM email format: firstnamecwm26@gmail.com (for example marycwm26@gmail.com)'; end if;
  insert into cwems.staff_invites(email, full_name, role, invited_by) values (v_email, btrim(p_full_name), p_role, auth.uid())
  on conflict (email) do update set full_name = excluded.full_name, role = excluded.role, invited_by = excluded.invited_by, claimed_at = null;
  return 'invited';
end $$;
-- After running: Settings > Data API: expose table change_requests and functions request_change, decide_change, cancel_change; then reload the schema.

-- STEP 14: remove a person who has stopped working, or cancel an invitation that was never used.
-- Their name stays on records they created (history is kept); they can no longer sign in or see anything.
alter table cwems.profiles add column if not exists removed_at timestamptz;
alter table cwems.profiles add column if not exists removed_reason text;

create or replace function cwems.remove_staff(p_user uuid, p_reason text) returns void
language plpgsql security definer set search_path = cwems, public as $$
declare t cwems.profiles;
begin
  if not cwems.has_permission('users.manage') then raise exception 'Not permitted' using errcode='42501'; end if;
  if p_user = auth.uid() then raise exception 'You cannot remove yourself'; end if;
  if coalesce(btrim(p_reason),'') = '' then raise exception 'Please give a reason'; end if;
  select * into t from cwems.profiles where id = p_user;
  if not found then raise exception 'Person not found'; end if;
  if t.role = 'project_director' then raise exception 'The Project Director cannot be removed'; end if;
  if t.role = 'system_admin' and not cwems.has_permission('admin.manage') then raise exception 'Only the Project Director or an Administrator can remove an Administrator'; end if;
  update cwems.profiles set is_active = false, removed_at = now(), removed_reason = btrim(p_reason) where id = p_user;
  delete from cwems.staff_invites where lower(email) = lower(t.email);
end $$;

create or replace function cwems.cancel_invite(p_email text) returns void
language plpgsql security definer set search_path = cwems, public as $$
begin
  if not cwems.has_permission('users.manage') then raise exception 'Not permitted' using errcode='42501'; end if;
  delete from cwems.staff_invites where lower(email) = lower(btrim(p_email)) and claimed_at is null;
  if not found then raise exception 'That invitation was not found or was already used'; end if;
end $$;
revoke all on function cwems.remove_staff(uuid,text), cwems.cancel_invite(text) from public, anon;
grant execute on function cwems.remove_staff(uuid,text), cwems.cancel_invite(text) to authenticated;
-- After running: Settings > Data API: expose functions remove_staff and cancel_invite; then reload the schema.

-- STEP 15: who is online (green dot, seen by the Director). "Online" = has CWEMS open and signed in.
create table if not exists cwems.presence (user_id uuid primary key references auth.users(id), last_seen_at timestamptz not null default now());
alter table cwems.presence enable row level security;
drop policy if exists p_presence_r on cwems.presence;
create policy p_presence_r on cwems.presence for select to authenticated using (user_id = auth.uid() or cwems.has_permission('users.manage'));
revoke all on cwems.presence from anon; grant select on cwems.presence to authenticated;
create or replace function cwems.touch_presence() returns void
language plpgsql security definer set search_path = cwems, public as $$
begin
  if auth.uid() is null then return; end if;
  if not exists (select 1 from cwems.profiles where id = auth.uid() and is_active) then return; end if;
  insert into cwems.presence(user_id, last_seen_at) values (auth.uid(), now())
  on conflict (user_id) do update set last_seen_at = now() where cwems.presence.last_seen_at < now() - interval '30 seconds';
end $$;
revoke all on function cwems.touch_presence() from public, anon; grant execute on function cwems.touch_presence() to authenticated;
-- After running: Settings > Data API: expose table presence and function touch_presence; then reload the schema.

-- STEP 16: (1) no approval to enrol a registered widow: she is enrolled at once.  (2) any email the Director registers may be used.
create or replace function cwems.enrol_self_check() returns trigger language plpgsql security definer set search_path = cwems as $$
begin
  if new.approved_by is not null and new.approved_by is not distinct from new.requested_by
     and coalesce(current_setting('cwems.direct_enrol', true), '') <> '1'
     and cwems.current_role_name() is distinct from 'project_director' then
    raise exception 'approver_not_requester: you cannot approve your own request';
  end if;
  return new;
end $$;

-- Same name as before so everything that calls it keeps working: it now enrols immediately.
create or replace function cwems.request_enrolment(p_beneficiary uuid, p_cohort uuid) returns uuid
language plpgsql security definer set search_path = cwems as $$
declare v_status text; v_cap int; v_n int; v_id uuid; c cwems.programme_cohorts;
begin
  if not cwems.has_permission('enrolment.request') then raise exception 'Not permitted' using errcode='42501'; end if;
  select status into v_status from cwems.beneficiaries where id=p_beneficiary;
  if v_status is null then raise exception 'Widow not found'; end if;
  if exists(select 1 from cwems.enrolments where beneficiary_id=p_beneficiary and status in ('requested','approved')) then
    raise exception 'ALREADY_ENROLLED: this widow is already enrolled'; end if;
  if v_status <> 'registered' then raise exception 'Only a registered widow can be enrolled'; end if;
  select * into c from cwems.programme_cohorts where id=p_cohort;
  if c.id is null then raise exception 'Cohort not found'; end if;
  select count(*) into v_n from cwems.enrolments where cohort_id=p_cohort and status in ('requested','approved');
  if v_n >= c.target_beneficiaries then raise exception 'COHORT_FULL: this cohort already has % widows', c.target_beneficiaries; end if;
  perform set_config('cwems.direct_enrol','1',true);
  insert into cwems.enrolments(beneficiary_id,cohort_id,status,requested_by,approved_by,enrolment_date,programme_start,programme_end)
  values (p_beneficiary,p_cohort,'approved',auth.uid(),auth.uid(),current_date,c.start_date,
          (c.start_date + make_interval(months => c.duration_months + c.extension_months) - interval '1 day')::date)
  returning id into v_id;
  perform set_config('cwems.reason','Enrolled on registration',true);
  update cwems.beneficiaries set status='enrolled' where id=p_beneficiary;
  return v_id;
end $$;

-- Any email is allowed, as long as the Director registered it.
create or replace function cwems.invite_staff(p_email text, p_full_name text, p_role cwems.app_role) returns text
language plpgsql security definer set search_path = cwems as $$
declare v_email text := lower(btrim(p_email));
begin
  if not cwems.has_permission('users.manage') then raise exception 'Not permitted' using errcode='42501'; end if;
  if coalesce(btrim(p_full_name),'')='' or v_email = '' then raise exception 'Name and email are required'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+$' then raise exception 'That does not look like an email address'; end if;
  if p_role = 'system_admin' and not cwems.has_permission('admin.manage') then raise exception 'Only the Project Director or an Administrator can add an Administrator'; end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then
    perform cwems.grant_role(v_email, p_full_name, p_role);
    return 'active';
  end if;
  insert into cwems.staff_invites(email, full_name, role, invited_by) values (v_email, btrim(p_full_name), p_role, auth.uid())
  on conflict (email) do update set full_name = excluded.full_name, role = excluded.role, invited_by = excluded.invited_by, claimed_at = null;
  return 'invited';
end $$;

-- STEP 17: Messages (chat). Send a message, picture or file to one person, or to everyone.
create table if not exists cwems.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null default auth.uid() references auth.users(id),
  recipient_id uuid references auth.users(id),            -- null = to everyone
  body text not null default '' check (char_length(body) <= 4000),
  attachments jsonb not null default '[]'::jsonb,         -- [{path,name,type,size}]
  created_at timestamptz not null default now(),
  check (btrim(body) <> '' or jsonb_array_length(attachments) > 0)
);
create index if not exists ix_messages_recipient on cwems.messages(recipient_id, created_at desc);
create index if not exists ix_messages_sender on cwems.messages(sender_id, created_at desc);
create table if not exists cwems.chat_state (user_id uuid primary key references auth.users(id), last_read_at timestamptz not null default 'epoch');
create table if not exists cwems.chat_reads (user_id uuid not null references auth.users(id), thread text not null, last_read_at timestamptz not null default now(), primary key (user_id, thread));
alter table cwems.messages enable row level security; alter table cwems.chat_state enable row level security; alter table cwems.chat_reads enable row level security;
create or replace function cwems.is_active_staff() returns boolean language sql stable security definer set search_path = cwems as $$
  select exists (select 1 from cwems.profiles where id = auth.uid() and is_active and role is not null) $$;
grant execute on function cwems.is_active_staff() to authenticated;
drop policy if exists p_msg_r on cwems.messages;
create policy p_msg_r on cwems.messages for select to authenticated using (cwems.is_active_staff() and (sender_id = auth.uid() or recipient_id = auth.uid() or recipient_id is null));
drop policy if exists p_reads_r on cwems.chat_reads;
create policy p_reads_r on cwems.chat_reads for select to authenticated using (user_id = auth.uid());
drop trigger if exists trg_msg_immutable on cwems.messages;
create trigger trg_msg_immutable before update or delete on cwems.messages for each row execute function cwems.block_change();
revoke all on cwems.messages, cwems.chat_state, cwems.chat_reads from anon; grant select on cwems.messages, cwems.chat_reads to authenticated;

create or replace function cwems.send_message(p_to uuid, p_body text, p_attachments jsonb default '[]'::jsonb) returns uuid
language plpgsql security definer set search_path = cwems, public as $$
declare a jsonb; v_id uuid;
begin
  if not cwems.is_active_staff() then raise exception 'Not permitted' using errcode='42501'; end if;
  p_attachments := coalesce(p_attachments, '[]'::jsonb);
  if jsonb_typeof(p_attachments) <> 'array' or jsonb_array_length(p_attachments) > 5 then raise exception 'You can attach up to 5 files'; end if;
  if coalesce(btrim(p_body),'') = '' and jsonb_array_length(p_attachments) = 0 then raise exception 'Write a message or attach a file'; end if;
  if p_to is not null then
    if p_to = auth.uid() then raise exception 'Choose someone else'; end if;
    if not exists (select 1 from cwems.profiles where id = p_to and is_active and role is not null) then raise exception 'That person is not an active staff member'; end if;
  end if;
  for a in select * from jsonb_array_elements(p_attachments) loop
    if (a->>'path') is null or split_part(a->>'path', '/', 1) <> auth.uid()::text then raise exception 'Invalid attachment'; end if;
  end loop;
  insert into cwems.messages(recipient_id, body, attachments) values (p_to, coalesce(btrim(p_body),''), p_attachments) returning id into v_id;
  return v_id;
end $$;
create or replace function cwems.mark_chat_read(p_thread text) returns void
language plpgsql security definer set search_path = cwems, public as $$
begin
  if auth.uid() is null then return; end if;
  insert into cwems.chat_reads(user_id, thread, last_read_at) values (auth.uid(), p_thread, now())
  on conflict (user_id, thread) do update set last_read_at = now();
end $$;
-- unread per thread: 'all' for everyone-messages, or the sender's id for private messages
create or replace function cwems.unread_counts() returns table(thread text, n int)
language sql stable security definer set search_path = cwems, public as $$
  select case when m.recipient_id is null then 'all' else m.sender_id::text end as thread, count(*)::int
  from cwems.messages m
  left join cwems.chat_reads r on r.user_id = auth.uid() and r.thread = case when m.recipient_id is null then 'all' else m.sender_id::text end
  where cwems.is_active_staff() and m.sender_id <> auth.uid() and (m.recipient_id is null or m.recipient_id = auth.uid())
    and m.created_at > coalesce(r.last_read_at, 'epoch')
  group by 1 $$;
-- the people one can write to (names only)
create or replace function cwems.chat_people() returns table(id uuid, full_name text, role text)
language sql stable security definer set search_path = cwems, public as $$
  select p.id, p.full_name, p.role::text from cwems.profiles p where cwems.is_active_staff() and p.is_active and p.role is not null order by p.full_name $$;
revoke all on function cwems.send_message(uuid,text,jsonb), cwems.mark_chat_read(text), cwems.unread_counts(), cwems.chat_people() from public, anon;
grant execute on function cwems.send_message(uuid,text,jsonb), cwems.mark_chat_read(text), cwems.unread_counts(), cwems.chat_people() to authenticated;

-- Files and pictures: a private storage bucket. People upload into their own folder; a file can be read only by someone who can read the message it belongs to.
do $$ begin
  if to_regclass('storage.objects') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('chat', 'chat', false, 10485760, array['image/jpeg','image/png','image/webp','image/gif','application/pdf','text/plain','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation'])
    on conflict (id) do update set public = false, file_size_limit = 10485760, allowed_mime_types = excluded.allowed_mime_types;
    drop policy if exists chat_upload on storage.objects;
    create policy chat_upload on storage.objects for insert to authenticated with check (bucket_id = 'chat' and cwems.is_active_staff() and (storage.foldername(name))[1] = auth.uid()::text);
    drop policy if exists chat_read on storage.objects;
    create policy chat_read on storage.objects for select to authenticated using (bucket_id = 'chat' and cwems.is_active_staff() and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (select 1 from cwems.messages m where m.attachments @> jsonb_build_array(jsonb_build_object('path', name)))));
  end if;
end $$;
-- After running: Settings > Data API: expose tables messages, chat_reads (chat_state is not needed) and functions send_message, mark_chat_read, unread_counts, chat_people, is_active_staff; then reload the schema.

-- STEP 18: Clear data (Project Director only). Clears test or old records, one group at a time or everything.
-- Never touches: staff accounts, positions, access rights, system settings, and the audit log (which also records every clearing).
create or replace function cwems.clear_groups() returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'widows',       array['module_records','record_counters','beneficiary_documents','registration_review','post_graduation_checks','graduations','testimonials','follow_ups','businesses','business_plans','assessments','training_assessments','training_attendance','food_distributions','welfare_payments','enrolments','consent_records','beneficiary_programmes','beneficiary_profiles','beneficiary_households','beneficiary_identifiers','beneficiaries','beneficiary_counters'],
    'mobilisation', array['mobilisation_contacts'],
    'enrolments',   array['enrolments'],
    'training',     array['training_assessments','training_attendance','training_sessions'],
    'welfare',      array['welfare_payments'],
    'food',         array['food_distributions'],
    'finance',      array['finance_transactions'],
    'budgets',      array['budgets'],
    'business',     array['businesses','business_plans'],
    'followups',    array['follow_ups'],
    'testimonials', array['testimonials'],
    'graduation',   array['post_graduation_checks','graduations'],
    'cohorts',      array['programme_cohorts'],
    'changes',      array['change_requests'],
    'messages',     array['messages','chat_reads','chat_state']) $$;

create or replace function cwems.clear_counts() returns jsonb
language plpgsql security definer set search_path = cwems, public as $$
declare g text; t text; r jsonb := '{}'; n bigint; tot bigint;
begin
  if not exists (select 1 from cwems.profiles where id = auth.uid() and is_active and role = 'project_director') then raise exception 'Only the Project Director can clear data' using errcode='42501'; end if;
  for g in select jsonb_object_keys(cwems.clear_groups()) loop
    tot := 0;
    for t in select jsonb_array_elements_text(cwems.clear_groups()->g) loop
      if t <> 'beneficiary_counters' and t <> 'chat_state' and to_regclass('cwems.'||t) is not null then execute format('select count(*) from cwems.%I', t) into n; tot := tot + n; end if;
    end loop;
    r := r || jsonb_build_object(g, tot);
  end loop;
  return r;
end $$;

create or replace function cwems.clear_data(p_scope text, p_confirm text) returns jsonb
language plpgsql security definer set search_path = cwems, public as $$
declare tabs text[]; t text; n bigint; cnt jsonb := '{}'; a text[] := '{}'; g text;
begin
  if not exists (select 1 from cwems.profiles where id = auth.uid() and is_active and role = 'project_director') then raise exception 'Only the Project Director can clear data' using errcode='42501'; end if;
  if p_scope = 'all' then
    if btrim(coalesce(p_confirm,'')) <> 'DELETE ALL DATA' then raise exception 'Type DELETE ALL DATA to confirm'; end if;
    for g in select jsonb_object_keys(cwems.clear_groups()) loop
      for t in select jsonb_array_elements_text(cwems.clear_groups()->g) loop if not (t = any(a)) and to_regclass('cwems.'||t) is not null then a := a || t; end if; end loop;
    end loop;
    foreach t in array a loop execute format('select count(*) from cwems.%I', t) into n; cnt := cnt || jsonb_build_object(t, n); end loop;
    execute 'truncate table ' || (select string_agg(format('cwems.%I', x), ', ') from unnest(a) x);
  else
    if not (cwems.clear_groups() ? p_scope) then raise exception 'Unknown group'; end if;
    if btrim(coalesce(p_confirm,'')) <> 'DELETE' then raise exception 'Type DELETE to confirm'; end if;
    select array(select x from jsonb_array_elements_text(cwems.clear_groups()->p_scope) x where to_regclass('cwems.'||x) is not null) into tabs;
    foreach t in array tabs loop execute format('alter table cwems.%I disable trigger user', t); end loop;
    begin
      foreach t in array tabs loop
        execute format('delete from cwems.%I', t); get diagnostics n = row_count; cnt := cnt || jsonb_build_object(t, n);
      end loop;
    exception when foreign_key_violation then
      raise exception 'Other records still depend on this data. Clear those first (or use Clear everything).';
    end;
    foreach t in array tabs loop execute format('alter table cwems.%I enable trigger user', t); end loop;
  end if;
  insert into cwems.audit_logs(user_id, action, table_name, record_id, new_value, reason)
  values (auth.uid(), 'CLEAR', p_scope, null, cnt, 'Data cleared by the Project Director');
  return cnt;
end $$;
revoke all on function cwems.clear_groups(), cwems.clear_counts(), cwems.clear_data(text,text) from public, anon;
grant execute on function cwems.clear_groups(), cwems.clear_counts(), cwems.clear_data(text,text) to authenticated;
-- After running: Settings > Data API: expose functions clear_counts, clear_data, clear_groups. Then run alone:

-- STEP 19: Beneficiary registration extras (additive only; nothing existing is changed or dropped).
-- Adds: documents (photo, NRC copy, forms), registration review block, and a safe profile update.
create table if not exists cwems.beneficiary_documents (
  id uuid primary key default gen_random_uuid(),
  beneficiary_id uuid not null references cwems.beneficiaries(id),
  kind text not null check (kind in ('photo','nrc','registration_form','consent_form','other')),
  path text not null unique, file_name text not null, mime_type text, size_bytes bigint,
  uploaded_by uuid default auth.uid() references auth.users(id), uploaded_at timestamptz not null default now());
create index if not exists ix_bdoc_ben on cwems.beneficiary_documents(beneficiary_id);
create table if not exists cwems.registration_review (
  beneficiary_id uuid primary key references cwems.beneficiaries(id),
  verified_by uuid references auth.users(id),
  approval_status text not null default 'pending' check (approval_status in ('pending','verified','approved','rejected')),
  approval_date date, remarks text, updated_at timestamptz not null default now());
alter table cwems.beneficiary_documents enable row level security; alter table cwems.registration_review enable row level security;
drop policy if exists p_bdoc_r on cwems.beneficiary_documents;
create policy p_bdoc_r on cwems.beneficiary_documents for select to authenticated using (exists (select 1 from cwems.beneficiaries b where b.id = beneficiary_id));
drop policy if exists p_rev_r on cwems.registration_review;
create policy p_rev_r on cwems.registration_review for select to authenticated using (exists (select 1 from cwems.beneficiaries b where b.id = beneficiary_id));
drop trigger if exists trg_audit_beneficiary_documents on cwems.beneficiary_documents;
create trigger trg_audit_beneficiary_documents after insert or update or delete on cwems.beneficiary_documents for each row execute function cwems.audit_trigger();
drop trigger if exists trg_audit_registration_review on cwems.registration_review;
create trigger trg_audit_registration_review after insert or update or delete on cwems.registration_review for each row execute function cwems.audit_trigger();
drop trigger if exists trg_bdoc_immutable on cwems.beneficiary_documents;
create trigger trg_bdoc_immutable before update or delete on cwems.beneficiary_documents for each row execute function cwems.block_change();
revoke all on cwems.beneficiary_documents, cwems.registration_review from anon;
grant select on cwems.beneficiary_documents, cwems.registration_review to authenticated;

create or replace function cwems.add_beneficiary_document(p_beneficiary uuid, p_kind text, p_path text, p_name text, p_type text, p_size bigint) returns uuid
language plpgsql security definer set search_path = cwems, public as $$
declare v uuid;
begin
  if not (cwems.has_permission('beneficiary.register') or cwems.has_permission('beneficiary.update')) then raise exception 'Not permitted' using errcode='42501'; end if;
  if not exists (select 1 from cwems.beneficiaries where id = p_beneficiary) then raise exception 'Record not found'; end if;
  if split_part(p_path,'/',1) <> auth.uid()::text then raise exception 'Invalid file path'; end if;
  insert into cwems.beneficiary_documents(beneficiary_id,kind,path,file_name,mime_type,size_bytes) values (p_beneficiary,p_kind,p_path,p_name,p_type,p_size) returning id into v;
  return v;
end $$;

create or replace function cwems.set_registration_review(p_beneficiary uuid, p_status text, p_remarks text default null) returns void
language plpgsql security definer set search_path = cwems, public as $$
begin
  if not (cwems.has_permission('beneficiary.update') or cwems.has_permission('enrolment.approve') or cwems.has_permission('me.manage')) then raise exception 'Not permitted' using errcode='42501'; end if;
  if p_status not in ('pending','verified','approved','rejected') then raise exception 'Choose a valid status'; end if;
  if p_status = 'rejected' and coalesce(btrim(p_remarks),'') = '' then raise exception 'Remarks are required when rejecting'; end if;
  if not exists (select 1 from cwems.beneficiaries where id = p_beneficiary) then raise exception 'Record not found'; end if;
  insert into cwems.registration_review(beneficiary_id, verified_by, approval_status, approval_date, remarks)
  values (p_beneficiary, auth.uid(), p_status, case when p_status in ('verified','approved') then current_date end, nullif(btrim(p_remarks),''))
  on conflict (beneficiary_id) do update set verified_by = auth.uid(), approval_status = p_status,
    approval_date = case when p_status in ('verified','approved') then current_date end, remarks = nullif(btrim(p_remarks),''), updated_at = now();
end $$;

-- Update the extra registration details (merge). Core columns still change only through Change Requests.
create or replace function cwems.update_beneficiary_profile(p_beneficiary uuid, p_data jsonb) returns void
language plpgsql security definer set search_path = cwems, public as $$
begin
  if not (cwems.has_permission('beneficiary.update') or cwems.has_permission('beneficiary.register')) then raise exception 'Not permitted' using errcode='42501'; end if;
  if not exists (select 1 from cwems.beneficiaries where id = p_beneficiary) then raise exception 'Record not found'; end if;
  insert into cwems.beneficiary_profiles(beneficiary_id, data) values (p_beneficiary, coalesce(p_data,'{}'::jsonb))
  on conflict (beneficiary_id) do update set data = cwems.beneficiary_profiles.data || coalesce(p_data,'{}'::jsonb), updated_at = now();
end $$;

-- Data-entry dashboard figures (one call)
create or replace function cwems.entry_summary() returns jsonb
language plpgsql stable set search_path = cwems, public as $$
declare r jsonb;
begin
  select jsonb_build_object(
    'today', (select count(*) from cwems.beneficiaries where created_at::date = current_date and not is_archived),
    'pending_registrations', (select count(*) from cwems.beneficiaries b left join cwems.registration_review r on r.beneficiary_id=b.id where not b.is_archived and coalesce(r.approval_status,'pending') = 'pending'),
    'incomplete', (select count(*) from cwems.beneficiaries b left join cwems.beneficiary_profiles p on p.beneficiary_id=b.id where not b.is_archived and (b.phone is null or b.phone='' or coalesce(p.data->>'next_of_kin','')='' or not exists (select 1 from cwems.beneficiary_documents d where d.beneficiary_id=b.id and d.kind='photo'))),
    'recent', coalesce((select jsonb_agg(x) from (select id, beneficiary_no, full_name, updated_at from cwems.beneficiaries where not is_archived order by updated_at desc limit 8) x),'[]'::jsonb)) into r;
  return r;
end $$;
revoke all on function cwems.add_beneficiary_document(uuid,text,text,text,text,bigint), cwems.set_registration_review(uuid,text,text), cwems.update_beneficiary_profile(uuid,jsonb), cwems.entry_summary() from public, anon;
grant execute on function cwems.add_beneficiary_document(uuid,text,text,text,text,bigint), cwems.set_registration_review(uuid,text,text), cwems.update_beneficiary_profile(uuid,jsonb), cwems.entry_summary() to authenticated;

do $$ begin
  if to_regclass('storage.objects') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('beneficiary-docs','beneficiary-docs', false, 10485760, array['image/jpeg','image/png','image/webp','application/pdf'])
    on conflict (id) do update set public=false, file_size_limit=10485760, allowed_mime_types=excluded.allowed_mime_types;
    drop policy if exists bdoc_upload on storage.objects;
    create policy bdoc_upload on storage.objects for insert to authenticated with check (bucket_id='beneficiary-docs' and (storage.foldername(name))[1] = auth.uid()::text and (cwems.has_permission('beneficiary.register') or cwems.has_permission('beneficiary.update')));
    drop policy if exists bdoc_read on storage.objects;
    create policy bdoc_read on storage.objects for select to authenticated using (bucket_id='beneficiary-docs' and exists (select 1 from cwems.beneficiary_documents d where d.path = name));
  end if;
end $$;
-- After running: Settings > Data API: expose tables beneficiary_documents, registration_review; functions add_beneficiary_document, set_registration_review, update_beneficiary_profile, entry_summary. Then run alone:

-- STEP 20: The system creates each staff login itself (Director only), with a default password.
-- The Director alone can reset or change anyone's password. Nothing secret is stored in the app; passwords are stored hashed by the database.
do $$ begin begin create extension if not exists pgcrypto; exception when others then null; end; end $$;

create or replace function cwems.create_staff_account(p_full_name text, p_login text, p_role cwems.app_role) returns jsonb
language plpgsql security definer set search_path = cwems, public, extensions, auth as $$
declare v_login text := lower(btrim(p_login)); v_id uuid := gen_random_uuid(); v_pw constant text := 'Cwms@2026';
begin
  if not cwems.has_permission('users.manage') then raise exception 'Not permitted' using errcode='42501'; end if;
  if p_role = 'system_admin' and not cwems.has_permission('admin.manage') then raise exception 'Only the Project Director or an Administrator can add an Administrator'; end if;
  if coalesce(btrim(p_full_name),'') = '' then raise exception 'Name is required'; end if;
  if v_login !~ '^[a-z0-9._-]+@[a-z0-9.-]+\.[a-z]{2,}$' then raise exception 'The login must look like name@cwms.org'; end if;
  if exists (select 1 from auth.users where lower(email) = v_login) then raise exception 'That login already exists'; end if;
  perform cwems.invite_staff(v_login, p_full_name, p_role);          -- registers the person first (only registered emails may be created)
  insert into auth.users(instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_login, crypt(v_pw, gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('full_name', btrim(p_full_name)), now(), now(), '', '', '', '');
  insert into auth.identities(id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id::text, v_id, jsonb_build_object('sub', v_id::text, 'email', v_login, 'email_verified', true), 'email', now(), now(), now());
  perform cwems.grant_role(v_login, p_full_name, p_role);
  update cwems.staff_invites set claimed_at = now() where email = v_login;
  insert into cwems.audit_logs(user_id, action, table_name, record_id, new_value, reason) values (auth.uid(), 'CREATE_LOGIN', 'auth_account', v_id::text, jsonb_build_object('login', v_login, 'role', p_role), 'Login created by the Director');
  return jsonb_build_object('login', v_login, 'password', v_pw);
end $$;

-- p_password null = back to the default password
create or replace function cwems.reset_staff_password(p_user uuid, p_password text default null) returns void
language plpgsql security definer set search_path = cwems, public, extensions, auth as $$
declare v_pw text := coalesce(nullif(p_password,''), 'Cwms@2026');
begin
  if not cwems.has_permission('users.manage') then raise exception 'Not permitted' using errcode='42501'; end if;
  if p_password is not null and p_password <> '' and char_length(p_password) < 8 then raise exception 'The password must have at least 8 characters'; end if;
  if exists (select 1 from cwems.profiles where id = p_user and role = 'system_admin') and not cwems.has_permission('admin.manage') then raise exception 'Only the Project Director or an Administrator can change an Administrator''s password'; end if;
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'Person not found'; end if;
  update auth.users set encrypted_password = crypt(v_pw, gen_salt('bf')), updated_at = now() where id = p_user;
  insert into cwems.audit_logs(user_id, action, table_name, record_id, reason) values (auth.uid(), 'PASSWORD_RESET', 'auth_account', p_user::text, case when p_password is null or p_password = '' then 'Reset to the default password' else 'New password set by the Director' end);
end $$;

-- who is still on the default password (Director only)
create or replace function cwems.default_password_users() returns table(user_id uuid)
language plpgsql stable security definer set search_path = cwems, public, extensions, auth as $$
begin
  if not cwems.has_permission('users.manage') then raise exception 'Not permitted' using errcode='42501'; end if;
  return query select u.id from auth.users u where u.encrypted_password = crypt('Cwms@2026', u.encrypted_password);
end $$;
revoke all on function cwems.create_staff_account(text,text,cwems.app_role), cwems.reset_staff_password(uuid,text), cwems.default_password_users() from public, anon;
grant execute on function cwems.create_staff_account(text,text,cwems.app_role), cwems.reset_staff_password(uuid,text), cwems.default_password_users() to authenticated;
-- After running: Settings > Data API: expose functions create_staff_account, reset_staff_password, default_password_users. Then run alone:

-- STEP 21: One safe store for the data-entry tabs of the 22 modules (questionnaires, welfare requests, donors, budgets, business assessments, visits, stories, graduation planning, graduate follow-up and more).
-- Every record can be linked to a Beneficiary ID, gets an automatic number, is audited, and is archived (never silently deleted).
create table if not exists cwems.module_records (
  id uuid primary key default gen_random_uuid(),
  record_no text not null unique,
  module text not null, tab text not null,
  beneficiary_id uuid references cwems.beneficiaries(id),
  unique_key text,
  data jsonb not null default '{}'::jsonb,
  is_archived boolean not null default false, archive_reason text,
  created_by uuid default auth.uid() references auth.users(id), created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id), updated_at timestamptz not null default now());
create index if not exists ix_mrec_tab on cwems.module_records(tab, created_at desc);
create index if not exists ix_mrec_ben on cwems.module_records(beneficiary_id);
create unique index if not exists uq_mrec_unique on cwems.module_records(tab, unique_key) where unique_key is not null and not is_archived;
create table if not exists cwems.record_counters (tab text not null, yr int not null, last_value int not null default 0, primary key (tab, yr));
alter table cwems.module_records enable row level security; alter table cwems.record_counters enable row level security;

create or replace function cwems.module_write_perms(p_module text) returns text[] language sql immutable as $$
  select case p_module
    when 'baseline' then array['me.manage'] when 'training' then array['training.manage'] when 'performance' then array['me.manage','training.manage']
    when 'welfare' then array['finance.record','finance.approve','food.record'] when 'accounts' then array['finance.record','finance.approve']
    when 'budgets' then array['budget.manage'] when 'business' then array['business.manage'] when 'followups' then array['me.manage','business.manage']
    when 'testimonials' then array['me.manage','report.approve'] when 'graduation' then array['graduation.approve','me.manage']
    when 'postgrad' then array['me.manage'] else array['settings.manage'] end $$;
create or replace function cwems.module_read_perms(p_module text) returns text[] language sql immutable as $$
  select cwems.module_write_perms(p_module) || case when p_module in ('welfare','accounts','budgets') then array['finance.view'] else array['beneficiary.view_all'] end $$;
create or replace function cwems.can_do(p_perms text[]) returns boolean language plpgsql stable security definer set search_path = cwems, public as $$
declare x text; begin foreach x in array p_perms loop if cwems.has_permission(x) then return true; end if; end loop; return false; end $$;

drop policy if exists p_mrec_r on cwems.module_records;
create policy p_mrec_r on cwems.module_records for select to authenticated using (not is_archived and cwems.can_do(cwems.module_read_perms(module)));
drop trigger if exists trg_audit_module_records on cwems.module_records;
create trigger trg_audit_module_records after insert or update or delete on cwems.module_records for each row execute function cwems.audit_trigger();
revoke all on cwems.module_records, cwems.record_counters from anon; grant select on cwems.module_records to authenticated;

create or replace function cwems.save_record(p_module text, p_tab text, p_prefix text, p_id uuid, p_beneficiary uuid, p_data jsonb, p_unique text default null) returns jsonb
language plpgsql security definer set search_path = cwems, public as $$
declare v_no text; v_new uuid; v_n int;
begin
  if not cwems.can_do(cwems.module_write_perms(p_module)) then raise exception 'Not permitted' using errcode='42501'; end if;
  if p_beneficiary is not null and not exists (select 1 from cwems.beneficiaries where id = p_beneficiary and not is_archived) then raise exception 'Beneficiary not found'; end if;
  if p_id is null then
    insert into cwems.record_counters(tab, yr, last_value) values (p_tab, extract(year from current_date)::int, 1)
      on conflict (tab, yr) do update set last_value = cwems.record_counters.last_value + 1 returning last_value into v_n;
    v_no := upper(left(regexp_replace(p_prefix,'[^A-Za-z]','','g'),6)) || '-' || extract(year from current_date)::int || '-' || lpad(v_n::text, 3, '0');
    insert into cwems.module_records(record_no, module, tab, beneficiary_id, unique_key, data) values (v_no, p_module, p_tab, p_beneficiary, nullif(btrim(lower(p_unique)),''), coalesce(p_data,'{}'::jsonb)) returning id into v_new;
    return jsonb_build_object('id', v_new, 'record_no', v_no);
  end if;
  update cwems.module_records set beneficiary_id = p_beneficiary, unique_key = nullif(btrim(lower(p_unique)),''), data = coalesce(p_data,'{}'::jsonb), updated_by = auth.uid(), updated_at = now()
  where id = p_id and tab = p_tab and module = p_module and not is_archived returning record_no into v_no;
  if v_no is null then raise exception 'Record not found'; end if;
  return jsonb_build_object('id', p_id, 'record_no', v_no);
exception when unique_violation then raise exception 'DUPLICATE: a record with the same name or number already exists';
end $$;

create or replace function cwems.archive_record(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = cwems, public as $$
declare m text;
begin
  select module into m from cwems.module_records where id = p_id and not is_archived;
  if m is null then raise exception 'Record not found'; end if;
  if not cwems.can_do(cwems.module_write_perms(m)) then raise exception 'Not permitted' using errcode='42501'; end if;
  if coalesce(btrim(p_reason),'') = '' then raise exception 'Please give a reason'; end if;
  update cwems.module_records set is_archived = true, archive_reason = btrim(p_reason), updated_by = auth.uid(), updated_at = now() where id = p_id;
end $$;
revoke all on function cwems.save_record(text,text,text,uuid,uuid,jsonb,text), cwems.archive_record(uuid,text), cwems.can_do(text[]) from public, anon;
grant execute on function cwems.save_record(text,text,text,uuid,uuid,jsonb,text), cwems.archive_record(uuid,text), cwems.can_do(text[]) to authenticated;

-- Login history for the Director (reads the sign-in time Supabase keeps for each account).
create or replace function cwems.login_history() returns table(full_name text, email text, role text, last_sign_in_at timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = cwems, public as $$
begin
  if not (cwems.has_permission('users.manage') or cwems.has_permission('audit.view')) then raise exception 'Not permitted' using errcode='42501'; end if;
  return query select p.full_name, u.email::text, p.role::text, u.last_sign_in_at, u.created_at from cwems.profiles p join auth.users u on u.id = p.id order by u.last_sign_in_at desc nulls last;
end $$;
revoke all on function cwems.login_history() from public, anon; grant execute on function cwems.login_history() to authenticated;
-- After running: Settings > Data API: expose table module_records and functions save_record, archive_record, can_do, login_history. Then run alone:

-- STEP 22 (Accounts, stage 1): donors, funding received and the central account.
-- Seen only by Project Director, Founder, Co-Founder and Accounts Officer (right: accounts.central_view). Everyone else sees nothing here, enforced in the database.
insert into cwems.permissions(code, description) values ('accounts.central_view','See total ministry funding, central balance and all donors') on conflict (code) do nothing;
insert into cwems.role_permissions(role, permission) select r, 'accounts.central_view' from unnest(array['project_director','founder','co_founder','accounts_officer']::cwems.app_role[]) r on conflict do nothing;

create table if not exists cwems.donors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''), donor_type text not null default 'Other' check (donor_type in ('Individual','Organisation','Church','Government','Other')),
  contact text, notes text, created_by uuid default auth.uid() references auth.users(id), created_at timestamptz not null default now());
create unique index if not exists uq_donor_name on cwems.donors(lower(btrim(name)));
create table if not exists cwems.funding_receipts (
  id uuid primary key default gen_random_uuid(), receipt_no text not null unique,
  date_received date not null check (date_received <= current_date),
  donor_id uuid not null references cwems.donors(id),
  funding_source text not null check (btrim(funding_source) <> ''), project_name text,
  amount_zmw numeric(14,2) not null check (amount_zmw > 0), currency text not null default 'ZMW' check (currency = 'ZMW'),
  payment_method text, bank_reference text, receipt_number text, description text,
  status text not null default 'recorded' check (status in ('recorded','confirmed','reversed')),
  recorded_by uuid default auth.uid() references auth.users(id), confirmed_by uuid references auth.users(id), confirmed_at timestamptz,
  reversal_reason text, legacy_txn_id uuid unique, created_at timestamptz not null default now(),
  constraint fr_confirmer_not_recorder check (confirmed_by is null or confirmed_by is distinct from recorded_by or legacy_txn_id is not null));
create unique index if not exists uq_fr_bank on cwems.funding_receipts(lower(btrim(bank_reference))) where nullif(btrim(bank_reference),'') is not null and status <> 'reversed';
create unique index if not exists uq_fr_rcpt on cwems.funding_receipts(lower(btrim(receipt_number))) where nullif(btrim(receipt_number),'') is not null and status <> 'reversed';
create table if not exists cwems.funding_documents (
  id uuid primary key default gen_random_uuid(), receipt_id uuid not null references cwems.funding_receipts(id),
  path text not null unique, file_name text not null, file_type text, file_size int, uploaded_by uuid default auth.uid(), created_at timestamptz not null default now());
alter table cwems.donors enable row level security; alter table cwems.funding_receipts enable row level security; alter table cwems.funding_documents enable row level security;
drop policy if exists p_don_r on cwems.donors; create policy p_don_r on cwems.donors for select to authenticated using (cwems.has_permission('accounts.central_view'));
drop policy if exists p_fr_r on cwems.funding_receipts; create policy p_fr_r on cwems.funding_receipts for select to authenticated using (cwems.has_permission('accounts.central_view'));
drop policy if exists p_fd_r on cwems.funding_documents; create policy p_fd_r on cwems.funding_documents for select to authenticated using (cwems.has_permission('accounts.central_view'));
revoke all on cwems.donors, cwems.funding_receipts, cwems.funding_documents from anon, authenticated;
grant select on cwems.donors, cwems.funding_receipts, cwems.funding_documents to authenticated;
do $$ declare t text; begin foreach t in array array['donors','funding_receipts','funding_documents'] loop
  execute format('drop trigger if exists trg_%1$s_nodel on cwems.%1$s', t);
  execute format('create trigger trg_%1$s_nodel before delete on cwems.%1$s for each row execute function cwems.block_change()', t);
  execute format('drop trigger if exists trg_audit_%1$s on cwems.%1$s', t);
  execute format('create trigger trg_audit_%1$s after insert or update or delete on cwems.%1$s for each row execute function cwems.audit_trigger()', t);
end loop; end $$;

-- Central balance = confirmed funding received - allocations (allocations arrive in stage 2).
create or replace function cwems.central_balance() returns numeric language sql stable security definer set search_path = cwems, public as $$
  select coalesce((select sum(amount_zmw) from cwems.funding_receipts where status = 'confirmed'), 0) $$;

create or replace function cwems.add_donor(p_name text, p_type text, p_contact text, p_notes text) returns uuid
language plpgsql security definer set search_path = cwems, public as $$
declare v uuid; begin
  if not cwems.has_permission('finance.record') then raise exception 'Not permitted' using errcode='42501'; end if;
  if coalesce(btrim(p_name),'') = '' then raise exception 'Please give the donor name'; end if;
  insert into cwems.donors(name, donor_type, contact, notes) values (btrim(p_name), coalesce(nullif(p_type,''),'Other'), nullif(btrim(p_contact),''), nullif(btrim(p_notes),'')) returning id into v;
  return v;
exception when unique_violation then raise exception 'DUPLICATE: that donor is already on the list'; end $$;

create or replace function cwems.record_funding(p_date date, p_donor uuid, p_source text, p_project text, p_amount numeric, p_method text, p_bank_ref text, p_receipt text, p_desc text) returns jsonb
language plpgsql security definer set search_path = cwems, public as $$
declare v_n int; v_no text; v uuid; begin
  if not cwems.has_permission('finance.record') then raise exception 'Not permitted' using errcode='42501'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'The amount must be more than zero'; end if;
  if not exists (select 1 from cwems.donors where id = p_donor) then raise exception 'Choose a donor first'; end if;
  insert into cwems.record_counters(tab, yr, last_value) values ('funding', extract(year from current_date)::int, 1)
    on conflict (tab, yr) do update set last_value = cwems.record_counters.last_value + 1 returning last_value into v_n;
  v_no := 'FR-' || extract(year from current_date)::int || '-' || lpad(v_n::text, 4, '0');
  insert into cwems.funding_receipts(receipt_no, date_received, donor_id, funding_source, project_name, amount_zmw, payment_method, bank_reference, receipt_number, description)
  values (v_no, coalesce(p_date, current_date), p_donor, btrim(p_source), nullif(btrim(p_project),''), p_amount, nullif(btrim(p_method),''), nullif(btrim(p_bank_ref),''), nullif(btrim(p_receipt),''), nullif(btrim(p_desc),'')) returning id into v;
  return jsonb_build_object('id', v, 'receipt_no', v_no);
exception when unique_violation then raise exception 'DUPLICATE: that bank reference or receipt number was already recorded'; end $$;

create or replace function cwems.confirm_receipt(p_id uuid) returns void
language plpgsql security definer set search_path = cwems, public as $$
declare r cwems.funding_receipts; begin
  if not cwems.has_permission('finance.approve') then raise exception 'Not permitted' using errcode='42501'; end if;
  select * into r from cwems.funding_receipts where id = p_id for update;
  if r.id is null then raise exception 'Receipt not found'; end if;
  if r.status <> 'recorded' then raise exception 'This receipt is already %', r.status; end if;
  if r.recorded_by = auth.uid() then raise exception 'The person who recorded the money cannot confirm it. Ask another officer.'; end if;
  update cwems.funding_receipts set status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now() where id = p_id;
end $$;

create or replace function cwems.reverse_receipt(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = cwems, public as $$
declare r cwems.funding_receipts; begin
  if not cwems.has_permission('finance.approve') then raise exception 'Not permitted' using errcode='42501'; end if;
  if coalesce(btrim(p_reason),'') = '' then raise exception 'Please give the reason for the correction'; end if;
  select * into r from cwems.funding_receipts where id = p_id for update;
  if r.id is null then raise exception 'Receipt not found'; end if;
  if r.status = 'reversed' then raise exception 'Already reversed'; end if;
  if r.status = 'confirmed' and cwems.central_balance() - r.amount_zmw < 0 then raise exception 'This money has already been allocated, so it cannot be reversed'; end if;
  update cwems.funding_receipts set status = 'reversed', reversal_reason = btrim(p_reason) where id = p_id;
end $$;

create or replace function cwems.add_funding_document(p_receipt uuid, p_path text, p_name text, p_type text, p_size int) returns void
language plpgsql security definer set search_path = cwems, public as $$
begin
  if not cwems.has_permission('finance.record') then raise exception 'Not permitted' using errcode='42501'; end if;
  if not exists (select 1 from cwems.funding_receipts where id = p_receipt) then raise exception 'Receipt not found'; end if;
  insert into cwems.funding_documents(receipt_id, path, file_name, file_type, file_size) values (p_receipt, p_path, p_name, p_type, p_size);
end $$;

create or replace function cwems.central_summary() returns jsonb
language plpgsql stable security definer set search_path = cwems, public as $$
declare v jsonb; begin
  if not cwems.has_permission('accounts.central_view') then raise exception 'Not permitted' using errcode='42501'; end if;
  select jsonb_build_object(
    'received', coalesce(sum(amount_zmw) filter (where status = 'confirmed'), 0),
    'received_count', count(*) filter (where status = 'confirmed'),
    'awaiting_amount', coalesce(sum(amount_zmw) filter (where status = 'recorded'), 0),
    'awaiting_count', count(*) filter (where status = 'recorded'),
    'balance', cwems.central_balance()) into v from cwems.funding_receipts;
  return v;
end $$;

-- Bring earlier approved income from the old Finance page into the central account (once; safe to repeat).
create or replace function cwems.merge_old_finance() returns int
language plpgsql security definer set search_path = cwems, public as $$
declare t record; d uuid; n int := 0; v_n int; begin
  if not cwems.has_permission('settings.manage') then raise exception 'Not permitted' using errcode='42501'; end if;
  select id into d from cwems.donors where lower(name) = 'earlier finance records';
  if d is null then insert into cwems.donors(name, donor_type, notes) values ('Earlier finance records', 'Other', 'Income entered on the old Finance page before the Accounts module') returning id into d; end if;
  for t in select * from cwems.finance_transactions where kind = 'income' and status = 'approved' and not exists (select 1 from cwems.funding_receipts f where f.legacy_txn_id = finance_transactions.id) order by created_at loop
    insert into cwems.record_counters(tab, yr, last_value) values ('funding', extract(year from current_date)::int, 1)
      on conflict (tab, yr) do update set last_value = cwems.record_counters.last_value + 1 returning last_value into v_n;
    insert into cwems.funding_receipts(receipt_no, date_received, donor_id, funding_source, amount_zmw, description, status, recorded_by, confirmed_by, confirmed_at, legacy_txn_id)
    values ('FR-' || extract(year from current_date)::int || '-' || lpad(v_n::text, 4, '0'), t.txn_date, d, coalesce(nullif(t.counterparty,''), t.category), t.amount_zmw, t.description, 'confirmed', t.recorded_by, t.approved_by, now(), t.id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function cwems.central_balance(), cwems.add_donor(text,text,text,text), cwems.record_funding(date,uuid,text,text,numeric,text,text,text,text), cwems.confirm_receipt(uuid), cwems.reverse_receipt(uuid,text), cwems.add_funding_document(uuid,text,text,text,int), cwems.central_summary(), cwems.merge_old_finance() from public, anon;
grant execute on function cwems.central_balance(), cwems.add_donor(text,text,text,text), cwems.record_funding(date,uuid,text,text,numeric,text,text,text,text), cwems.confirm_receipt(uuid), cwems.reverse_receipt(uuid,text), cwems.add_funding_document(uuid,text,text,text,int), cwems.central_summary(), cwems.merge_old_finance() to authenticated;

do $$ begin
  if to_regclass('storage.objects') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('accounts-docs','accounts-docs', false, 10485760, array['image/jpeg','image/png','image/webp','application/pdf'])
    on conflict (id) do update set public=false, file_size_limit=10485760, allowed_mime_types=excluded.allowed_mime_types;
    drop policy if exists adoc_upload on storage.objects;
    create policy adoc_upload on storage.objects for insert to authenticated with check (bucket_id='accounts-docs' and (storage.foldername(name))[1] = auth.uid()::text and cwems.has_permission('finance.record'));
    drop policy if exists adoc_read on storage.objects;
    create policy adoc_read on storage.objects for select to authenticated using (bucket_id='accounts-docs' and exists (select 1 from cwems.funding_documents d where d.path = name) and cwems.has_permission('accounts.central_view'));
  end if;
end $$;
-- After running: Settings > Data API: expose tables donors, funding_receipts, funding_documents and functions central_balance, add_donor, record_funding, confirm_receipt, reverse_receipt, add_funding_document, central_summary, merge_old_finance. Then run alone:

-- STEP 23: makes graduation approval robust and shows the real reason on screen if anything goes wrong.
create sequence if not exists cwems.certificate_seq;
grant usage, select on sequence cwems.certificate_seq to authenticated;
create or replace function cwems.decide_graduation(p_id uuid, p_approve boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = cwems, public as $$
declare g cwems.graduations; v_no text;
begin
  if not cwems.has_permission('graduation.approve') then raise exception 'Not permitted' using errcode='42501'; end if;
  select * into g from cwems.graduations where id = p_id for update;
  if g.id is null or g.status <> 'requested' then raise exception 'Request not found or already decided'; end if;
  if g.requested_by is not distinct from auth.uid() and cwems.current_role_name() is distinct from 'project_director' then raise exception 'You cannot decide your own request'; end if;
  perform set_config('cwems.reason', 'Graduation decision', true);
  if p_approve then
    begin
      v_no := 'CWM-CERT-' || extract(year from current_date)::int || '-' || lpad(nextval('cwems.certificate_seq')::text, 3, '0');
      update cwems.graduations set status = 'approved', decided_by = auth.uid(), graduation_date = current_date, certificate_no = v_no where id = p_id;
      update cwems.beneficiaries set status = 'graduated' where id = g.beneficiary_id;
    exception when others then
      raise exception 'Graduation could not be approved (%). Please send this message to your system builder.', sqlerrm;
    end;
  else
    if coalesce(btrim(p_reason), '') = '' then raise exception 'A reason is required to reject'; end if;
    update cwems.graduations set status = 'rejected', decided_by = auth.uid(), decision_reason = btrim(p_reason) where id = p_id;
  end if;
end $$;
revoke all on function cwems.decide_graduation(uuid, boolean, text) from public, anon;
grant execute on function cwems.decide_graduation(uuid, boolean, text) to authenticated;
-- After running (no Data API change needed), run alone:

-- STEP 24: every signed-in staff member can see WHO is online now (names only), for the green bar at the top of the screen.
create or replace function cwems.online_people() returns table(full_name text, role text)
language plpgsql stable security definer set search_path = cwems, public as $$
begin
  if not exists (select 1 from cwems.profiles where id = auth.uid() and is_active) then raise exception 'Not permitted' using errcode='42501'; end if;
  return query select p.full_name, p.role::text from cwems.presence x join cwems.profiles p on p.id = x.user_id
    where p.is_active and x.last_seen_at > now() - interval '3 minutes' order by p.full_name;
end $$;
revoke all on function cwems.online_people() from public, anon; grant execute on function cwems.online_people() to authenticated;
-- After running: Settings > Data API: expose function online_people. Then run alone:

