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
notify pgrst, 'reload schema';
