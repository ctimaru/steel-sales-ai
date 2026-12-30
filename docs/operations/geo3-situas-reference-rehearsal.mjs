import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
// The only database is an in-memory PostgreSQL WASM instance. No network or DSN.
const [modulePath, baselinePath, catalogPath]=process.argv.slice(2);
if (!modulePath || !baselinePath || !catalogPath) throw new Error('Usage: rehearsal.mjs <installed PGlite module file> <public baseline SQL> <exact reader definitions SQL>');
const {PGlite}=await import(pathToFileURL(resolve(modulePath)).href);
const db=new PGlite();
const files={
 fixture:new URL('./geo3-situas-reference-rehearsal-fixture.sql',import.meta.url),
 preflight:new URL('./geo3-situas-reference-preflight.sql',import.meta.url),
 candidate:new URL('./geo3-situas-reference-activation-candidate.sql',import.meta.url),
 restore:new URL('./geo3-situas-reference-recovery-candidate.sql',import.meta.url),
 data:resolve(baselinePath),defs:resolve(catalogPath)
};
const read=async n=>fs.readFile(files[n],'utf8');
try {
 console.log((await db.query('select version(),session_user')).rows);
 await db.exec(await read('fixture'));
 await db.exec(await read('data'));
 await db.exec(await read('defs'));
 await db.exec('revoke all on function public.netux3a_activate_istat_import(uuid) from public,anon,authenticated; grant execute on function public.netux3a_activate_istat_import(uuid) to service_role; revoke all on function public.crawl_it4_match_municipality(text,text) from public,anon,authenticated; grant execute on function public.crawl_it4_match_municipality(text,text) to service_role;');
 const allRowsDigest=async ()=>(await db.query("SELECT md5(string_agg(to_jsonb(m)::text, '|' ORDER BY istat_code)) AS digest FROM public.network_it_municipalities m")).rows[0].digest;
 const beforeAll=await allRowsDigest();
 let p=(await db.query(await read('preflight'))).rows[0].plan;
 console.log('fixture preflight',JSON.stringify(p));
 assert.equal(p.reference_comparison_pass,true);
 await db.exec('BEGIN');
 await db.exec(await read('candidate'));
 console.log('post_reader_digest',(await db.query("SELECT md5(string_agg(n.nspname||'.'||p.proname||'|'||pg_get_function_identity_arguments(p.oid)||'|'||md5(pg_get_functiondef(p.oid)), E'\\n' ORDER BY n.nspname||'.'||p.proname,pg_get_function_identity_arguments(p.oid))) AS digest FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname in ('private','public') AND p.prokind='f' AND (p.prosrc ILIKE '%network_it_municipalities%' OR p.prosrc ILIKE '%crawl_it4_match_municipality%')")).rows[0].digest);
 let n=(await db.query("SELECT count(*)::int AS n FROM public.network_it_municipalities WHERE is_current AND reference_date='2026-12-26'")).rows[0].n;
 assert.equal(n,7894);
 assert.equal((await db.query('select count(*)::int n from private.net_geo3_istat_reference_history')).rows[0].n,27);
 const m=async (city,prov)=>(await db.query('select * from public.crawl_it4_match_municipality($1,$2)',[city,prov])).rows;
 assert.equal((await m('Camino Monferrato','AL'))[0].istat_code,'006027');
 assert.equal((await m('Camino','AL')).length,0);
 assert.equal((await m("Montà d\'Alba",'CN'))[0].istat_code,'004133');
 assert.equal((await m('Vallecrosia al mare','IM'))[0].istat_code,'008063');
 assert.equal((await m('Carbonia','SU'))[0].istat_code,'119003');
 assert.equal((await m('Sanluri','SU')).length,0);
 assert.equal((await m('Sanluri','VS'))[0].istat_code,'117015');
 assert.equal((await m('Camagna Monferrato','AL'))[0].istat_code,'006026');
 assert.equal((await m('Masainas','CI')).length,0);
 assert.equal((await m('Masainas','SU'))[0].istat_code,'119010');
 assert.equal((await db.query("select province_code from private.net_geo3_istat_reference_history where istat_code='119010'")).rows[0].province_code,'CI');
 assert.equal((await db.query("select province_code from private.net_it_region_geo_auto_ledger where istat_code='119010'")).rows[0].province_code,'CI');
 assert.equal((await db.query("select province_code from private.net_it_region_official_locality_observations where city='Masainas'")).rows[0].province_code,'CI');
 let acl=(await db.query("select has_table_privilege('anon','private.net_geo3_istat_reference_history','select') a, has_table_privilege('authenticated','private.net_geo3_istat_reference_history','select') b, has_table_privilege('service_role','private.net_geo3_istat_reference_history','select') c, (select relrowsecurity from pg_class where oid='private.net_geo3_istat_reference_history'::regclass) rls,has_function_privilege('anon','public.netux3a_activate_istat_import(uuid)','execute') fa, has_function_privilege('authenticated','public.netux3a_activate_istat_import(uuid)','execute') fb, has_function_privilege('service_role','public.netux3a_activate_istat_import(uuid)','execute') fs")).rows[0];
 assert.deepEqual(acl,{a:false,b:false,c:false,rls:true,fa:false,fb:false,fs:true});
 await db.exec("SAVEPOINT old_batch");
 await db.exec("INSERT INTO public.network_it_istat_import_batches(id,source_url,file_sha256,reference_date,expected_count) values('00000000-0000-0000-0000-000000000010','https://www.istat.it/storage/codici-unita-amministrative/Elenco-comuni-italiani.xlsx',repeat('a',64),'2026-02-21',7894)");
 await assert.rejects(db.query("SELECT public.netux3a_activate_istat_import('00000000-0000-0000-0000-000000000010')"),/downgrade/);
 await db.exec('ROLLBACK TO SAVEPOINT old_batch');
 await db.exec("SAVEPOINT bad_source");
 await assert.rejects(db.exec("INSERT INTO public.network_it_istat_import_batches(source_url,file_sha256,reference_date,expected_count) values('https://situas.istat.it/web/#/home/piu-consultati?id=61&dateFrom=2026-12-26',repeat('a',64),'2026-12-26',7894)"),/source_url_check/);
 await db.exec('ROLLBACK TO SAVEPOINT bad_source');
 await db.exec('ROLLBACK');
 p=(await db.query(await read('preflight'))).rows[0].plan;
 assert.equal(p.reference_comparison_pass,true);
 assert.equal((await db.query("select to_regclass('private.net_geo3_istat_reference_history') is null as absent")).rows[0].absent,true);
 assert.equal((await db.query("select count(*)::int n from public.network_it_istat_import_batches")).rows[0].n,0);
 assert.equal((await m('Camino','AL'))[0].istat_code,'006027');
 assert.equal((await m('Camino Monferrato','AL')).length,0);
 // Fail closed on addition of one affected pending candidate before any mutation.
 await db.exec("insert into public.network_it_geo_evidence_candidates values('119010')");
 await assert.rejects(db.exec(await read('candidate')),/preflight drift/);
 assert.equal((await db.query("select to_regclass('private.net_geo3_istat_reference_history') is null as absent")).rows[0].absent,true);
 assert.equal((await m('Camino','AL'))[0].istat_code,'006027');
 await db.exec("delete from public.network_it_geo_evidence_candidates where istat_code='119010'");
 // Committed cutover on the disposable fixture, then prove a protected forward repair.
 await db.exec(await read('candidate'));
 const afterAll=await allRowsDigest();
 assert.notEqual(afterAll,beforeAll);
 await db.exec("INSERT INTO private.net_it_region_official_locality_observations VALUES('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000005','Camino Monferrato','AL',now())");
 await assert.rejects(db.exec(await read('restore')),/Affected evidence or facility changed/);
 assert.equal(await allRowsDigest(),afterAll);
 await db.exec("delete from private.net_it_region_official_locality_observations where id='00000000-0000-0000-0000-000000000004'");
 await db.exec(await read('restore'));
 assert.equal(await allRowsDigest(),beforeAll);
 assert.equal((await db.query("select count(*)::int n from private.net_geo3_istat_reference_history")).rows[0].n,27);
 assert.equal((await db.query("select count(*)::int n from public.network_it_istat_import_batches where status='activated'")).rows[0].n,1);
 assert.equal((await db.query("select count(*)::int n from private.net_geo3_istat_reference_restore_receipts")).rows[0].n,1);
 assert.equal((await m('Camino','AL'))[0].istat_code,'006027');
 assert.equal((await m('Camino Monferrato','AL')).length,0);
 await assert.rejects(db.exec(await read('restore')),/Reference or historical image changed/);
 console.log('Forward restore PASS: new dependent evidence blocks, original complete row digest restored, history and activation receipt retained, new restoration receipt, repeat rejected');
 console.log('GEO3 atomic candidate fixture PASS: 7894 current, 27 archived, old/new and negative matches; legacy downgrade, pinned source, ACL, 1 historic chain, transaction rollback, drift failure');
} catch(e) {console.error("ERROR",e.message,e.code,e.detail,e.where);process.exitCode=1;} finally {await db.close();}
