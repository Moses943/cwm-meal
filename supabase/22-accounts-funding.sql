-- STEP 22 (Accounts, stage 1): donors, funding received and the central account.
-- Seen only by Project Director, Founder, Co-Founder and Accounts Officer (right: accounts.central_view). Everyone else sees nothing here, enforced in the database.
insert into cwems.permissions(code, description) values ('accounts.central_view','See total ministry funding, central balance and all donors') on conflict (code) do nothing;
insert into cwems.role_permissions(role, permission) select r, 'accounts.central_view' from unnest(array['project_director','founder','co_founder','accounts_officer']::cwems.app_role[]) r on conflict do nothing;

create table if not exists cwems.donors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''), donor_type text not null default 'Other' check (donor_type in ('Individual','Organisation','Church','Government','Other')),
  contact text, notes text, created_by uuid default auth.uid() references auth.users(id), created_at timestamptz not null default now());
create unique index if not exists uq_donor_name on cwems.donors(lower(btrim(name)));
create table if not exists cwems.funding_receipts (
  id uuid primary key default gen_random_uuid(), receipt_no text not null unique,
  date_received date not null check (date_received <= current_date),
  donor_id uuid not null references cwems.donors(id),
  funding_source text not null check (btrim(funding_source) <> ''), project_name text,
  amount_zmw numeric(14,2) not null check (amount_zmw > 0), currency text not null default 'ZMW' check (currency = 'ZMW'),
  payment_method text, bank_reference text, receipt_number text, description text,
  status text not null default 'recorded' check (status in ('recorded','confirmed','reversed')),
  recorded_by uuid default auth.uid() references auth.users(id), confirmed_by uuid references auth.users(id), confirmed_at timestamptz,
  reversal_reason text, legacy_txn_id uuid unique, created_at timestamptz not null default now(),
  constraint fr_confirmer_not_recorder check (confirmed_by is null or confirmed_by is distinct from recorded_by or legacy_txn_id is not null));
create unique index if not exists uq_fr_bank on cwems.funding_receipts(lower(btrim(bank_reference))) where nullif(btrim(bank_reference),'') is not null and status <> 'reversed';
create unique index if not exists uq_fr_rcpt on cwems.funding_receipts(lower(btrim(receipt_number))) where nullif(btrim(receipt_number),'') is not null and status <> 'reversed';
create table if not exists cwems.funding_documents (
  id uuid primary key default gen_random_uuid(), receipt_id uuid not null references cwems.funding_receipts(id),
  path text not null unique, file_name text not null, file_type text, file_size int, uploaded_by uuid default auth.uid(), created_at timestamptz not null default now());
alter table cwems.donors enable row level security; alter table cwems.funding_receipts enable row level security; alter table cwems.funding_documents enable row level security;
drop policy if exists p_don_r on cwems.donors; create policy p_don_r on cwems.donors for select to authenticated using (cwems.has_permission('accounts.central_view'));
drop policy if exists p_fr_r on cwems.funding_receipts; create policy p_fr_r on cwems.funding_receipts for select to authenticated using (cwems.has_permission('accounts.central_view'));
drop policy if exists p_fd_r on cwems.funding_documents; create policy p_fd_r on cwems.funding_documents for select to authenticated using (cwems.has_permission('accounts.central_view'));
revoke all on cwems.donors, cwems.funding_receipts, cwems.funding_documents from anon, authenticated;
grant select on cwems.donors, cwems.funding_receipts, cwems.funding_documents to authenticated;
do $$ declare t text; begin foreach t in array array['donors','funding_receipts','funding_documents'] loop
  execute format('drop trigger if exists trg_%1$s_nodel on cwems.%1$s', t);
  execute format('create trigger trg_%1$s_nodel before delete on cwems.%1$s for each row execute function cwems.block_change()', t);
  execute format('drop trigger if exists trg_audit_%1$s on cwems.%1$s', t);
  execute format('create trigger trg_audit_%1$s after insert or update or delete on cwems.%1$s for each row execute function cwems.audit_trigger()', t);
end loop; end $$;

-- Central balance = confirmed funding received - allocations (allocations arrive in stage 2).
create or replace function cwems.central_balance() returns numeric language sql stable security definer set search_path = cwems, public as $$
  select coalesce((select sum(amount_zmw) from cwems.funding_receipts where status = 'confirmed'), 0) $$;

