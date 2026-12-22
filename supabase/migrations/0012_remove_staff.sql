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
notify pgrst, 'reload schema';
