-- STEP 19: Beneficiary registration extras (additive only; nothing existing is changed or dropped).
-- Adds: documents (photo, NRC copy, forms), registration review block, and a safe profile update.
create table if not exists cwems.beneficiary_documents (
  id uuid primary key default gen_random_uuid(),
  beneficiary_id uuid not null references cwems.beneficiaries(id),
  kind text not null check (kind in ('photo','nrc','registration_form','consent_form','other')),
  path text not null unique, file_name text not null, mime_type text, size_bytes bigint,
  uploaded_by uuid default auth.uid() references auth.users(id), uploaded_at timestamptz not null default now());
create index if not exists ix_bdoc_ben on cwems.beneficiary_documents(beneficiary_id);
create table if not exists cwems.registration_review (
  beneficiary_id uuid primary key references cwems.beneficiaries(id),
  verified_by uuid references auth.users(id),
  approval_status text not null default 'pending' check (approval_status in ('pending','verified','approved','rejected')),
  approval_date date, remarks text, updated_at timestamptz not null default now());
alter table cwems.beneficiary_documents enable row level security; alter table cwems.registration_review enable row level security;
drop policy if exists p_bdoc_r on cwems.beneficiary_documents;
create policy p_bdoc_r on cwems.beneficiary_documents for select to authenticated using (exists (select 1 from cwems.beneficiaries b where b.id = beneficiary_id));
drop policy if exists p_rev_r on cwems.registration_review;
create policy p_rev_r on cwems.registration_review for select to authenticated using (exists (select 1 from cwems.beneficiaries b where b.id = beneficiary_id));
drop trigger if exists trg_audit_beneficiary_documents on cwems.beneficiary_documents;
create trigger trg_audit_beneficiary_documents after insert or update or delete on cwems.beneficiary_documents for each row execute function cwems.audit_trigger();
drop trigger if exists trg_audit_registration_review on cwems.registration_review;
create trigger trg_audit_registration_review after insert or update or delete on cwems.registration_review for each row execute function cwems.audit_trigger();
drop trigger if exists trg_bdoc_immutable on cwems.beneficiary_documents;
create trigger trg_bdoc_immutable before update or delete on cwems.beneficiary_documents for each row execute function cwems.block_change();
revoke all on cwems.beneficiary_documents, cwems.registration_review from anon;
grant select on cwems.beneficiary_documents, cwems.registration_review to authenticated;

create or replace function cwems.add_beneficiary_document(p_beneficiary uuid, p_kind text, p_path text, p_name text, p_type text, p_size bigint) returns uuid
language plpgsql security definer set search_path = cwems, public as $$
declare v uuid;
begin
  if not (cwems.has_permission('beneficiary.register') or cwems.has_permission('beneficiary.update')) then raise exception 'Not permitted' using errcode='42501'; end if;
  if not exists (select 1 from cwems.beneficiaries where id = p_beneficiary) then raise exception 'Record not found'; end if;
  if split_part(p_path,'/',1) <> auth.uid()::text then raise exception 'Invalid file path'; end if;
  insert into cwems.beneficiary_documents(beneficiary_id,kind,path,file_name,mime_type,size_bytes) values (p_beneficiary,p_kind,p_path,p_name,p_type,p_size) returning id into v;
  return v;
end $$;

create or replace function cwems.set_registration_review(p_beneficiary uuid, p_status text, p_remarks text default null) returns void
language plpgsql security definer set search_path = cwems, public as $$
begin
  if not (cwems.has_permission('beneficiary.update') or cwems.has_permission('enrolment.approve') or cwems.has_permission('me.manage')) then raise exception 'Not permitted' using errcode='42501'; end if;
  if p_status not in ('pending','verified','approved','rejected') then raise exception 'Choose a valid status'; end if;
  if p_status = 'rejected' and coalesce(btrim(p_remarks),'') = '' then raise exception 'Remarks are required when rejecting'; end if;
  if not exists (select 1 from cwems.beneficiaries where id = p_beneficiary) then raise exception 'Record not found'; end if;
  insert into cwems.registration_review(beneficiary_id, verified_by, approval_status, approval_date, remarks)
  values (p_beneficiary, auth.uid(), p_status, case when p_status in ('verified','approved') then current_date end, nullif(btrim(p_remarks),''))
  on conflict (beneficiary_id) do update set verified_by = auth.uid(), approval_status = p_status,
    approval_date = case when p_status in ('verified','approved') then current_date end, remarks = nullif(btrim(p_remarks),''), updated_at = now();
