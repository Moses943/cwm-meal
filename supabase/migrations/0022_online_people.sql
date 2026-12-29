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
notify pgrst, 'reload schema';
