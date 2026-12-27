-- STEP 21: One safe store for the data-entry tabs of the 22 modules (questionnaires, welfare requests, donors, budgets, business assessments, visits, stories, graduation planning, graduate follow-up and more).
-- Every record can be linked to a Beneficiary ID, gets an automatic number, is audited, and is archived (never silently deleted).
create table if not exists cwems.module_records (
  id uuid primary key default gen_random_uuid(),
  record_no text not null unique,
  module text not null, tab text not null,
  beneficiary_id uuid references cwems.beneficiaries(id),
  unique_key text,
  data jsonb not null default '{}'::jsonb,
  is_archived boolean not null default false, archive_reason text,
  created_by uuid default auth.uid() references auth.users(id), created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id), updated_at timestamptz not null default now());
create index if not exists ix_mrec_tab on cwems.module_records(tab, created_at desc);
create index if not exists ix_mrec_ben on cwems.module_records(beneficiary_id);
create unique index if not exists uq_mrec_unique on cwems.module_records(tab, unique_key) where unique_key is not null and not is_archived;
create table if not exists cwems.record_counters (tab text not null, yr int not null, last_value int not null default 0, primary key (tab, yr));
alter table cwems.module_records enable row level security; alter table cwems.record_counters enable row level security;

create or replace function cwems.module_write_perms(p_module text) returns text[] language sql immutable as $$
  select case p_module
    when 'baseline' then array['me.manage'] when 'training' then array['training.manage'] when 'performance' then array['me.manage','training.manage']
    when 'welfare' then array['finance.record','finance.approve','food.record'] when 'accounts' then array['finance.record','finance.approve']
    when 'budgets' then array['budget.manage'] when 'business' then array['business.manage'] when 'followups' then array['me.manage','business.manage']
    when 'testimonials' then array['me.manage','report.approve'] when 'graduation' then array['graduation.approve','me.manage']
    when 'postgrad' then array['me.manage'] else array['settings.manage'] end $$;
create or replace function cwems.module_read_perms(p_module text) returns text[] language sql immutable as $$
  select cwems.module_write_perms(p_module) || case when p_module in ('welfare','accounts','budgets') then array['finance.view'] else array['beneficiary.view_all'] end $$;
create or replace function cwems.can_do(p_perms text[]) returns boolean language plpgsql stable security definer set search_path = cwems, public as $$
declare x text; begin foreach x in array p_perms loop if cwems.has_permission(x) then return true; end if; end loop; return false; end $$;

drop policy if exists p_mrec_r on cwems.module_records;
create policy p_mrec_r on cwems.module_records for select to authenticated using (not is_archived and cwems.can_do(cwems.module_read_perms(module)));
drop trigger if exists trg_audit_module_records on cwems.module_records;
create trigger trg_audit_module_records after insert or update or delete on cwems.module_records for each row execute function cwems.audit_trigger();
revoke all on cwems.module_records, cwems.record_counters from anon; grant select on cwems.module_records to authenticated;

create or replace function cwems.save_record(p_module text, p_tab text, p_prefix text, p_id uuid, p_beneficiary uuid, p_data jsonb, p_unique text default null) returns jsonb
language plpgsql security definer set search_path = cwems, public as $$
declare v_no text; v_new uuid; v_n int;
begin
  if not cwems.can_do(cwems.module_write_perms(p_module)) then raise exception 'Not permitted' using errcode='42501'; end if;
  if p_beneficiary is not null and not exists (select 1 from cwems.beneficiaries where id = p_beneficiary and not is_archived) then raise exception 'Beneficiary not found'; end if;
  if p_id is null then
    insert into cwems.record_counters(tab, yr, last_value) values (p_tab, extract(year from current_date)::int, 1)
      on conflict (tab, yr) do update set last_value = cwems.record_counters.last_value + 1 returning last_value into v_n;
    v_no := upper(left(regexp_replace(p_prefix,'[^A-Za-z]','','g'),6)) || '-' || extract(year from current_date)::int || '-' || lpad(v_n::text, 3, '0');
    insert into cwems.module_records(record_no, module, tab, beneficiary_id, unique_key, data) values (v_no, p_module, p_tab, p_beneficiary, nullif(btrim(lower(p_unique)),''), coalesce(p_data,'{}'::jsonb)) returning id into v_new;
    return jsonb_build_object('id', v_new, 'record_no', v_no);
  end if;
  update cwems.module_records set beneficiary_id = p_beneficiary, unique_key = nullif(btrim(lower(p_unique)),''), data = coalesce(p_data,'{}'::jsonb), updated_by = auth.uid(), updated_at = now()
  where id = p_id and tab = p_tab and module = p_module and not is_archived returning record_no into v_no;
  if v_no is null then raise exception 'Record not found'; end if;
  return jsonb_build_object('id', p_id, 'record_no', v_no);
exception when unique_violation then raise exception 'DUPLICATE: a record with the same name or number already exists';
end $$;

create or replace function cwems.archive_record(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = cwems, public as $$
declare m text;
begin
  select module into m from cwems.module_records where id = p_id and not is_archived;
  if m is null then raise exception 'Record not found'; end if;
  if not cwems.can_do(cwems.module_write_perms(m)) then raise exception 'Not permitted' using errcode='42501'; end if;
  if coalesce(btrim(p_reason),'') = '' then raise exception 'Please give a reason'; end if;
  update cwems.module_records set is_archived = true, archive_reason = btrim(p_reason), updated_by = auth.uid(), updated_at = now() where id = p_id;
end $$;
revoke all on function cwems.save_record(text,text,text,uuid,uuid,jsonb,text), cwems.archive_record(uuid,text), cwems.can_do(text[]) from public, anon;
grant execute on function cwems.save_record(text,text,text,uuid,uuid,jsonb,text), cwems.archive_record(uuid,text), cwems.can_do(text[]) to authenticated;

-- Login history for the Director (reads the sign-in time Supabase keeps for each account).
create or replace function cwems.login_history() returns table(full_name text, email text, role text, last_sign_in_at timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = cwems, public as $$
begin
  if not (cwems.has_permission('users.manage') or cwems.has_permission('audit.view')) then raise exception 'Not permitted' using errcode='42501'; end if;
  return query select p.full_name, u.email::text, p.role::text, u.last_sign_in_at, u.created_at from cwems.profiles p join auth.users u on u.id = p.id order by u.last_sign_in_at desc nulls last;
end $$;
revoke all on function cwems.login_history() from public, anon; grant execute on function cwems.login_history() to authenticated;
-- After running: Settings > Data API: expose table module_records and functions save_record, archive_record, can_do, login_history. Then run alone:
notify pgrst, 'reload schema';
