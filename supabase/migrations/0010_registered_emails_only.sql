-- STEP 12: only emails registered by the Director can create an account or sign in.
-- A sign-up is refused unless the email is already a staff member or was added with "Register staff member".
create or replace function cwems.block_unregistered_signup() returns trigger
language plpgsql security definer set search_path = cwems, public as $$
begin
  if exists (select 1 from cwems.profiles where lower(email) = lower(new.email))
     or exists (select 1 from cwems.staff_invites where lower(email) = lower(new.email) and claimed_at is null) then
    return new;
  end if;
  raise exception 'This email is not registered with Cornerstone Widows Ministry. Ask the Director to register it first.';
end $$;
drop trigger if exists trg_block_unregistered_signup on auth.users;
create trigger trg_block_unregistered_signup before insert on auth.users for each row execute function cwems.block_unregistered_signup();
