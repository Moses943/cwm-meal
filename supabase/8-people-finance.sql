-- STEP 8. Run after step 7. Safe to run twice.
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
notify pgrst, 'reload schema';
