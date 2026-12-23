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
notify pgrst, 'reload schema';
