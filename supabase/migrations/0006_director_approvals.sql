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


notify pgrst, 'reload schema';
