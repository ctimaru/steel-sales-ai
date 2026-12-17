-- F2: narrowly scoped owner operations. Installation changes no live policy.
-- No activation, resume, cap increase, scheduler registration or publication.
CREATE TABLE private.net_eu_engine1_ops_control (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 revision bigint NOT NULL DEFAULT 0 CHECK(revision>=0)
);
INSERT INTO private.net_eu_engine1_ops_control DEFAULT VALUES;
CREATE TABLE private.net_eu_engine1_ops_audit (
 request_id uuid PRIMARY KEY,
 actor_id uuid NOT NULL,
 revision bigint NOT NULL UNIQUE CHECK(revision>0),
 action text NOT NULL CHECK(action IN ('pause','lower_cap','set_weight')),
 country text CHECK(country IN ('RO','DE')),
 reason text NOT NULL CHECK(reason IN ('incident','capacity','quality','maintenance','balance')),
 request jsonb NOT NULL CHECK(jsonb_typeof(request)='object' AND pg_column_size(request)<=2000),
 before_value jsonb NOT NULL,
 after_value jsonb NOT NULL,
 applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((action='set_weight')=(country IS NOT NULL)),
 CHECK(before_value<>after_value)
);
ALTER TABLE private.net_eu_engine1_ops_control ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_eu_engine1_ops_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_eu_engine1_ops_control,private.net_eu_engine1_ops_audit
 FROM PUBLIC,anon,authenticated,service_role;

-- Exact config projection for CAS, not an execution token or capacity estimate.
-- Includes policy expiry, dispatch revision, runtime policy fields and all
-- national configuration. No raw configuration is returned to the browser.
CREATE FUNCTION private.net_eu_engine1_ops_state()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' SET timezone='UTC'
AS $$
 SELECT jsonb_build_object('revision',o.revision,'periodic',to_jsonb(p),
   'dispatch',to_jsonb(d),'route',to_jsonb(r),
   'markets',(SELECT jsonb_agg(to_jsonb(m) ORDER BY country) FROM private.net_eu_engine1_dispatch_markets m),
   'route_markets',(SELECT jsonb_agg(to_jsonb(m) ORDER BY country) FROM private.net_eu_engine1_route_markets m),
   'ro_handoff',to_jsonb(rh),'de_handoff',to_jsonb(dh),
   'ro_native',to_jsonb(rn),'de_native',to_jsonb(dn))
 FROM private.net_eu_engine1_ops_control o
 CROSS JOIN private.net_eu_engine1_periodic_policy p
 CROSS JOIN private.net_eu_engine1_dispatch_control d
 CROSS JOIN private.net_eu_engine1_route_policy r
 CROSS JOIN private.net_eu_engine1_ro_handoff_policy rh
 CROSS JOIN private.net_eu_engine1_de_handoff_policy dh
 CROSS JOIN private.net_ro_auto1_policy rn
 CROSS JOIN private.net_de_cycle_policy dn
 WHERE o.singleton AND p.singleton AND d.singleton AND r.singleton AND rh.singleton AND dh.singleton AND rn.singleton AND dn.singleton
$$;
CREATE FUNCTION private.net_eu_engine1_ops_token(s jsonb)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path=''
AS $$ SELECT encode(sha256(convert_to(s::text,'UTF8')),'hex') $$;