create or replace function cwems.add_donor(p_name text, p_type text, p_contact text, p_notes text) returns uuid
language plpgsql security definer set search_path = cwems, public as $$
declare v uuid; begin
  if not cwems.has_permission('finance.record') then raise exception 'Not permitted' using errcode='42501'; end if;
  if coalesce(btrim(p_name),'') = '' then raise exception 'Please give the donor name'; end if;
  insert into cwems.donors(name, donor_type, contact, notes) values (btrim(p_name), coalesce(nullif(p_type,''),'Other'), nullif(btrim(p_contact),''), nullif(btrim(p_notes),'')) returning id into v;
  return v;
exception when unique_violation then raise exception 'DUPLICATE: that donor is already on the list'; end $$;

create or replace function cwems.record_funding(p_date date, p_donor uuid, p_source text, p_project text, p_amount numeric, p_method text, p_bank_ref text, p_receipt text, p_desc text) returns jsonb
language plpgsql security definer set search_path = cwems, public as $$
declare v_n int; v_no text; v uuid; begin
  if not cwems.has_permission('finance.record') then raise exception 'Not permitted' using errcode='42501'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'The amount must be more than zero'; end if;
  if not exists (select 1 from cwems.donors where id = p_donor) then raise exception 'Choose a donor first'; end if;
  insert into cwems.record_counters(tab, yr, last_value) values ('funding', extract(year from current_date)::int, 1)
    on conflict (tab, yr) do update set last_value = cwems.record_counters.last_value + 1 returning last_value into v_n;
  v_no := 'FR-' || extract(year from current_date)::int || '-' || lpad(v_n::text, 4, '0');
  insert into cwems.funding_receipts(receipt_no, date_received, donor_id, funding_source, project_name, amount_zmw, payment_method, bank_reference, receipt_number, description)
  values (v_no, coalesce(p_date, current_date), p_donor, btrim(p_source), nullif(btrim(p_project),''), p_amount, nullif(btrim(p_method),''), nullif(btrim(p_bank_ref),''), nullif(btrim(p_receipt),''), nullif(btrim(p_desc),'')) returning id into v;
  return jsonb_build_object('id', v, 'receipt_no', v_no);
exception when unique_violation then raise exception 'DUPLICATE: that bank reference or receipt number was already recorded'; end $$;

create or replace function cwems.confirm_receipt(p_id uuid) returns void
language plpgsql security definer set search_path = cwems, public as $$
declare r cwems.funding_receipts; begin
  if not cwems.has_permission('finance.approve') then raise exception 'Not permitted' using errcode='42501'; end if;
  select * into r from cwems.funding_receipts where id = p_id for update;
  if r.id is null then raise exception 'Receipt not found'; end if;
  if r.status <> 'recorded' then raise exception 'This receipt is already %', r.status; end if;
  if r.recorded_by = auth.uid() then raise exception 'The person who recorded the money cannot confirm it. Ask another officer.'; end if;
  update cwems.funding_receipts set status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now() where id = p_id;
end $$;

