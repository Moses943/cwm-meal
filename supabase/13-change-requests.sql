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
notify pgrst, 'reload schema';