-- Readiness is an authorization projection, not evidence that a worker is
-- running. Relative weights cannot enable a country or grant extra capacity.
CREATE FUNCTION private.net_eu_engine1_ops_weight_allowed(s jsonb,c text,t timestamptz)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$
 SELECT coalesce(c IN ('RO','DE')
 AND (s#>>'{periodic,enabled}')::boolean
 AND (s#>>'{periodic,expires_at}')::timestamptz>t
 AND (s#>>'{periodic,consecutive_errors}')::integer<(s#>>'{periodic,max_consecutive_errors}')::integer
 AND (s#>>'{dispatch,enabled}')::boolean AND (s#>>'{dispatch,expires_at}')::timestamptz>t
 AND (s#>>'{route,enabled}')::boolean AND (s#>>'{route,expires_at}')::timestamptz>t
 AND EXISTS(SELECT 1 FROM jsonb_array_elements(s->'markets') m
   WHERE m->>'country'=c AND (m->>'verified_at')::timestamptz<=t AND (m->>'verified_until')::timestamptz>t)
 AND EXISTS(SELECT 1 FROM jsonb_array_elements(s->'route_markets') m WHERE m->>'country'=c AND (m->>'enabled')::boolean)
 AND CASE c WHEN 'RO' THEN
   (s#>>'{ro_handoff,enabled}')::boolean AND (s#>>'{ro_handoff,expires_at}')::timestamptz>t
   AND (s#>>'{ro_native,enabled}')::boolean AND (s#>>'{ro_native,refill_enabled}')::boolean
   AND (s#>>'{ro_native,valid_until}')::timestamptz>t
 ELSE
   (s#>>'{de_handoff,enabled}')::boolean AND (s#>>'{de_handoff,expires_at}')::timestamptz>t
   AND (s#>>'{de_native,enabled}')::boolean AND (s#>>'{de_native,authorized_until}')::timestamptz>t
 END,false)
$$;
REVOKE ALL ON FUNCTION private.net_eu_engine1_ops_state(),
 private.net_eu_engine1_ops_token(jsonb),private.net_eu_engine1_ops_weight_allowed(jsonb,text,timestamptz)
 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.net_eu_engine1_owner_operations()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET timezone='UTC'
AS $$
DECLARE s jsonb; t timestamptz:=statement_timestamp(); history jsonb;
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT coalesce(private.is_platform_superadmin(),false)
 THEN RAISE EXCEPTION 'EU operations: owner required' USING ERRCODE='42501'; END IF;
 s:=private.net_eu_engine1_ops_state();
 IF s IS NULL OR jsonb_array_length(s->'markets') IS DISTINCT FROM 2
 OR jsonb_array_length(s->'route_markets') IS DISTINCT FROM 2
 THEN RAISE EXCEPTION 'EU operations: configuration unavailable'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('revision',a.revision,'action',a.action,
   'country',a.country,'reason',a.reason,'before',a.before_value,'after',a.after_value,
   'applied_at',a.applied_at) ORDER BY a.revision DESC),'[]'::jsonb) INTO history
 FROM (SELECT * FROM private.net_eu_engine1_ops_audit ORDER BY revision DESC LIMIT 12) a;
 RETURN jsonb_build_object('contract','net-eu-owner-operations-v1','observed_at',t,
   'token',private.net_eu_engine1_ops_token(s),'revision',s->'revision',
   'periodic_enabled',s#>'{periodic,enabled}','cycle_cap',s#>'{periodic,cycle_cap}',
   'markets',(SELECT jsonb_agg(jsonb_build_object('country',m->>'country','weight',m->'weight',
       'weight_allowed',private.net_eu_engine1_ops_weight_allowed(s,m->>'country',t)) ORDER BY m->>'country')
     FROM jsonb_array_elements(s->'markets') m),
   'history',history);
END;
$$;

CREATE FUNCTION private.net_eu_engine1_owner_operation(p_request jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER
 SET search_path='' SET timezone='UTC' SET lock_timeout='3s'
AS $$
DECLARE
 actor uuid:=(SELECT auth.uid()); id uuid; op text; c text; why text; v integer;
 seen timestamptz; t timestamptz; s jsonb; old_value jsonb; new_value jsonb;
 new_revision bigint; prior private.net_eu_engine1_ops_audit%ROWTYPE;
BEGIN
 IF actor IS NULL OR NOT coalesce(private.is_platform_superadmin(),false)
 THEN RAISE EXCEPTION 'EU operations: owner required' USING ERRCODE='42501'; END IF;
 IF current_setting('transaction_isolation') IS DISTINCT FROM 'read committed'
 THEN RAISE EXCEPTION 'EU operations: READ COMMITTED required' USING ERRCODE='25001'; END IF;
 IF NOT coalesce(jsonb_typeof(p_request)='object' AND pg_column_size(p_request)<=2000
 AND p_request-ARRAY['contract','request_id','observed_at','token','action','country','value','reason','confirmed']='{}'::jsonb
 AND p_request->>'contract'='net-eu-owner-operation-v1'
 AND p_request->>'request_id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
 AND p_request->>'token' ~ '^[0-9a-f]{64}$'
 AND p_request->>'observed_at' ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})$'
 AND p_request->'confirmed'='true'::jsonb
 AND p_request->>'action' IN ('pause','lower_cap','set_weight')
 AND p_request->>'reason' IN ('incident','capacity','quality','maintenance','balance')
 AND CASE p_request->>'action' WHEN 'pause' THEN p_request->'country'='null'::jsonb AND p_request->'value'='null'::jsonb
   WHEN 'lower_cap' THEN p_request->'country'='null'::jsonb AND jsonb_typeof(p_request->'value')='number'
      AND p_request->>'value' ~ '^[1-9][0-9]?$'
   WHEN 'set_weight' THEN p_request->>'country' IN ('RO','DE') AND jsonb_typeof(p_request->'value')='number'
      AND p_request->>'value' ~ '^[1-3]$' END,false)
 THEN RAISE EXCEPTION 'EU operations: invalid or unconfirmed request' USING ERRCODE='22023'; END IF;
 id:=(p_request->>'request_id')::uuid; op:=p_request->>'action';c:=p_request->>'country';
 why:=p_request->>'reason';v:=(p_request->>'value')::integer;seen:=(p_request->>'observed_at')::timestamptz;

 -- Same order as periodic tick -> E2. Never interrupt a running dispatch.
 -- Return BUSY rather than queueing behind a long-running cycle. The C1 row
 -- lock is the very same serialization point used by route_lock(), without
 -- incrementing its counter for a policy-only operation.
 IF NOT pg_try_advisory_xact_lock(hashtextextended('net-eu-engine1-periodic',0))
 THEN RAISE EXCEPTION 'EU operations: cycle busy' USING ERRCODE='55P03'; END IF;
 PERFORM 1 FROM private.net_eu_engine1_periodic_policy WHERE singleton FOR UPDATE;
 PERFORM 1 FROM private.net_eu_engine1_policy WHERE singleton FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'EU operations: C1 absent'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('net-de-overture1-intake',0));
 PERFORM pg_advisory_xact_lock(hashtext('NET-RO-AUTO1-CYCLE'));
 PERFORM pg_advisory_xact_lock(hashtext('NET-RO1-AUTO2-VERIFIED-PUBLISHER'));
 PERFORM 1 FROM private.net_eu_engine1_dispatch_control WHERE singleton FOR UPDATE;
 PERFORM 1 FROM private.net_eu_engine1_dispatch_markets ORDER BY country FOR UPDATE;
 PERFORM 1 FROM private.net_eu_engine1_route_policy WHERE singleton FOR UPDATE;
 PERFORM 1 FROM private.net_eu_engine1_route_markets ORDER BY country FOR UPDATE;
 PERFORM 1 FROM private.net_eu_engine1_de_handoff_policy WHERE singleton FOR UPDATE;
 PERFORM 1 FROM private.net_de_cycle_policy WHERE singleton FOR UPDATE;
 PERFORM 1 FROM private.net_eu_engine1_ro_handoff_policy WHERE singleton FOR UPDATE;
 PERFORM 1 FROM private.net_ro_auto1_policy WHERE singleton FOR UPDATE;
 PERFORM 1 FROM private.net_eu_engine1_ops_control WHERE singleton FOR UPDATE;

 -- Recheck and lock the current authority after waits. A revoked user
 -- cannot replay an old command or acquire a new receipt.
 PERFORM 1 FROM public.platform_user_roles
 WHERE user_id=actor AND role='platform_superadmin' AND status='active' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'EU operations: owner required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM private.net_eu_engine1_ops_audit WHERE request_id=id;
 IF FOUND THEN
   IF prior.actor_id IS DISTINCT FROM actor OR prior.request IS DISTINCT FROM p_request
   THEN RAISE EXCEPTION 'EU operations: conflicting replay' USING ERRCODE='23505'; END IF;
   RETURN jsonb_build_object('contract','net-eu-owner-operation-receipt-v1','status','replayed',
     'revision',prior.revision,'action',prior.action,'before',prior.before_value,'after',prior.after_value);
 END IF;

 t:=clock_timestamp();
 IF seen>t OR seen<t-interval '5 minutes'
 THEN RAISE EXCEPTION 'EU operations: stale confirmation' USING ERRCODE='40001'; END IF;
 s:=private.net_eu_engine1_ops_state();
 IF s IS NULL OR jsonb_array_length(s->'markets') IS DISTINCT FROM 2
 OR jsonb_array_length(s->'route_markets') IS DISTINCT FROM 2
 OR private.net_eu_engine1_ops_token(s) IS DISTINCT FROM p_request->>'token'
 THEN RAISE EXCEPTION 'EU operations: policy drift' USING ERRCODE='40001'; END IF;

 IF op='pause' THEN
   old_value:=s#>'{periodic,enabled}'; new_value:='false'::jsonb;
   IF old_value IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'EU operations: already paused' USING ERRCODE='22023'; END IF;
   UPDATE private.net_eu_engine1_periodic_policy SET enabled=false WHERE singleton;
 ELSIF op='lower_cap' THEN
   old_value:=s#>'{periodic,cycle_cap}'; new_value:=to_jsonb(v);
   IF v IS NULL OR v<1 OR v>=(old_value#>>'{}')::integer
   THEN RAISE EXCEPTION 'EU operations: only a lower automatic cap is permitted' USING ERRCODE='22023'; END IF;
   UPDATE private.net_eu_engine1_periodic_policy SET cycle_cap=v WHERE singleton;
 ELSE
   IF NOT private.net_eu_engine1_ops_weight_allowed(s,c,t)
   THEN RAISE EXCEPTION 'EU operations: market not authorized' USING ERRCODE='22023'; END IF;
   SELECT m->'weight' INTO STRICT old_value FROM jsonb_array_elements(s->'markets') m WHERE m->>'country'=c;
   new_value:=to_jsonb(v);
   IF new_value=old_value THEN RAISE EXCEPTION 'EU operations: unchanged weight' USING ERRCODE='22023'; END IF;
   UPDATE private.net_eu_engine1_dispatch_markets SET weight=v WHERE country=c;
   -- Invalidate any outstanding E2 plan even if a later operation restores
   -- the previous weight. No change to native policies, cap or attestation.
   UPDATE private.net_eu_engine1_dispatch_control SET revision=revision+1 WHERE singleton;
   IF NOT private.net_eu_engine1_ops_weight_allowed(s,c,clock_timestamp())
   THEN RAISE EXCEPTION 'EU operations: authorization expired' USING ERRCODE='22023'; END IF;
 END IF;
 UPDATE private.net_eu_engine1_ops_control SET revision=revision+1 WHERE singleton RETURNING revision INTO STRICT new_revision;
 INSERT INTO private.net_eu_engine1_ops_audit(request_id,actor_id,revision,action,country,reason,request,before_value,after_value)
 VALUES(id,actor,new_revision,op,c,why,p_request,old_value,new_value);
 RETURN jsonb_build_object('contract','net-eu-owner-operation-receipt-v1','status','applied',
   'revision',new_revision,'action',op,'before',old_value,'after',new_value);
END;
$$;
REVOKE ALL ON FUNCTION private.net_eu_engine1_owner_operations(),private.net_eu_engine1_owner_operation(jsonb)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.net_eu_engine1_owner_operations(),private.net_eu_engine1_owner_operation(jsonb) TO authenticated;
CREATE FUNCTION public.net_eu_engine1_owner_operations()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT private.net_eu_engine1_owner_operations() $$;
CREATE FUNCTION public.net_eu_engine1_owner_operation(p_request jsonb)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path=''
AS $$ SELECT private.net_eu_engine1_owner_operation(p_request) $$;
REVOKE ALL ON FUNCTION public.net_eu_engine1_owner_operations(),public.net_eu_engine1_owner_operation(jsonb)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.net_eu_engine1_owner_operations(),public.net_eu_engine1_owner_operation(jsonb) TO authenticated;
