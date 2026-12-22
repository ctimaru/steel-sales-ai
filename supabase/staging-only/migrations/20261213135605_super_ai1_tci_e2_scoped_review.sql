-- TCI.E2 candidate, NOT a registered migration or hosted execution.
-- Owner-only, scoped first-party system review; no legacy routine replacement.
-- Exact precondition is derived from installed E1 body c7ba53cd14bd452808f25b58de65e8fe.
-- State transition and audit event are derived from canonical system review
-- 08a2b43b31375178194afe3aeaf8eded. Postcheck uses the actual E1 predicate.
-- Only a separate qualified staging installation and authorized invocation may apply.
create function private.super_ai1_tci_review_company_contacts(p_contact_ids uuid[],p_apply boolean default false)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $function$
declare
  v_ids uuid[];
  v_rec record;
  v_before jsonb;
  v_after public.network_contacts%rowtype;
  v_published integer:=0;
begin
  if current_user <> 'postgres' or session_user <> 'postgres' then
    raise exception 'TCI E2 review is maintenance-owner only' using errcode='42501';
  end if;
  if p_apply is null or p_contact_ids is null
     or array_ndims(p_contact_ids) is distinct from 1
     or cardinality(p_contact_ids) not between 1 and 2
     or array_position(p_contact_ids,null::uuid) is not null
     or (select count(distinct x) from unnest(p_contact_ids) x) <> cardinality(p_contact_ids)
  then raise exception 'TCI E2 exact one or two contact IDs required' using errcode='22023'; end if;

  -- PLAN is read only. APPLY locks the selected contact and evidence rows
  -- before checking the same strict predicate; never select a national queue.
  if p_apply then
    perform nc.id from public.network_contacts nc
      join public.network_companies c on c.id=nc.company_id
      join private.netcontact1_verified_company_mailboxes v on v.company_id=nc.company_id and v.email=nc.email
      join public.network_data_assertions a on a.id=v.source_assertion_id
      join public.network_data_assertions src on src.id=nc.source_assertion_id
      where nc.id=any(p_contact_ids)
      order by nc.id
      for update of nc for share of c,v,a,src;
  end if;

  select array_agg(nc.id order by nc.id) into v_ids
    from public.network_contacts nc
    join public.network_companies c on c.id=nc.company_id
    join private.netcontact1_verified_company_mailboxes v
      on v.company_id=nc.company_id and v.email=nc.email
    join public.network_data_assertions a on a.id=v.source_assertion_id
    join public.network_data_assertions src on src.id=nc.source_assertion_id
    where nc.id=any(p_contact_ids)
      and not exists(select 1 from public.network_data_governance_events g
                     where g.subject_type='network_contact' and g.subject_id=nc.id
                       and g.action='contact_privacy_reviewed')
      and c.publication_status='published' and c.archived_at is null
      and nc.publication_status='pending_review' and nc.archived_at is null
      and nc.contact_type in ('general','sales','commercial','info')
      and nc.verification_status='unverified'
      and nc.privacy_classification='unreviewed'
      and nc.privacy_legal_basis='not_assessed'
      and nc.lia_status='not_assessed' and nc.art14_status='not_assessed'
      and nc.privacy_review_actor_type is null and nc.privacy_reviewed_by is null
      and nc.privacy_reviewed_at is null and nc.privacy_review_expires_at is null
      and nc.email=lower(btrim(nc.email))
      and nc.email ~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'
      -- Conservative V1 role mailbox allowlist. No person, privacy/DPO,
      -- legal, HR, accounts or unspecified role mailbox is auto-admitted.
      and split_part(nc.email,'@',1) in
        ('info','sales','commerciale','commercial','vendite','export',
         'contact','contacts','contatti','kontakt','contacto','contato',
         'tubi','ufficiocommerciale','ufficio.commerciale')
      and not exists(select 1 from public.buyer_rfq_email_suppressions s
                     where s.email_normalized=nc.email)
      and v.revoked_at is null and v.verified_at<=now()
      and v.verified_at>now()-interval '12 months'
      and v.verified_at<=nc.source_obtained_at
      and nc.source_obtained_at<=now()
      and a.entity_type='company' and a.entity_id=c.id
      and a.field_path='netcontact1_verified_company_mailbox'
      and a.source_type='public_web' and a.ownership_type='platform_verified'
      and a.review_state='accepted' and a.confidence>=0.99
      and a.captured_at<=v.verified_at
      and a.asserted_value->>'email'=v.email
      and a.asserted_value->>'evidence_scope'='first_party_exact'
      and a.asserted_value->>'mailbox_domain'=split_part(v.email,'@',2)
      and a.source_reference=v.source_reference
      and v.source_reference ~ '^https://[a-zA-Z0-9.-]+/'
      -- Require a direct official contact/sales page, not merely a domain
      -- match or a privacy notice. Existing service evidence is the attestation;
      -- the predicate does not fetch or independently prove webpage contents.
      and regexp_replace(lower(v.source_reference),'[?#].*$','') ~ '/(contatti|contact|contacts|contact-us|kontakt|kontaktieren|contacto|contato|sales|commerciale|vendite)(/|[.]|$)'
      and lower(v.source_reference) !~ '(privacy|gdpr|cookie|datenschutz|data-protection|legal-notice)'
      and a.asserted_value->>'source_host'=lower(split_part(regexp_replace(v.source_reference,'^https://',''),'/',1))
      and (
        lower(split_part(regexp_replace(v.source_reference,'^https://',''),'/',1))=
          lower(regexp_replace(c.website_domain,'^www[.]',''))
        or right(lower(split_part(regexp_replace(v.source_reference,'^https://',''),'/',1)),
                 length(lower(regexp_replace(c.website_domain,'^www[.]','')))+1)
          ='.'||lower(regexp_replace(c.website_domain,'^www[.]',''))
      )
      and private.netcontact1_domain_matches(v.email,c.website_domain)
      and src.entity_type='company' and src.entity_id=c.id
      and src.field_path='netcontact1_public_company_channel_exact'
      and src.source_type='public_web' and src.ownership_type='platform_verified'
      and src.review_state in ('pending','accepted') and src.confidence>=0.99
      and src.captured_at>=v.verified_at and src.captured_at<=now()
      and src.asserted_value->>'email'=v.email
      and src.asserted_value->>'evidence_scope'='first_party_exact'
      and src.asserted_value->>'verification_assertion_id'=v.source_assertion_id::text
      and src.source_reference=v.source_reference and nc.source_reference=v.source_reference;

  if coalesce(cardinality(v_ids),0) <> cardinality(p_contact_ids)
     or not (v_ids @> p_contact_ids and v_ids <@ p_contact_ids)
  then raise exception 'TCI E2 exact official evidence set not eligible' using errcode='22023'; end if;
  if not p_apply then
    return jsonb_build_object('contract','tci-e2-scoped-company-review-v1','mode','dry_run',
      'eligible',cardinality(v_ids),'published',0);
  end if;

  for v_rec in select u.id from unnest(v_ids) as u(id) order by u.id loop
    select jsonb_build_object(
      'publication_status',publication_status,
      'privacy_classification',privacy_classification,
      'privacy_legal_basis',privacy_legal_basis,
      'lia_status',lia_status,
      'art14_status',art14_status
    )
    into v_before
    from public.network_contacts
    where id=v_rec.id;

    update public.network_contacts
    set privacy_classification='company_channel',
        privacy_legal_basis='not_applicable_company_data',
        lia_status='not_required',
        art14_status='not_required',
        art14_due_at=null,
        art14_delivered_at=null,
        art14_notice_version=null,
        art14_notice_channel=null,
        art14_exception_reason=null,
        privacy_reviewed_by=null,
        privacy_reviewed_at=now(),
        privacy_review_expires_at=now()+interval '12 months',
        privacy_review_note='TCI.E2 scoped system review: official role mailbox with exact traceable evidence',
        privacy_review_actor_type='system',
        publication_status='published'
    where id=v_rec.id
      and publication_status='pending_review'
      and privacy_reviewed_at is null
    returning * into v_after;

    if found then
      insert into public.network_data_governance_events(
        subject_type,subject_id,action,actor_user_id,actor_type,before_state,after_state,note
      ) values (
        'network_contact',v_rec.id,'contact_privacy_reviewed',null,'system',v_before,
        jsonb_build_object(
          'publication_status',v_after.publication_status,
          'privacy_classification',v_after.privacy_classification,
          'privacy_legal_basis',v_after.privacy_legal_basis,
          'lia_status',v_after.lia_status,
          'art14_status',v_after.art14_status,
          'privacy_review_expires_at',v_after.privacy_review_expires_at,
          'privacy_review_actor_type',v_after.privacy_review_actor_type
        ),
        'TCI.E2 scoped system review: official role mailbox with exact traceable evidence'
      );
      if private.super_ai1_tci_auto_company_contact(v_after.company_id,v_after.id,v_after.email)
         is distinct from true then
        raise exception 'TCI E2 post-review evidence changed' using errcode='22023';
      end if;
      v_published:=v_published+1;
    else
      raise exception 'TCI E2 contact changed during review' using errcode='22023';
    end if;
  end loop;
  if v_published<>cardinality(v_ids) then
    raise exception 'TCI E2 partial review refused' using errcode='22023';
  end if;
  return jsonb_build_object('contract','tci-e2-scoped-company-review-v1','mode','apply',
    'eligible',cardinality(v_ids),'published',v_published);
end;
$function$;
revoke all on function private.super_ai1_tci_review_company_contacts(uuid[],boolean)
  from public,anon,authenticated,service_role;