end $$;

-- Update the extra registration details (merge). Core columns still change only through Change Requests.
create or replace function cwems.update_beneficiary_profile(p_beneficiary uuid, p_data jsonb) returns void
language plpgsql security definer set search_path = cwems, public as $$
begin
  if not (cwems.has_permission('beneficiary.update') or cwems.has_permission('beneficiary.register')) then raise exception 'Not permitted' using errcode='42501'; end if;
  if not exists (select 1 from cwems.beneficiaries where id = p_beneficiary) then raise exception 'Record not found'; end if;
  insert into cwems.beneficiary_profiles(beneficiary_id, data) values (p_beneficiary, coalesce(p_data,'{}'::jsonb))
  on conflict (beneficiary_id) do update set data = cwems.beneficiary_profiles.data || coalesce(p_data,'{}'::jsonb), updated_at = now();
end $$;

-- Data-entry dashboard figures (one call)
create or replace function cwems.entry_summary() returns jsonb
language plpgsql stable set search_path = cwems, public as $$
declare r jsonb;
begin
  select jsonb_build_object(
    'today', (select count(*) from cwems.beneficiaries where created_at::date = current_date and not is_archived),
    'pending_registrations', (select count(*) from cwems.beneficiaries b left join cwems.registration_review r on r.beneficiary_id=b.id where not b.is_archived and coalesce(r.approval_status,'pending') = 'pending'),
    'incomplete', (select count(*) from cwems.beneficiaries b left join cwems.beneficiary_profiles p on p.beneficiary_id=b.id where not b.is_archived and (b.phone is null or b.phone='' or coalesce(p.data->>'next_of_kin','')='' or not exists (select 1 from cwems.beneficiary_documents d where d.beneficiary_id=b.id and d.kind='photo'))),
    'recent', coalesce((select jsonb_agg(x) from (select id, beneficiary_no, full_name, updated_at from cwems.beneficiaries where not is_archived order by updated_at desc limit 8) x),'[]'::jsonb)) into r;
  return r;
end $$;
revoke all on function cwems.add_beneficiary_document(uuid,text,text,text,text,bigint), cwems.set_registration_review(uuid,text,text), cwems.update_beneficiary_profile(uuid,jsonb), cwems.entry_summary() from public, anon;
grant execute on function cwems.add_beneficiary_document(uuid,text,text,text,text,bigint), cwems.set_registration_review(uuid,text,text), cwems.update_beneficiary_profile(uuid,jsonb), cwems.entry_summary() to authenticated;

do $$ begin
  if to_regclass('storage.objects') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('beneficiary-docs','beneficiary-docs', false, 10485760, array['image/jpeg','image/png','image/webp','application/pdf'])
    on conflict (id) do update set public=false, file_size_limit=10485760, allowed_mime_types=excluded.allowed_mime_types;
    drop policy if exists bdoc_upload on storage.objects;
    create policy bdoc_upload on storage.objects for insert to authenticated with check (bucket_id='beneficiary-docs' and (storage.foldername(name))[1] = auth.uid()::text and (cwems.has_permission('beneficiary.register') or cwems.has_permission('beneficiary.update')));
    drop policy if exists bdoc_read on storage.objects;
    create policy bdoc_read on storage.objects for select to authenticated using (bucket_id='beneficiary-docs' and exists (select 1 from cwems.beneficiary_documents d where d.path = name));
  end if;
end $$;
-- After running: Settings > Data API: expose tables beneficiary_documents, registration_review; functions add_beneficiary_document, set_registration_review, update_beneficiary_profile, entry_summary. Then run alone:
notify pgrst, 'reload schema';
