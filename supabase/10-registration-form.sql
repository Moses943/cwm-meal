-- STEP 10: full registration form (personal, education, business, farming, livestock, programmes)
create table if not exists cwems.beneficiary_profiles (
  beneficiary_id uuid primary key references cwems.beneficiaries(id),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists cwems.beneficiary_programmes (
  id uuid primary key default gen_random_uuid(),
  beneficiary_id uuid not null references cwems.beneficiaries(id),
  programme text not null check (programme in ('Entrepreneurship','Farming','Livestock Farming','Tailoring')),
  selected_at timestamptz not null default now(),
  unique (beneficiary_id, programme)
);
alter table cwems.beneficiary_profiles enable row level security;
alter table cwems.beneficiary_programmes enable row level security;
-- Readable by exactly the people who may read the widow (the sub-select is itself protected by RLS).
drop policy if exists p_bp_read on cwems.beneficiary_profiles;
create policy p_bp_read on cwems.beneficiary_profiles for select to authenticated using (exists (select 1 from cwems.beneficiaries b where b.id = beneficiary_id));
drop policy if exists p_bprog_read on cwems.beneficiary_programmes;
create policy p_bprog_read on cwems.beneficiary_programmes for select to authenticated using (exists (select 1 from cwems.beneficiaries b where b.id = beneficiary_id));
drop trigger if exists trg_audit_beneficiary_profiles on cwems.beneficiary_profiles;
create trigger trg_audit_beneficiary_profiles after insert or update or delete on cwems.beneficiary_profiles for each row execute function cwems.audit_trigger();
drop trigger if exists trg_audit_beneficiary_programmes on cwems.beneficiary_programmes;
create trigger trg_audit_beneficiary_programmes after insert or update or delete on cwems.beneficiary_programmes for each row execute function cwems.audit_trigger();
revoke all on cwems.beneficiary_profiles, cwems.beneficiary_programmes from anon;
grant select on cwems.beneficiary_profiles, cwems.beneficiary_programmes to authenticated;

-- One call, one transaction: widow + NRC + household + the long form + each chosen programme.
create or replace function cwems.register_full(p jsonb, p_data jsonb, p_programmes text[]) returns jsonb
language plpgsql security definer set search_path = cwems as $$
declare r jsonb; v_id uuid; pr text;
begin
  r := cwems.register_beneficiary(p);          -- checks permission, NRC format and duplicates
  v_id := (r->>'id')::uuid;
  insert into cwems.beneficiary_profiles(beneficiary_id, data) values (v_id, coalesce(p_data,'{}'::jsonb));
  foreach pr in array coalesce(p_programmes, '{}'::text[]) loop
    insert into cwems.beneficiary_programmes(beneficiary_id, programme) values (v_id, pr) on conflict do nothing;
  end loop;
  return r;
end $$;
revoke all on function cwems.register_full(jsonb, jsonb, text[]) from public, anon;
grant execute on function cwems.register_full(jsonb, jsonb, text[]) to authenticated;
-- After running: Settings > Data API: expose tables beneficiary_profiles, beneficiary_programmes and function register_full, then:
notify pgrst, 'reload schema';
