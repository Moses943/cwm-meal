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
notify pgrst, 'reload schema';
