-- SUPER-AI1 B2.C2.A4 REVIEW ONLY. Exact ordinary order paths kept; no order authority for governed RFQs.
-- Install after A1/A2/A3 only in the disposable fixture, never as an operational migration.
DO $source_gate$ BEGIN
  if current_database()<>'postgres' or current_user<>'postgres' or session_user<>'postgres'
    or to_regprocedure('private.super_ai1_c2_require_legacy(uuid)') is null
    or to_regprocedure('public.rfqh6_supplier_delivery_preflight(text,uuid,text,text,text)') is null
    or (select p.prosrc from pg_proc p where p.oid=to_regprocedure('private.super_ai1_c2_pin_guard()')) is distinct from '
begin
  if tg_op in (''DELETE'',''TRUNCATE'') then raise exception ''C2_PIN_PERMANENT'' using errcode=''42501''; end if;
  if tg_op=''UPDATE'' then
    if (to_jsonb(new)-''revoked_at'') is distinct from (to_jsonb(old)-''revoked_at'')
       or old.revoked_at is not null or new.revoked_at is null or new.revoked_at>clock_timestamp()
    then raise exception ''C2_PIN_IMMUTABLE'' using errcode=''42501''; end if;
    return new;
  end if;
  if current_setting(''transaction_isolation'')<>''read committed'' then raise exception ''C2_ISOLATION'' using errcode=''40001''; end if;
  perform 1 from public.buyer_rfq_campaigns c where c.id=new.rfq_id and c.owner_user_id=new.actor_id
    and c.organization_id=new.organization_id and c.status in (''draft'',''ready'') and c.marketplace_request_id is null for update nowait;
  if not found or new.revoked_at is not null or new.expires_at<=clock_timestamp()
    or exists(select 1 from public.buyer_rfq_dispatches where rfq_id=new.rfq_id)
    or exists(select 1 from rfqh_assisted_private.review_grants where rfq_id=new.rfq_id)
    or exists(select 1 from private.super_ai1_e1b2_confirmations where rfq_id=new.rfq_id)
  then raise exception ''C2_PIN_PRECONDITION'' using errcode=''42501''; end if;
  return new;
end;
'
  then raise exception 'C2A4_BOUNDARY_REQUIRED' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh7_confirm_award_impl(uuid,text,jsonb)') and md5(p.prosrc)='c9dc4ea1cd8fa8eac43bcfb1d862fd94' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2A4_ORDER_SOURCE_DRIFT private.rfqh7_confirm_award_impl(uuid,text,jsonb)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh9_prepare_issue_impl(uuid,text,text,text,timestamp with time zone)') and md5(p.prosrc)='015cdf650f0188fe686d79554553c106' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2A4_ORDER_SOURCE_DRIFT private.rfqh9_prepare_issue_impl(uuid,text,text,text,timestamp with time zone)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh7_link_commercial_order_impl(uuid,uuid)') and md5(p.prosrc)='2f730fcefa9144a8c5efe80577db1d17' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2A4_ORDER_SOURCE_DRIFT private.rfqh7_link_commercial_order_impl(uuid,uuid)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh9_update_po_terms_impl(uuid,text,text,date,integer,text)') and md5(p.prosrc)='6cb56e00316ff350cc26d292fb2d1a5e' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2A4_ORDER_SOURCE_DRIFT private.rfqh9_update_po_terms_impl(uuid,text,text,date,integer,text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh9_mark_issue_delivery_impl(uuid,text,text,text,text)') and md5(p.prosrc)='ad3d72004c239950b5c5764c3d010e33' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2A4_ORDER_SOURCE_DRIFT private.rfqh9_mark_issue_delivery_impl(uuid,text,text,text,text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('rfqh_secure.rfqh9_supplier_decide_impl(text,text,text,date,text)') and md5(p.prosrc)='97dbe545ca9f38cec37d6d0cf4bf4a64' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=true and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2A4_ORDER_SOURCE_DRIFT rfqh_secure.rfqh9_supplier_decide_impl(text,text,text,date,text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh13_request_approval_impl(uuid,text,uuid,text,jsonb)') and md5(p.prosrc)='eab357552c73d9347eacb9b20fc89406' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=true and has_function_privilege('service_role',p.oid,'execute')=true) then raise exception 'C2A4_ORDER_SOURCE_DRIFT private.rfqh13_request_approval_impl(uuid,text,uuid,text,jsonb)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh13_decide_approval_impl(uuid,text,text)') and md5(p.prosrc)='9bbc11aa38ebf4b8128a7b82029edd6e' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=true and has_function_privilege('service_role',p.oid,'execute')=true) then raise exception 'C2A4_ORDER_SOURCE_DRIFT private.rfqh13_decide_approval_impl(uuid,text,text)' using errcode='55000'; end if;
  if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname in ('buyer_procurement_approvals','buyer_purchase_order_drafts','buyer_purchase_order_lines','buyer_purchase_order_supplier_responses','buyer_purchase_order_version_lines','buyer_purchase_order_versions','buyer_rfq_award_allocations','buyer_rfq_awards') and c.relkind='r' and c.relrowsecurity
      and pg_get_userbyid(c.relowner)='postgres'
      and not has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE')
      and not has_table_privilege('anon',c.oid,'INSERT,UPDATE,DELETE'))<>8
  then raise exception 'C2A4_ORDER_TABLE_DRIFT' using errcode='55000'; end if;
END $source_gate$;

create or replace function private.super_ai1_c2_pin_guard()
returns trigger language plpgsql volatile security invoker set search_path='' set lock_timeout='1500ms' as $c2$
begin
  if tg_op in ('DELETE','TRUNCATE') then raise exception 'C2_PIN_PERMANENT' using errcode='42501'; end if;
  if tg_op='UPDATE' then
    if (to_jsonb(new)-'revoked_at') is distinct from (to_jsonb(old)-'revoked_at')
       or old.revoked_at is not null or new.revoked_at is null or new.revoked_at>clock_timestamp()
    then raise exception 'C2_PIN_IMMUTABLE' using errcode='42501'; end if;
    return new;
  end if;
  if current_setting('transaction_isolation')<>'read committed' then raise exception 'C2_ISOLATION' using errcode='40001'; end if;
  perform 1 from public.buyer_rfq_campaigns c where c.id=new.rfq_id and c.owner_user_id=new.actor_id
    and c.organization_id=new.organization_id and c.status in ('draft','ready') and c.marketplace_request_id is null for update nowait;
  if not found or new.revoked_at is not null or new.expires_at<=clock_timestamp()
    or exists(select 1 from public.buyer_rfq_dispatches where rfq_id=new.rfq_id)
    or exists(select 1 from rfqh_assisted_private.review_grants where rfq_id=new.rfq_id)
    or exists(select 1 from private.super_ai1_e1b2_confirmations where rfq_id=new.rfq_id)
    or exists(select 1 from public.buyer_rfq_awards where rfq_id=new.rfq_id)
    or exists(select 1 from public.buyer_purchase_order_drafts where rfq_id=new.rfq_id)
    or exists(select 1 from public.buyer_purchase_order_versions where rfq_id=new.rfq_id)
    or exists(select 1 from public.buyer_procurement_approvals where rfq_id=new.rfq_id)
  then raise exception 'C2_PIN_PRECONDITION' using errcode='42501'; end if;
  return new;
