\set ON_ERROR_STOP on
-- Verify privileges independently of RPC behaviour. Run local only.
do $$
declare t record; p record; n int;
begin
 select count(*) into n from pg_class c join pg_namespace s on s.oid=c.relnamespace
 where s.nspname='industrial_service_private' and c.relkind='r';
 if n<>6 then raise exception 'Expected six private tables'; end if;
 if exists(select 1 from industrial_service_private.pilot_admissions) then raise exception 'Pilot must start closed'; end if;
 for t in select c.oid,c.relname,c.relrowsecurity from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname='industrial_service_private' and c.relkind='r' loop
   if not t.relrowsecurity or has_table_privilege('authenticated',t.oid,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('anon',t.oid,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('service_role',t.oid,'SELECT,INSERT,UPDATE,DELETE') then raise exception 'Direct service table access: %',t.relname; end if;
 end loop;
 select count(*) into n from pg_proc f join pg_namespace s on s.oid=f.pronamespace where s.nspname='public' and f.proname like 'ags_service_%';
 if n<>10 then raise exception 'Expected ten public facades'; end if;
 for p in select f.oid,f.proname,f.prosecdef,f.proconfig from pg_proc f join pg_namespace s on s.oid=f.pronamespace where s.nspname='public' and f.proname like 'ags_service_%' loop
   if p.prosecdef or not coalesce(p.proconfig @> array['search_path=""'],false) or not has_function_privilege('authenticated',p.oid,'EXECUTE') or has_function_privilege('anon',p.oid,'EXECUTE') then raise exception 'Public facade ACL: %',p.proname; end if;
 end loop;
 for p in select f.oid,f.proname,f.proconfig from pg_proc f join pg_namespace s on s.oid=f.pronamespace where s.nspname='industrial_service_private' loop
   if not coalesce(p.proconfig @> array['search_path=""'],false) or has_function_privilege('anon',p.oid,'EXECUTE') then raise exception 'Private function ACL: %',p.proname; end if;
   if has_function_privilege('service_role',p.oid,'EXECUTE') then raise exception 'Service role function exposed: %',p.proname; end if;
   if has_function_privilege('authenticated',p.oid,'EXECUTE') and p.proname not in ('create_request','release_request','buyer_read','processor_read','save_offer','submit_offer','revoke_recipient','buyer_index','candidates','processor_index') then raise exception 'Private helper exposed: %',p.proname; end if;
 end loop;
end $$;
select 'AGENTS1.C3B3 ACL PASS: 6 RLS tables, 10 invoker facades, pilot empty, private helpers locked' as result;
