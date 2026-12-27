-- STEP 18: Clear data (Project Director only). Clears test or old records, one group at a time or everything.
-- Never touches: staff accounts, positions, access rights, system settings, and the audit log (which also records every clearing).
create or replace function cwems.clear_groups() returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'widows',       array['module_records','record_counters','beneficiary_documents','registration_review','post_graduation_checks','graduations','testimonials','follow_ups','businesses','business_plans','assessments','training_assessments','training_attendance','food_distributions','welfare_payments','enrolments','consent_records','beneficiary_programmes','beneficiary_profiles','beneficiary_households','beneficiary_identifiers','beneficiaries','beneficiary_counters'],
    'mobilisation', array['mobilisation_contacts'],
    'enrolments',   array['enrolments'],
    'training',     array['training_assessments','training_attendance','training_sessions'],
    'welfare',      array['welfare_payments'],
    'food',         array['food_distributions'],
    'finance',      array['finance_transactions'],
    'budgets',      array['budgets'],
    'business',     array['businesses','business_plans'],
    'followups',    array['follow_ups'],
    'testimonials', array['testimonials'],
    'graduation',   array['post_graduation_checks','graduations'],
    'cohorts',      array['programme_cohorts'],
    'changes',      array['change_requests'],
    'messages',     array['messages','chat_reads','chat_state']) $$;

create or replace function cwems.clear_counts() returns jsonb
language plpgsql security definer set search_path = cwems, public as $$
declare g text; t text; r jsonb := '{}'; n bigint; tot bigint;
begin
  if not exists (select 1 from cwems.profiles where id = auth.uid() and is_active and role = 'project_director') then raise exception 'Only the Project Director can clear data' using errcode='42501'; end if;
  for g in select jsonb_object_keys(cwems.clear_groups()) loop
    tot := 0;
    for t in select jsonb_array_elements_text(cwems.clear_groups()->g) loop
      if t <> 'beneficiary_counters' and t <> 'chat_state' and to_regclass('cwems.'||t) is not null then execute format('select count(*) from cwems.%I', t) into n; tot := tot + n; end if;
    end loop;
    r := r || jsonb_build_object(g, tot);
  end loop;
  return r;
end $$;

create or replace function cwems.clear_data(p_scope text, p_confirm text) returns jsonb
language plpgsql security definer set search_path = cwems, public as $$
declare tabs text[]; t text; n bigint; cnt jsonb := '{}'; a text[] := '{}'; g text;
begin
  if not exists (select 1 from cwems.profiles where id = auth.uid() and is_active and role = 'project_director') then raise exception 'Only the Project Director can clear data' using errcode='42501'; end if;
  if p_scope = 'all' then
    if btrim(coalesce(p_confirm,'')) <> 'DELETE ALL DATA' then raise exception 'Type DELETE ALL DATA to confirm'; end if;
    for g in select jsonb_object_keys(cwems.clear_groups()) loop
      for t in select jsonb_array_elements_text(cwems.clear_groups()->g) loop if not (t = any(a)) and to_regclass('cwems.'||t) is not null then a := a || t; end if; end loop;
    end loop;
    foreach t in array a loop execute format('select count(*) from cwems.%I', t) into n; cnt := cnt || jsonb_build_object(t, n); end loop;
    execute 'truncate table ' || (select string_agg(format('cwems.%I', x), ', ') from unnest(a) x);
  else
    if not (cwems.clear_groups() ? p_scope) then raise exception 'Unknown group'; end if;
    if btrim(coalesce(p_confirm,'')) <> 'DELETE' then raise exception 'Type DELETE to confirm'; end if;
    select array(select x from jsonb_array_elements_text(cwems.clear_groups()->p_scope) x where to_regclass('cwems.'||x) is not null) into tabs;
    foreach t in array tabs loop execute format('alter table cwems.%I disable trigger user', t); end loop;
    begin
      foreach t in array tabs loop
        execute format('delete from cwems.%I', t); get diagnostics n = row_count; cnt := cnt || jsonb_build_object(t, n);
      end loop;
    exception when foreign_key_violation then
      raise exception 'Other records still depend on this data. Clear those first (or use Clear everything).';
    end;
    foreach t in array tabs loop execute format('alter table cwems.%I enable trigger user', t); end loop;
  end if;
  insert into cwems.audit_logs(user_id, action, table_name, record_id, new_value, reason)
  values (auth.uid(), 'CLEAR', p_scope, null, cnt, 'Data cleared by the Project Director');
  return cnt;
end $$;
revoke all on function cwems.clear_groups(), cwems.clear_counts(), cwems.clear_data(text,text) from public, anon;
grant execute on function cwems.clear_groups(), cwems.clear_counts(), cwems.clear_data(text,text) to authenticated;
-- After running: Settings > Data API: expose functions clear_counts, clear_data, clear_groups. Then run alone:
notify pgrst, 'reload schema';
