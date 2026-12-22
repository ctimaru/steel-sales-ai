-- COMM-CYCLE2.D — customer negotiation notes (append-only, same ledger as CYCLE1).
-- No second registry: only new action kinds on public.comm_deal_events, written by
-- public.comm_cycle2d_log. Production apply requires separate founder authorization.

alter table public.comm_deal_events
  drop constraint if exists comm_deal_events_action_check;
alter table public.comm_deal_events
  add constraint comm_deal_events_action_check check (action in (
    'take_charge', 'offer_sent', 'offer_accepted', 'order_registered',
    'order_confirmed', 'order_status', 'close_lost', 'reopen',
    'offer_prepared', 'offer_revised', 'offer_edited',
    'negotiation_note', 'negotiation_counter'
  ));

create or replace function public.comm_cycle2d_log(
  p_organization_id uuid,
  p_rfq_id uuid,
  p_entry_kind text,
  p_note text,
  p_follow_up_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
  v_action text;
  v_rfq public.rfqs%rowtype;
  v_changes jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    raise exception 'comm_cycle2d: autenticazione richiesta' using errcode = '42501';
  end if;
  if p_organization_id is null or not public.is_organization_member(p_organization_id, true) then
    raise exception 'comm_cycle2d: non autorizzato' using errcode = '42501';
  end if;
  if private.office_write_denied(p_organization_id, 'commercial') then
    raise exception 'office_profile_read_only: serve il profilo Ufficio commerciale' using errcode = '42501';
  end if;
  if p_entry_kind not in ('note', 'counter') then
    raise exception 'comm_cycle2d: tipo voce non valido' using errcode = '22023';
  end if;
  if v_note is null then
    raise exception 'comm_cycle2d: testo obbligatorio' using errcode = '22023';
  end if;
  if p_follow_up_at is not null and p_follow_up_at < (current_timestamp - interval '1 day') then
    raise exception 'comm_cycle2d: scadenza nel passato' using errcode = '22023';
  end if;

  select * into v_rfq from public.rfqs r
  where r.id = p_rfq_id and r.organization_id = p_organization_id
  for update;
  if not found then
    raise exception 'comm_cycle2d: richiesta non trovata' using errcode = 'P0002';
  end if;

  v_action := case when p_entry_kind = 'counter' then 'negotiation_counter' else 'negotiation_note' end;
  if p_follow_up_at is not null then
    v_changes := jsonb_build_array(jsonb_build_object(
      'field', 'follow_up_at', 'value', to_char(p_follow_up_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    ));
  end if;

  insert into public.comm_deal_events (
    organization_id, deal_kind, deal_id, record_kind, record_id,
    action, note, changes, actor_user_id
  ) values (
    p_organization_id, 'inbound-rfq', p_rfq_id, 'rfq', p_rfq_id,
    v_action, v_note, v_changes, v_uid
  );

  return jsonb_build_object('ok', true, 'action', v_action);
end;
$$;

revoke all on function public.comm_cycle2d_log(uuid, uuid, text, text, timestamptz) from public, anon;
grant execute on function public.comm_cycle2d_log(uuid, uuid, text, text, timestamptz) to authenticated, service_role;

comment on function public.comm_cycle2d_log is
  'COMM-CYCLE2.D: append negotiation note or counterproposal to comm_deal_events for a sales RFQ. No status change.';