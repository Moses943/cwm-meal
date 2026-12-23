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
notify pgrst, 'reload schema';