end;
$c2$;

-- Body-only guard at canonical order ingress, preserving OID, ACL and existing approvals.
CREATE OR REPLACE FUNCTION private.rfqh7_confirm_award_impl(p_rfq_id uuid, p_reason text, p_allocations jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid:=auth.uid();
  v_campaign public.buyer_rfq_campaigns%rowtype;
  v_award public.buyer_rfq_awards%rowtype;
  v_alloc jsonb;
  v_line public.buyer_distinta_lines%rowtype;
  v_supplier public.buyer_rfq_suppliers%rowtype;
  v_quote public.buyer_rfq_quotes%rowtype;
  v_quote_line public.buyer_rfq_quote_lines%rowtype;
  v_awarded_tonnes numeric;
  v_offered_tonnes numeric;
  v_awarded_meters numeric;
  v_existing_line_award numeric;
  v_line_total numeric;
  v_target_total numeric;
  v_total_eur numeric;
  v_total_tonnes numeric;
  v_target_eur numeric;
  v_supplier_count integer;
  v_line_count integer;
  v_mode text;
  v_po_id uuid;
  v_po_seq integer:=0;
  v_po record;
  v_po_json jsonb:='[]'::jsonb;
  v_reason text;
  v_approval_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  v_reason:=btrim(coalesce(p_reason,''));
  if char_length(v_reason)<3 or char_length(v_reason)>2000 then
    raise exception 'Award reason must be between 3 and 2000 characters';
  end if;

  if jsonb_typeof(coalesce(p_allocations,'[]'::jsonb))<>'array'
    or jsonb_array_length(coalesce(p_allocations,'[]'::jsonb))=0 then
    raise exception 'At least one award allocation is required';
  end if;

  if jsonb_array_length(p_allocations)>500 then
    raise exception 'Too many award allocations';
  end if;

  select * into v_campaign
  from public.buyer_rfq_campaigns r
  where r.id=p_rfq_id
    and r.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'RFQ not found or not accessible' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(p_rfq_id);

  if v_campaign.status not in('launched','collecting') then
    raise exception 'RFQ is not eligible for award';
  end if;

  if exists(select 1 from public.buyer_rfq_awards a where a.rfq_id=p_rfq_id) then
    raise exception 'RFQ award is already confirmed';
  end if;

  v_approval_id:=private.rfqh13_assert_award_approval(
    p_rfq_id,v_reason,p_allocations
  );

  select count(*)::int,coalesce(sum(l.line_tonnes),0)::numeric,
    case when count(*) filter(where l.target_eur_t is null)>0 then null else sum(l.target_total_eur)::numeric end
  into v_line_count,v_total_tonnes,v_target_eur
  from public.buyer_distinta_lines l
  where l.distinta_id=v_campaign.source_distinta_id;

  if v_line_count<=0 then
    raise exception 'RFQ has no source lines';
  end if;

  insert into public.buyer_rfq_awards(
    rfq_id,owner_user_id,organization_id,award_mode,reason,line_count,
    supplier_count,total_tonnes,total_eur,target_total_eur,savings_eur,savings_pct
  ) values(
    p_rfq_id,v_user_id,v_campaign.organization_id,'split',v_reason,v_line_count,
    1,v_total_tonnes,0,v_target_eur,null,null
  )
  returning * into v_award;

  for v_alloc in select value from jsonb_array_elements(p_allocations)
  loop
    if nullif(v_alloc->>'line_id','') is null
      or nullif(v_alloc->>'supplier_id','') is null
      or nullif(v_alloc->>'awarded_tonnes','') is null then
      raise exception 'Award allocation requires line, supplier and awarded tonnes';
    end if;

    v_awarded_tonnes:=(v_alloc->>'awarded_tonnes')::numeric;
    if v_awarded_tonnes<=0 then
      raise exception 'Awarded tonnes must be positive';
    end if;

    select * into v_line
    from public.buyer_distinta_lines l
    where l.id=(v_alloc->>'line_id')::uuid
      and l.distinta_id=v_campaign.source_distinta_id;

    if not found then
      raise exception 'Award line does not belong to this RFQ';
    end if;

    select * into v_supplier
    from public.buyer_rfq_suppliers s
    where s.id=(v_alloc->>'supplier_id')::uuid
      and s.rfq_id=p_rfq_id
      and s.owner_user_id=v_user_id;

    if not found then
      raise exception 'Award supplier does not belong to this RFQ';
    end if;

    if v_supplier.status in('declined','bounced','complained','failed','cancelled','not_awarded') then
      raise exception 'Supplier is not eligible for award';
    end if;

    select * into v_quote
    from public.buyer_rfq_quotes q
    where q.rfq_id=p_rfq_id
      and q.supplier_id=v_supplier.id
    order by q.revision_no desc
    limit 1;

    if not found or v_quote.status<>'submitted' then
      raise exception 'Supplier latest quote must be submitted before award';
    end if;

    select * into v_quote_line
    from public.buyer_rfq_quote_lines ql
    where ql.quote_id=v_quote.id
      and ql.rfq_line_id=v_line.id;

    if not found or v_quote_line.response_status<>'quoted'
      or v_quote_line.normalized_eur_t is null
      or v_quote_line.normalized_eur_m is null then
      raise exception 'Selected supplier did not submit a comparable quote for this line';
    end if;

    v_offered_tonnes:=case
      when v_quote_line.offered_quantity is null then v_line.line_tonnes
      when v_quote_line.offered_quantity_mode='tonnes' then v_quote_line.offered_quantity
      when v_quote_line.offered_quantity_mode='meters' then v_quote_line.offered_quantity*v_line.weight_kg_m/1000
      when v_quote_line.offered_quantity_mode='bars'
        and v_line.bar_length_m is not null
        then v_quote_line.offered_quantity*v_line.bar_length_m*v_line.weight_kg_m/1000
      else v_line.line_tonnes
    end;

    if v_offered_tonnes is null or v_offered_tonnes<=0 then
      raise exception 'Selected supplier has no allocatable quantity for this line';
    end if;

    if v_awarded_tonnes>v_offered_tonnes+0.000001 then
      raise exception 'Award exceeds supplier offered quantity on line %',v_line.line_position;
    end if;

    select coalesce(sum(a.awarded_tonnes),0)
    into v_existing_line_award
    from public.buyer_rfq_award_allocations a
    where a.award_id=v_award.id
      and a.rfq_line_id=v_line.id;

    if v_existing_line_award+v_awarded_tonnes>v_line.line_tonnes+0.000001 then
      raise exception 'Award exceeds requested quantity on line %',v_line.line_position;
    end if;

    if exists(
      select 1
      from public.buyer_rfq_award_allocations a
      where a.award_id=v_award.id
        and a.rfq_line_id=v_line.id
        and a.supplier_id=v_supplier.id
    ) then
      raise exception 'Duplicate supplier allocation on line %',v_line.line_position;
    end if;

    v_awarded_meters:=case
      when v_line.weight_kg_m>0 then v_awarded_tonnes*1000/v_line.weight_kg_m
      else 0 end;
    v_line_total:=round(v_quote_line.normalized_eur_t*v_awarded_tonnes,2);
    v_target_total:=round(v_line.target_eur_t*v_awarded_tonnes,2);

    insert into public.buyer_rfq_award_allocations(
      award_id,rfq_id,rfq_line_id,supplier_id,quote_id,quote_line_id,
      owner_user_id,organization_id,line_position,description,
      awarded_tonnes,awarded_meters,unit_eur_t,unit_eur_m,line_total_eur,
      target_eur_t,target_total_eur,savings_eur,lead_time_days,delivery_date
    ) values(
      v_award.id,p_rfq_id,v_line.id,v_supplier.id,v_quote.id,v_quote_line.id,
      v_user_id,v_campaign.organization_id,v_line.line_position,v_line.description,
      v_awarded_tonnes,v_awarded_meters,v_quote_line.normalized_eur_t,
      v_quote_line.normalized_eur_m,v_line_total,v_line.target_eur_t,
      v_target_total,round(v_target_total-v_line_total,2),
      coalesce(v_quote_line.lead_time_days,v_quote.lead_time_days),
      coalesce(v_quote_line.delivery_date,v_quote.delivery_date)
    );
  end loop;

  if exists(
    select 1
    from public.buyer_distinta_lines l
    left join (
      select a.rfq_line_id,sum(a.awarded_tonnes) as awarded_tonnes
      from public.buyer_rfq_award_allocations a
      where a.award_id=v_award.id
      group by a.rfq_line_id
    ) x on x.rfq_line_id=l.id
    where l.distinta_id=v_campaign.source_distinta_id
      and abs(coalesce(x.awarded_tonnes,0)-l.line_tonnes)>0.000001
  ) then
    raise exception 'Award must cover 100%% of every RFQ line';
  end if;

  select
    count(distinct a.supplier_id)::int,
    coalesce(sum(a.line_total_eur),0)::numeric,
    coalesce(sum(a.awarded_tonnes),0)::numeric
  into v_supplier_count,v_total_eur,v_total_tonnes
  from public.buyer_rfq_award_allocations a
  where a.award_id=v_award.id;

  v_mode:=case when v_supplier_count=1 then 'full' else 'split' end;

  update public.buyer_rfq_awards
  set award_mode=v_mode,
      supplier_count=v_supplier_count,
      total_tonnes=v_total_tonnes,
      total_eur=round(v_total_eur,2),
      savings_eur=round(v_target_eur-v_total_eur,2),
      savings_pct=case when v_target_eur>0 then ((v_target_eur-v_total_eur)/v_target_eur)*100 else null end
  where id=v_award.id
  returning * into v_award;

  for v_po in
    select
      a.supplier_id,
      min(a.quote_id::text)::uuid as quote_id,
      sum(a.awarded_tonnes)::numeric as total_tonnes,
      sum(a.line_total_eur)::numeric as total_eur
    from public.buyer_rfq_award_allocations a
    where a.award_id=v_award.id
    group by a.supplier_id
    order by a.supplier_id
  loop
    v_po_seq:=v_po_seq+1;

    select * into v_supplier
    from public.buyer_rfq_suppliers s where s.id=v_po.supplier_id;

    select * into v_quote
    from public.buyer_rfq_quotes q where q.id=v_po.quote_id;

    insert into public.buyer_purchase_order_drafts(
      award_id,rfq_id,supplier_id,quote_id,owner_user_id,organization_id,
      po_draft_ref,supplier_name_snapshot,supplier_email_snapshot,
      supplier_company_id,supplier_network_company_id,supplier_organization_id,
      quote_revision_no,incoterm,payment_terms,validity_until,lead_time_days,
      delivery_date,total_tonnes,total_eur,notes
    ) values(
      v_award.id,p_rfq_id,v_supplier.id,v_quote.id,v_user_id,v_campaign.organization_id,
      'PO-'||upper(substr(replace(v_award.id::text,'-',''),1,8))||'-'||lpad(v_po_seq::text,2,'0'),
      v_supplier.supplier_name,v_supplier.supplier_email_normalized,
      v_supplier.supplier_company_id,v_supplier.supplier_network_company_id,
      v_supplier.supplier_organization_id,v_quote.revision_no,v_quote.incoterm,
      v_quote.payment_terms,v_quote.validity_until,v_quote.lead_time_days,
      v_quote.delivery_date,round(v_po.total_tonnes,6),round(v_po.total_eur,2),
      'Generato da RFQ award '||v_award.id::text||'. Bozza: nessun ordine è stato inviato automaticamente.'
    )
    returning id into v_po_id;

    insert into public.buyer_purchase_order_lines(
      po_draft_id,award_allocation_id,rfq_line_id,owner_user_id,organization_id,
      line_position,description,standard_code,grade_code,finish_code,
      awarded_tonnes,awarded_meters,unit_eur_t,unit_eur_m,line_total_eur,
      lead_time_days,delivery_date
    )
    select
      v_po_id,a.id,a.rfq_line_id,v_user_id,v_campaign.organization_id,
      a.line_position,a.description,l.standard_code,l.grade_code,l.finish_code,
      a.awarded_tonnes,a.awarded_meters,a.unit_eur_t,a.unit_eur_m,a.line_total_eur,
      a.lead_time_days,a.delivery_date
    from public.buyer_rfq_award_allocations a
    join public.buyer_distinta_lines l on l.id=a.rfq_line_id
    where a.award_id=v_award.id
      and a.supplier_id=v_supplier.id
    order by a.line_position;

    v_po_json:=v_po_json||jsonb_build_array(jsonb_build_object(
      'po_draft_id',v_po_id,
      'supplier_id',v_supplier.id,
      'supplier_name',v_supplier.supplier_name,
      'po_draft_ref','PO-'||upper(substr(replace(v_award.id::text,'-',''),1,8))||'-'||lpad(v_po_seq::text,2,'0'),
      'total_tonnes',round(v_po.total_tonnes,6),
      'total_eur',round(v_po.total_eur,2)
    ));

    perform private.rfqh3_log_event(
      p_rfq_id,v_supplier.id,v_user_id,v_campaign.organization_id,
      'purchase_order_draft_created',
      jsonb_build_object(
        'award_id',v_award.id,
        'po_draft_id',v_po_id,
        'total_tonnes',round(v_po.total_tonnes,6),
        'total_eur',round(v_po.total_eur,2)
      ),
      v_user_id
    );
  end loop;

  update public.buyer_rfq_campaigns
  set status='awarded',awarded_at=now(),updated_at=now()
  where id=p_rfq_id;

  update public.buyer_rfq_suppliers s
  set status='awarded',awarded_at=now(),updated_at=now()
  where s.rfq_id=p_rfq_id
    and exists(
      select 1 from public.buyer_rfq_award_allocations a
      where a.award_id=v_award.id and a.supplier_id=s.id
    );

  update public.buyer_rfq_suppliers s
  set status='not_awarded',updated_at=now()
  where s.rfq_id=p_rfq_id
    and s.status not in('awarded','declined','bounced','complained','failed','cancelled')
    and not exists(
      select 1 from public.buyer_rfq_award_allocations a
      where a.award_id=v_award.id and a.supplier_id=s.id
    );

  update public.buyer_rfq_negotiation_threads
  set status='closed',active_request_type=null,request_due_at=null,
      active_request_at=null,updated_at=now()
  where rfq_id=p_rfq_id
    and status<>'closed';

  perform private.rfqh3_log_event(
    p_rfq_id,null,v_user_id,v_campaign.organization_id,
    'rfq_award_confirmed',
    jsonb_build_object(
      'award_id',v_award.id,
      'award_mode',v_award.award_mode,
      'supplier_count',v_award.supplier_count,
      'line_count',v_award.line_count,
      'total_tonnes',v_award.total_tonnes,
      'total_eur',v_award.total_eur,
      'target_total_eur',v_award.target_total_eur,
      'savings_eur',v_award.savings_eur,
      'savings_pct',v_award.savings_pct,
      'reason',v_award.reason,
      'approval_id',v_approval_id
    ),
    v_user_id
  );

  perform private.rfqh13_consume_approval(v_approval_id,v_user_id);

  return jsonb_build_object(
    'award_id',v_award.id,
    'award_mode',v_award.award_mode,
    'supplier_count',v_award.supplier_count,
    'line_count',v_award.line_count,
    'total_tonnes',v_award.total_tonnes,
    'total_eur',v_award.total_eur,
    'target_total_eur',v_award.target_total_eur,
    'savings_eur',v_award.savings_eur,
    'savings_pct',v_award.savings_pct,
    'po_drafts',v_po_json
  );
end;
$function$;

CREATE OR REPLACE FUNCTION private.rfqh9_prepare_issue_impl(p_po_draft_id uuid, p_token_hash text, p_idempotency_key text, p_buyer_message text, p_confirmation_due_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid:=auth.uid();
  v_po public.buyer_purchase_order_drafts%rowtype;
  v_org public.organizations%rowtype;
  v_version_no integer;
  v_version_id uuid;
  v_snapshot jsonb;
  v_snapshot_hash text;
  v_po_number text;
  v_line_count integer;
  v_approval_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  if p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid PO token hash';
  end if;

  if nullif(btrim(coalesce(p_idempotency_key,'')),'') is null then
    raise exception 'PO issue idempotency key required';
  end if;

  if p_confirmation_due_at is not null and p_confirmation_due_at<=now() then
    raise exception 'PO confirmation deadline must be in the future';
  end if;

  if p_buyer_message is not null and char_length(p_buyer_message)>4000 then
    raise exception 'Buyer message exceeds maximum length';
  end if;

  select * into v_po
  from public.buyer_purchase_order_drafts p
  where p.id=p_po_draft_id
    and p.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'PO draft not found or not accessible' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(v_po.rfq_id);

  if v_po.status not in('draft','change_requested','supplier_rejected') then
    raise exception 'PO cannot be issued in current status';
  end if;

  v_approval_id:=private.rfqh13_assert_po_approval(
    v_po.id,p_buyer_message,p_confirmation_due_at
  );

  select * into v_org from public.organizations o where o.id=v_po.organization_id;

  select count(*)::int into v_line_count
  from public.buyer_purchase_order_lines l
  where l.po_draft_id=v_po.id;

  if v_line_count<1 then
    raise exception 'PO has no lines';
  end if;

  select coalesce(max(v.version_no),0)+1
  into v_version_no
  from public.buyer_purchase_order_versions v
  where v.po_draft_id=v_po.id;

  v_po_number:=v_po.po_draft_ref||'/V'||v_version_no::text;

  select jsonb_build_object(
    'po_draft_id',v_po.id,
    'rfq_id',v_po.rfq_id,
    'award_id',v_po.award_id,
    'po_number',v_po_number,
    'version_no',v_version_no,
    'buyer_organization_name',v_org.name,
    'buyer_organization_country',v_org.country_code,
    'supplier_name',v_po.supplier_name_snapshot,
    'supplier_email',v_po.supplier_email_snapshot,
    'currency_code',v_po.currency_code,
    'incoterm',v_po.incoterm,
    'payment_terms',v_po.payment_terms,
    'delivery_date',v_po.delivery_date,
    'lead_time_days',v_po.lead_time_days,
    'total_tonnes',v_po.total_tonnes,
    'total_eur',v_po.total_eur,
    'notes',v_po.notes,
    'lines',coalesce((
      select jsonb_agg(jsonb_build_object(
        'source_po_line_id',l.id,
        'rfq_line_id',l.rfq_line_id,
        'line_position',l.line_position,
        'description',l.description,
        'standard_code',l.standard_code,
        'grade_code',l.grade_code,
        'finish_code',l.finish_code,
        'awarded_tonnes',l.awarded_tonnes,
        'awarded_meters',l.awarded_meters,
        'unit_eur_t',l.unit_eur_t,
        'unit_eur_m',l.unit_eur_m,
        'line_total_eur',l.line_total_eur,
        'lead_time_days',l.lead_time_days,
        'delivery_date',l.delivery_date
      ) order by l.line_position)
      from public.buyer_purchase_order_lines l
      where l.po_draft_id=v_po.id
    ),'[]'::jsonb)
  ) into v_snapshot;

  v_snapshot_hash:=encode(extensions.digest(v_snapshot::text,'sha256'),'hex');

  update public.buyer_purchase_order_versions
  set status='superseded',updated_at=now()
  where po_draft_id=v_po.id
    and status in('issued','supplier_rejected','change_requested');

  insert into public.buyer_purchase_order_versions(
    po_draft_id,rfq_id,supplier_id,owner_user_id,organization_id,
    version_no,status,token_hash,idempotency_key,po_number,
    buyer_organization_name_snapshot,supplier_name_snapshot,supplier_email_snapshot,
    currency_code,incoterm,payment_terms,delivery_date,lead_time_days,
    total_tonnes,total_eur,buyer_message,notes,confirmation_due_at,
    snapshot,snapshot_sha256
  ) values(
    v_po.id,v_po.rfq_id,v_po.supplier_id,v_user_id,v_po.organization_id,
    v_version_no,'issued',p_token_hash,p_idempotency_key,v_po_number,
    v_org.name,v_po.supplier_name_snapshot,v_po.supplier_email_snapshot,
    v_po.currency_code,v_po.incoterm,v_po.payment_terms,v_po.delivery_date,v_po.lead_time_days,
    v_po.total_tonnes,v_po.total_eur,nullif(btrim(coalesce(p_buyer_message,'')),''),
    v_po.notes,p_confirmation_due_at,v_snapshot,v_snapshot_hash
  )
  returning id into v_version_id;

  insert into public.buyer_purchase_order_version_lines(
    po_version_id,source_po_line_id,rfq_line_id,owner_user_id,organization_id,
    line_position,description,standard_code,grade_code,finish_code,
    awarded_tonnes,awarded_meters,unit_eur_t,unit_eur_m,line_total_eur,
    lead_time_days,delivery_date
  )
  select
    v_version_id,l.id,l.rfq_line_id,v_user_id,v_po.organization_id,
    l.line_position,l.description,l.standard_code,l.grade_code,l.finish_code,
    l.awarded_tonnes,l.awarded_meters,l.unit_eur_t,l.unit_eur_m,l.line_total_eur,
    l.lead_time_days,l.delivery_date
  from public.buyer_purchase_order_lines l
  where l.po_draft_id=v_po.id
  order by l.line_position;

  update public.buyer_purchase_order_drafts
  set status='issued',issued_at=now(),updated_at=now()
  where id=v_po.id;

  perform private.rfqh3_log_event(
    v_po.rfq_id,v_po.supplier_id,v_user_id,v_po.organization_id,
    'purchase_order_issued',
    jsonb_build_object(
      'po_draft_id',v_po.id,
      'po_version_id',v_version_id,
      'version_no',v_version_no,
      'po_number',v_po_number,
      'snapshot_sha256',v_snapshot_hash,
      'confirmation_due_at',p_confirmation_due_at,
      'approval_id',v_approval_id
    ),
    v_user_id
  );

  perform private.rfqh13_consume_approval(v_approval_id,v_user_id);

  return jsonb_build_object(
    'po_draft_id',v_po.id,
    'po_version_id',v_version_id,
    'version_no',v_version_no,
    'po_number',v_po_number,
    'snapshot_sha256',v_snapshot_hash,
    'supplier_name',v_po.supplier_name_snapshot,
    'supplier_email',v_po.supplier_email_snapshot,
    'buyer_organization_name',v_org.name,
    'confirmation_due_at',p_confirmation_due_at
  );
end;
$function$;

create or replace function private.rfqh7_link_commercial_order_impl(
  p_po_draft_id uuid,
  p_order_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user_id uuid:=auth.uid();
  v_po public.buyer_purchase_order_drafts%rowtype;
  v_order public.orders%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  select * into v_po
  from public.buyer_purchase_order_drafts p
  where p.id=p_po_draft_id
    and p.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'PO draft not found or not accessible' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(v_po.rfq_id);

  select * into v_order
  from public.orders o
  where o.id=p_order_id
    and o.organization_id=v_po.organization_id;

  if not found then
    raise exception 'Commercial order not found in the same organization';
  end if;

  if not public.is_organization_member(v_po.organization_id,false) then
    raise exception 'Organization access required' using errcode='42501';
  end if;

  update public.buyer_purchase_order_drafts
  set commercial_order_id=p_order_id,updated_at=now()
  where id=v_po.id;

  perform private.rfqh3_log_event(
    v_po.rfq_id,v_po.supplier_id,v_user_id,v_po.organization_id,
    'purchase_order_commercial_order_linked',
    jsonb_build_object(
      'po_draft_id',v_po.id,
      'commercial_order_id',p_order_id
    ),
    v_user_id
  );

  return jsonb_build_object(
    'po_draft_id',v_po.id,
    'commercial_order_id',p_order_id
  );
end;
$$;

create or replace function private.rfqh9_update_po_terms_impl(
  p_po_draft_id uuid,
  p_incoterm text,
  p_payment_terms text,
  p_delivery_date date,
  p_lead_time_days integer,
  p_notes text
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user_id uuid:=auth.uid();
  v_po public.buyer_purchase_order_drafts%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  select * into v_po
  from public.buyer_purchase_order_drafts p
  where p.id=p_po_draft_id
    and p.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'PO draft not found or not accessible' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(v_po.rfq_id);

  if v_po.status not in('draft','change_requested','supplier_rejected') then
    raise exception 'PO terms cannot be changed in current status';
  end if;

  if p_lead_time_days is not null and (p_lead_time_days<0 or p_lead_time_days>3650) then
    raise exception 'Lead time is not valid';
  end if;

  if p_notes is not null and char_length(p_notes)>4000 then
    raise exception 'PO notes exceed maximum length';
  end if;

  update public.buyer_purchase_order_drafts
  set incoterm=nullif(btrim(coalesce(p_incoterm,'')),''),
      payment_terms=nullif(btrim(coalesce(p_payment_terms,'')),''),
      delivery_date=p_delivery_date,
      lead_time_days=p_lead_time_days,
      notes=nullif(btrim(coalesce(p_notes,'')),''),
      status='draft',
      updated_at=now()
  where id=v_po.id;

  perform private.rfqh3_log_event(
    v_po.rfq_id,v_po.supplier_id,v_user_id,v_po.organization_id,
    'purchase_order_terms_updated',
    jsonb_build_object('po_draft_id',v_po.id),
    v_user_id
  );

  return jsonb_build_object('po_draft_id',v_po.id,'status','draft');
end;
$$;

create or replace function private.rfqh9_mark_issue_delivery_impl(
  p_po_version_id uuid,
  p_status text,
  p_provider text,
  p_provider_message_id text,
  p_error text
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user_id uuid:=auth.uid();
  v_version public.buyer_purchase_order_versions%rowtype;
  v_status text:=lower(btrim(coalesce(p_status,'')));
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  if v_status not in('sent','failed','skipped') then
    raise exception 'Invalid PO delivery status';
  end if;

  select * into v_version
  from public.buyer_purchase_order_versions v
  where v.id=p_po_version_id
    and v.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'PO version not found or not accessible' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(v_version.rfq_id);

  update public.buyer_purchase_order_versions
  set delivery_status=v_status,
      provider=nullif(btrim(coalesce(p_provider,'')),''),
      provider_message_id=case when v_status='sent' then nullif(btrim(coalesce(p_provider_message_id,'')),'') else provider_message_id end,
      delivery_error=case when v_status='failed' then left(coalesce(p_error,'PO delivery failed'),1000) else null end,
      updated_at=now()
  where id=v_version.id;

  perform private.rfqh3_log_event(
    v_version.rfq_id,v_version.supplier_id,v_user_id,v_version.organization_id,
    case when v_status='sent' then 'purchase_order_delivery_sent'
         when v_status='failed' then 'purchase_order_delivery_failed'
         else 'purchase_order_delivery_skipped' end,
    jsonb_build_object(
      'po_version_id',v_version.id,
      'provider',p_provider,
      'provider_message_id',p_provider_message_id,
      'error',p_error
    ),
    v_user_id
  );

  return jsonb_build_object('po_version_id',v_version.id,'delivery_status',v_status);
end;
$$;

create or replace function rfqh_secure.rfqh9_supplier_decide_impl(
  p_token_hash text,
  p_decision text,
  p_message text,
  p_confirmed_delivery_date date,
  p_supplier_reference text
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_version public.buyer_purchase_order_versions%rowtype;
  v_existing public.buyer_purchase_order_supplier_responses%rowtype;
  v_decision text:=lower(btrim(coalesce(p_decision,'')));
  v_message text:=nullif(btrim(coalesce(p_message,'')),'');
  v_reference text:=nullif(btrim(coalesce(p_supplier_reference,'')),'');
begin
  if v_decision not in('confirmed','rejected','change_requested') then
    raise exception 'Invalid supplier PO decision';
  end if;

  if v_message is not null and char_length(v_message)>4000 then
    raise exception 'Supplier message exceeds maximum length';
  end if;

  if v_reference is not null and char_length(v_reference)>200 then
    raise exception 'Supplier reference exceeds maximum length';
  end if;

  if v_decision in('rejected','change_requested') and v_message is null then
    raise exception 'Supplier message is required for rejection or change request';
  end if;

  select * into v_version
  from public.buyer_purchase_order_versions v
  where v.token_hash=p_token_hash
  for update;

  if not found then
    raise exception 'PO link is invalid' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(v_version.rfq_id);

  if v_version.status<>'issued' then
    select * into v_existing
    from public.buyer_purchase_order_supplier_responses r
    where r.po_version_id=v_version.id;

    if found then
      return jsonb_build_object(
        'po_version_id',v_version.id,
        'decision',v_existing.decision,
        'already_responded',true
      );
    end if;

    raise exception 'PO version is not open for supplier response';
  end if;

  if v_version.confirmation_due_at is not null and v_version.confirmation_due_at<=now() then
    raise exception 'PO confirmation deadline has passed';
  end if;

  if v_decision='confirmed'
     and p_confirmed_delivery_date is not null
     and v_version.delivery_date is distinct from p_confirmed_delivery_date then
    raise exception 'Confirmed delivery date must match issued PO; request a change instead';
  end if;

  insert into public.buyer_purchase_order_supplier_responses(
    po_version_id,po_draft_id,rfq_id,supplier_id,owner_user_id,organization_id,
    decision,message,confirmed_delivery_date,supplier_reference
  ) values(
    v_version.id,v_version.po_draft_id,v_version.rfq_id,v_version.supplier_id,
    v_version.owner_user_id,v_version.organization_id,
    v_decision,v_message,
    case
      when v_decision='confirmed' then coalesce(p_confirmed_delivery_date,v_version.delivery_date)
      else p_confirmed_delivery_date
    end,
    v_reference
  )
  returning * into v_existing;

  update public.buyer_purchase_order_versions
  set status=case
        when v_decision='confirmed' then 'supplier_confirmed'
        when v_decision='rejected' then 'supplier_rejected'
        else 'change_requested'
      end,
      supplier_responded_at=now(),
      updated_at=now()
  where id=v_version.id;

  update public.buyer_purchase_order_drafts
  set status=case
        when v_decision='confirmed' then 'supplier_confirmed'
        when v_decision='rejected' then 'supplier_rejected'
        else 'change_requested'
      end,
      delivery_date=case
        when v_decision='confirmed' then coalesce(p_confirmed_delivery_date,v_version.delivery_date)
        else delivery_date
      end,
      updated_at=now()
  where id=v_version.po_draft_id;

  perform private.rfqh3_log_event(
    v_version.rfq_id,v_version.supplier_id,v_version.owner_user_id,v_version.organization_id,
    case when v_decision='confirmed' then 'purchase_order_supplier_confirmed'
         when v_decision='rejected' then 'purchase_order_supplier_rejected'
         else 'purchase_order_supplier_change_requested' end,
    jsonb_build_object(
      'po_draft_id',v_version.po_draft_id,
      'po_version_id',v_version.id,
      'version_no',v_version.version_no,
      'decision',v_decision,
      'message',v_message,
      'confirmed_delivery_date',
        case when v_decision='confirmed'
          then coalesce(p_confirmed_delivery_date,v_version.delivery_date)
          else p_confirmed_delivery_date end,
      'supplier_reference',v_reference
    ),
    null
  );

  return jsonb_build_object(
    'po_version_id',v_version.id,
    'decision',v_decision,
    'already_responded',false
  );
end;
$$;

create or replace function private.rfqh13_request_approval_impl(
  p_rfq_id uuid,
  p_action_type text,
  p_po_draft_id uuid,
  p_reason text,
  p_context jsonb
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid := auth.uid();
  v_campaign public.buyer_rfq_campaigns%rowtype;
  v_governance public.buyer_procurement_governance%rowtype;
  v_required boolean;
  v_hash text;
  v_expiry_hours integer;
  v_existing public.buyer_procurement_approvals%rowtype;
  v_approval public.buyer_procurement_approvals%rowtype;
  v_due timestamptz;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_action_type not in ('award','po_issue') then raise exception 'Unsupported approval action'; end if;
  if not private.rfqh13_can_manage_rfq(p_rfq_id,v_actor) then
    raise exception 'RFQ collaborator access required' using errcode='42501';
  end if;
  select * into v_campaign from public.buyer_rfq_campaigns r where r.id=p_rfq_id;
  if not found then raise exception 'RFQ not found'; end if;
  perform private.super_ai1_c2_require_legacy(p_rfq_id);
  select * into v_governance from public.buyer_procurement_governance g
  where g.organization_id=v_campaign.organization_id;
  v_expiry_hours:=coalesce(v_governance.approval_expiry_hours,168);
  v_required:=case p_action_type
    when 'award' then coalesce(v_governance.require_award_approval,false)
    else coalesce(v_governance.require_po_approval,false)
  end;
  if not v_required then return jsonb_build_object('required',false,'status','not_required'); end if;

  if p_action_type='award' then
    v_hash:=private.rfqh13_award_fingerprint(
      p_rfq_id,p_reason,coalesce(p_context->'allocations','[]'::jsonb)
    );
  else
    if p_po_draft_id is null then raise exception 'PO draft is required'; end if;
    if not exists(select 1 from public.buyer_purchase_order_drafts p where p.id=p_po_draft_id and p.rfq_id=p_rfq_id)
      then raise exception 'PO draft does not belong to RFQ'; end if;
    begin
      v_due:=nullif(p_context->>'confirmation_due_at','')::timestamptz;
    exception when others then
      raise exception 'Invalid PO confirmation deadline';
    end;
    v_hash:=private.rfqh13_po_fingerprint(p_po_draft_id,p_context->>'buyer_message',v_due);
  end if;

  update public.buyer_procurement_approvals
  set status='expired',updated_at=now()
  where rfq_id=p_rfq_id and action_type=p_action_type
    and coalesce(po_draft_id,'00000000-0000-0000-0000-000000000000'::uuid)
        =coalesce(p_po_draft_id,'00000000-0000-0000-0000-000000000000'::uuid)
    and status in ('pending','approved') and expires_at<=now();

  select * into v_existing
  from public.buyer_procurement_approvals a
  where a.rfq_id=p_rfq_id and a.action_type=p_action_type
    and coalesce(a.po_draft_id,'00000000-0000-0000-0000-000000000000'::uuid)
        =coalesce(p_po_draft_id,'00000000-0000-0000-0000-000000000000'::uuid)
    and a.payload_sha256=v_hash and a.status in ('pending','approved') and a.expires_at>now()
  order by case a.status when 'approved' then 0 else 1 end,a.requested_at desc
  limit 1;

  if found then
    return jsonb_build_object(
      'required',true,'approval_id',v_existing.id,'status',v_existing.status,
      'expires_at',v_existing.expires_at,'payload_sha256',v_existing.payload_sha256
    );
  end if;

  insert into public.buyer_procurement_approvals(
    rfq_id,po_draft_id,organization_id,action_type,payload_sha256,status,
    reason,requested_by,expires_at
  ) values(
    p_rfq_id,p_po_draft_id,v_campaign.organization_id,p_action_type,v_hash,'pending',
    nullif(btrim(coalesce(p_reason,'')),''),v_actor,now()+make_interval(hours=>v_expiry_hours)
  )
  returning * into v_approval;

  perform private.rfqh3_log_event(
    p_rfq_id,null,v_campaign.owner_user_id,v_campaign.organization_id,
    'procurement_approval_requested',
    jsonb_build_object(
      'approval_id',v_approval.id,'action_type',p_action_type,
      'po_draft_id',p_po_draft_id,'expires_at',v_approval.expires_at,
      'payload_sha256',v_hash
    ),v_actor
  );
  return jsonb_build_object(
    'required',true,'approval_id',v_approval.id,'status',v_approval.status,
    'expires_at',v_approval.expires_at,'payload_sha256',v_hash
  );
end;
$$;

create or replace function private.rfqh13_decide_approval_impl(
  p_approval_id uuid,
  p_decision text,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid := auth.uid();
  v_approval public.buyer_procurement_approvals%rowtype;
  v_campaign public.buyer_rfq_campaigns%rowtype;
  v_status text;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'Decision must be approved or rejected'; end if;
  select * into v_approval from public.buyer_procurement_approvals a where a.id=p_approval_id for update;
  if not found then raise exception 'Approval request not found'; end if;
  if not private.rfqh13_can_approve_rfq(v_approval.rfq_id,v_actor) then
    raise exception 'Procurement approver role required' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(v_approval.rfq_id);
  if v_approval.requested_by=v_actor then raise exception 'Requester cannot approve or reject own request'; end if;
  if v_approval.status<>'pending' then raise exception 'Approval request is not pending'; end if;
  select * into v_campaign from public.buyer_rfq_campaigns r where r.id=v_approval.rfq_id;
  if v_approval.expires_at<=now() then
    update public.buyer_procurement_approvals set status='expired',updated_at=now() where id=v_approval.id;
    raise exception 'Approval request has expired';
  end if;
  if p_decision='rejected' and char_length(btrim(coalesce(p_note,'')))<3 then
    raise exception 'Rejection note is required';
  end if;
  v_status:=p_decision;
  update public.buyer_procurement_approvals
  set status=v_status,decided_by=v_actor,decided_at=now(),
      decision_note=nullif(btrim(coalesce(p_note,'')),''),updated_at=now()
  where id=v_approval.id;

  perform private.rfqh3_log_event(
    v_approval.rfq_id,null,v_campaign.owner_user_id,v_approval.organization_id,
    'procurement_approval_'||v_status,
    jsonb_build_object(
      'approval_id',v_approval.id,'action_type',v_approval.action_type,
      'po_draft_id',v_approval.po_draft_id,'decision_note',nullif(btrim(coalesce(p_note,'')),'')
    ),v_actor
  );
  return jsonb_build_object('approval_id',v_approval.id,'status',v_status);
end;
$$;

-- Defense in depth for direct service-role writes. No caller grants. A fixed
-- trigger resolves both old and new parent RFQs; cannot relabel a governed row
-- as ordinary. Deletion/retention policies are intentionally not changed.
create function private.super_ai1_c2_order_row_guard()
returns trigger language plpgsql volatile security definer set search_path='' set lock_timeout='1500ms' as $fn$
declare j jsonb; keys uuid[]; parent uuid; rfq uuid;
begin
  if tg_table_schema<>'public' or tg_table_name not in ('buyer_procurement_approvals','buyer_purchase_order_drafts','buyer_purchase_order_lines','buyer_purchase_order_supplier_responses','buyer_purchase_order_version_lines','buyer_purchase_order_versions','buyer_rfq_award_allocations','buyer_rfq_awards')
    or tg_op not in ('INSERT','UPDATE') then raise exception 'C2A4_TRIGGER_SCOPE' using errcode='42501'; end if;
  foreach j in array (case when tg_op='UPDATE' then array[to_jsonb(old),to_jsonb(new)] else array[to_jsonb(new)] end)
  loop
    keys:=array[]::uuid[];
    if j->>'rfq_id' is not null then keys:=array_append(keys,(j->>'rfq_id')::uuid); end if;
    if j->>'award_id' is not null then
      select a.rfq_id into parent from public.buyer_rfq_awards a where a.id=(j->>'award_id')::uuid;
      if not found then raise exception 'C2A4_ORDER_PARENT' using errcode='42501'; end if;
      keys:=array_append(keys,parent);
    end if;
    if j->>'po_draft_id' is not null then
      select a.rfq_id into parent from public.buyer_purchase_order_drafts a where a.id=(j->>'po_draft_id')::uuid;
      if not found then raise exception 'C2A4_ORDER_PARENT' using errcode='42501'; end if;
      keys:=array_append(keys,parent);
    end if;
    if j->>'po_version_id' is not null then
      select a.rfq_id into parent from public.buyer_purchase_order_versions a where a.id=(j->>'po_version_id')::uuid;
      if not found then raise exception 'C2A4_ORDER_PARENT' using errcode='42501'; end if;
      keys:=array_append(keys,parent);
    end if;
    if j->>'award_allocation_id' is not null then
      select a.rfq_id into parent from public.buyer_rfq_award_allocations a where a.id=(j->>'award_allocation_id')::uuid;
      if not found then raise exception 'C2A4_ORDER_PARENT' using errcode='42501'; end if;
      keys:=array_append(keys,parent);
    end if;
    if j->>'source_po_line_id' is not null then
      select a.rfq_id into parent from public.buyer_purchase_order_lines l join public.buyer_purchase_order_drafts a on a.id=l.po_draft_id where l.id=(j->>'source_po_line_id')::uuid;
      if not found then raise exception 'C2A4_ORDER_PARENT' using errcode='42501'; end if;
      keys:=array_append(keys,parent);
    end if;
    if cardinality(keys)=0 then raise exception 'C2A4_ORDER_PARENT' using errcode='42501'; end if;
    rfq:=keys[1];
    if rfq is null or exists(select 1 from unnest(keys) k where k is distinct from rfq)
      then raise exception 'C2A4_ORDER_PARENT' using errcode='42501'; end if;
    perform private.super_ai1_c2_require_legacy(rfq);
  end loop;
  return new;
end;
$fn$;
revoke all on function private.super_ai1_c2_order_row_guard() from public,anon,authenticated,service_role;
create trigger super_ai1_c2_order_row_guard before insert or update on public.buyer_procurement_approvals
for each row execute function private.super_ai1_c2_order_row_guard();
create trigger super_ai1_c2_order_row_guard before insert or update on public.buyer_purchase_order_drafts
for each row execute function private.super_ai1_c2_order_row_guard();
create trigger super_ai1_c2_order_row_guard before insert or update on public.buyer_purchase_order_lines
for each row execute function private.super_ai1_c2_order_row_guard();
create trigger super_ai1_c2_order_row_guard before insert or update on public.buyer_purchase_order_supplier_responses
for each row execute function private.super_ai1_c2_order_row_guard();
create trigger super_ai1_c2_order_row_guard before insert or update on public.buyer_purchase_order_version_lines
for each row execute function private.super_ai1_c2_order_row_guard();
create trigger super_ai1_c2_order_row_guard before insert or update on public.buyer_purchase_order_versions
for each row execute function private.super_ai1_c2_order_row_guard();
create trigger super_ai1_c2_order_row_guard before insert or update on public.buyer_rfq_award_allocations
for each row execute function private.super_ai1_c2_order_row_guard();
create trigger super_ai1_c2_order_row_guard before insert or update on public.buyer_rfq_awards
for each row execute function private.super_ai1_c2_order_row_guard();

-- Exact ordinary PO egress authorization. Does not issue or approve an order.
create function private.super_ai1_c2_po_preflight(p_version uuid,p_token_hash text,p_recipient text,p_key text)
returns boolean language plpgsql volatile security definer set search_path='' set lock_timeout='1500ms' as $fn$
declare v public.buyer_purchase_order_versions%rowtype;
begin
  perform private.super_ai1_e1b2_session();
  if p_version is null or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
    or p_recipient is null or p_recipient<>lower(btrim(p_recipient)) or char_length(p_recipient)>254
    or p_key is null then return false; end if;
  select * into v from public.buyer_purchase_order_versions where id=p_version and owner_user_id=auth.uid();
  if not found then return false; end if;
  perform private.super_ai1_c2_require_legacy(v.rfq_id);
  return exists(select 1 from public.buyer_purchase_order_versions x
    join public.buyer_purchase_order_drafts p on p.id=x.po_draft_id and p.rfq_id=x.rfq_id
      and p.owner_user_id=x.owner_user_id and p.organization_id=x.organization_id and p.supplier_id=x.supplier_id
    join public.buyer_rfq_campaigns r on r.id=x.rfq_id and r.owner_user_id=x.owner_user_id and r.organization_id=x.organization_id
    where x.id=p_version and x.owner_user_id=auth.uid() and x.status='issued' and p.status='issued'
      and x.delivery_status='pending' and x.provider_message_id is null and x.token_hash=p_token_hash
      and (x.confirmation_due_at is null or x.confirmation_due_at>clock_timestamp())
      and x.idempotency_key=p_key and p_key='rfqh9-'||x.po_draft_id::text||'-issue-v'||x.version_no::text
      and lower(btrim(x.supplier_email_snapshot))=p_recipient
      and lower(btrim(p.supplier_email_snapshot))=p_recipient
      and exists(select 1 from public.organization_memberships m where m.organization_id=x.organization_id
        and m.user_id=auth.uid() and m.status='active' and m.role in ('admin','member'))
      and not private.office_write_denied(x.organization_id,'purchasing')
      and (public.lr5_account_lifecycle_state()->>'access_suspended')='false'
      and (public.lr5_current_legal_acceptance_state()->>'accepted')='true'
      and not exists(select 1 from public.buyer_rfq_email_suppressions s where s.email_normalized=p_recipient));
exception when insufficient_privilege or lock_not_available or serialization_failure then return false;
end;
$fn$;
revoke all on function private.super_ai1_c2_po_preflight(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function private.super_ai1_c2_po_preflight(uuid,text,text,text) to authenticated;
create function public.rfqh9_delivery_preflight(p_po_version_id uuid,p_token_hash text,p_recipient_email text,p_idempotency_key text)
returns boolean language sql volatile security invoker set search_path=''
as $$ select private.super_ai1_c2_po_preflight(p_po_version_id,p_token_hash,p_recipient_email,p_idempotency_key); $$;
revoke all on function public.rfqh9_delivery_preflight(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.rfqh9_delivery_preflight(uuid,text,text,text) to authenticated;
notify pgrst,'reload schema';