create or replace function cwems.reverse_receipt(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = cwems, public as $$
declare r cwems.funding_receipts; begin
  if not cwems.has_permission('finance.approve') then raise exception 'Not permitted' using errcode='42501'; end if;
  if coalesce(btrim(p_reason),'') = '' then raise exception 'Please give the reason for the correction'; end if;
  select * into r from cwems.funding_receipts where id = p_id for update;
  if r.id is null then raise exception 'Receipt not found'; end if;
  if r.status = 'reversed' then raise exception 'Already reversed'; end if;
  if r.status = 'confirmed' and cwems.central_balance() - r.amount_zmw < 0 then raise exception 'This money has already been allocated, so it cannot be reversed'; end if;
  update cwems.funding_receipts set status = 'reversed', reversal_reason = btrim(p_reason) where id = p_id;
end $$;

create or replace function cwems.add_funding_document(p_receipt uuid, p_path text, p_name text, p_type text, p_size int) returns void
language plpgsql security definer set search_path = cwems, public as $$
begin
  if not cwems.has_permission('finance.record') then raise exception 'Not permitted' using errcode='42501'; end if;
  if not exists (select 1 from cwems.funding_receipts where id = p_receipt) then raise exception 'Receipt not found'; end if;
  insert into cwems.funding_documents(receipt_id, path, file_name, file_type, file_size) values (p_receipt, p_path, p_name, p_type, p_size);
end $$;

create or replace function cwems.central_summary() returns jsonb
language plpgsql stable security definer set search_path = cwems, public as $$
declare v jsonb; begin
  if not cwems.has_permission('accounts.central_view') then raise exception 'Not permitted' using errcode='42501'; end if;
  select jsonb_build_object(
    'received', coalesce(sum(amount_zmw) filter (where status = 'confirmed'), 0),
    'received_count', count(*) filter (where status = 'confirmed'),
    'awaiting_amount', coalesce(sum(amount_zmw) filter (where status = 'recorded'), 0),
    'awaiting_count', count(*) filter (where status = 'recorded'),
    'balance', cwems.central_balance()) into v from cwems.funding_receipts;
  return v;
end $$;

-- Bring earlier approved income from the old Finance page into the central account (once; safe to repeat).
create or replace function cwems.merge_old_finance() returns int
language plpgsql security definer set search_path = cwems, public as $$
declare t record; d uuid; n int := 0; v_n int; begin
  if not cwems.has_permission('settings.manage') then raise exception 'Not permitted' using errcode='42501'; end if;
  select id into d from cwems.donors where lower(name) = 'earlier finance records';
  if d is null then insert into cwems.donors(name, donor_type, notes) values ('Earlier finance records', 'Other', 'Income entered on the old Finance page before the Accounts module') returning id into d; end if;
  for t in select * from cwems.finance_transactions where kind = 'income' and status = 'approved' and not exists (select 1 from cwems.funding_receipts f where f.legacy_txn_id = finance_transactions.id) order by created_at loop
    insert into cwems.record_counters(tab, yr, last_value) values ('funding', extract(year from current_date)::int, 1)
      on conflict (tab, yr) do update set last_value = cwems.record_counters.last_value + 1 returning last_value into v_n;
    insert into cwems.funding_receipts(receipt_no, date_received, donor_id, funding_source, amount_zmw, description, status, recorded_by, confirmed_by, confirmed_at, legacy_txn_id)
    values ('FR-' || extract(year from current_date)::int || '-' || lpad(v_n::text, 4, '0'), t.txn_date, d, coalesce(nullif(t.counterparty,''), t.category), t.amount_zmw, t.description, 'confirmed', t.recorded_by, t.approved_by, now(), t.id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function cwems.central_balance(), cwems.add_donor(text,text,text,text), cwems.record_funding(date,uuid,text,text,numeric,text,text,text,text), cwems.confirm_receipt(uuid), cwems.reverse_receipt(uuid,text), cwems.add_funding_document(uuid,text,text,text,int), cwems.central_summary(), cwems.merge_old_finance() from public, anon;
grant execute on function cwems.central_balance(), cwems.add_donor(text,text,text,text), cwems.record_funding(date,uuid,text,text,numeric,text,text,text,text), cwems.confirm_receipt(uuid), cwems.reverse_receipt(uuid,text), cwems.add_funding_document(uuid,text,text,text,int), cwems.central_summary(), cwems.merge_old_finance() to authenticated;

do $$ begin
  if to_regclass('storage.objects') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('accounts-docs','accounts-docs', false, 10485760, array['image/jpeg','image/png','image/webp','application/pdf'])
    on conflict (id) do update set public=false, file_size_limit=10485760, allowed_mime_types=excluded.allowed_mime_types;
    drop policy if exists adoc_upload on storage.objects;
    create policy adoc_upload on storage.objects for insert to authenticated with check (bucket_id='accounts-docs' and (storage.foldername(name))[1] = auth.uid()::text and cwems.has_permission('finance.record'));
    drop policy if exists adoc_read on storage.objects;
    create policy adoc_read on storage.objects for select to authenticated using (bucket_id='accounts-docs' and exists (select 1 from cwems.funding_documents d where d.path = name) and cwems.has_permission('accounts.central_view'));
  end if;
end $$;
-- After running: Settings > Data API: expose tables donors, funding_receipts, funding_documents and functions central_balance, add_donor, record_funding, confirm_receipt, reverse_receipt, add_funding_document, central_summary, merge_old_finance. Then run alone:
notify pgrst, 'reload schema';
