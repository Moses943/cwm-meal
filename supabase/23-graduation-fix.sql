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
notify pgrst, 'reload schema';
