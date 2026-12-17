"""Secret-free source and genuine local PostgreSQL/CLI production-shaped rehearsal."""
import copy
from datetime import datetime, timezone, timedelta
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import unittest
from unittest.mock import patch

import sss_ops1_v1_production_adapter as a
import sss_ops1_v1_batch as batch

def rehearsal_catalog(sql, ledger_file, release):
    """Bind the existing runtime probe to the exact CLI file in the disposable DB."""
    original = a.SOURCES[3][0]
    if not release:
        if ledger_file != original:
            raise ValueError("Unexpected historical ledger")
        return sql
    match = re.fullmatch(r"([0-9]{14})_v1_production_inert_ledger[.]sql", ledger_file)
    if not match or match[1] in {name[:14] for name, _ in a.SOURCES}:
        raise ValueError("Invalid production ledger identity")
    historical = f"version='{original[:14]}' and name='{original[15:-4]}'"
    if sql.count(historical) != 1:
        raise ValueError("Runtime ledger predicate drift")
    return sql.replace(historical, f"version='{match[1]}' and name='v1_production_inert_ledger'")


class SourceTests(unittest.TestCase):
    def test_exact_rehearsal_ledger(self):
        old = a.SOURCES[3][0]
        new = "20261212120000_v1_production_inert_ledger.sql"
        for probe in (a.runtime.catalog_sql(), a.cut.catalog_sql(False), a.cut.catalog_sql(True)):
            sql = rehearsal_catalog(probe, new, True)
            self.assertEqual(sql.count("version='20261212120000' and name='v1_production_inert_ledger'"), 1)
            self.assertNotIn(old[:14], sql)
            self.assertEqual(rehearsal_catalog(probe, old, False), probe)
            for name in (old, old[:14]+new[14:], new+"x", new[1:], new.replace("ledger", "other")):
                with self.assertRaises(ValueError):
                    rehearsal_catalog(probe, name, True)
            with self.assertRaises(ValueError):
                rehearsal_catalog(probe, new, False)
            for drift in ("SELECT 1", probe*2):
                with self.assertRaises(ValueError):
                    rehearsal_catalog(drift, new, True)

    def test_incomplete_registration_commands(self):
        self.assertEqual(len(set(a.ops.versions_for(batch.BATCH))), 6)
        for action in ("PLAN","APPLY","READBACK"):
            for target in ("staging","production"):
                with self.assertRaises(RuntimeError):
                    a.ops.parse_command(f"SSS_OPS1_{action} {target} {batch.BATCH} {batch.QUALIFIED}")

    def test_exact_variants(self):
        for kind,index in (("runtime",4),("boundary",5)):
            name,blob=a.SOURCES[index]
            source=(a.ROOT/"supabase/staging-only/migrations"/name).read_bytes()
            changed=a.production_variant(kind,source)
            old,new=source.decode().splitlines(),changed.decode().splitlines()
            self.assertEqual(len(old),len(new))
            pairs=[(x,y) for x,y in zip(old,new) if x!=y]
            self.assertEqual(len(pairs),3)
            for x,y in pairs:
                self.assertIn("raise exception",y.lower())
                self.assertIn("aclexplode",y)
                self.assertNotRegex(y,r"(?i)\b(?:grant|revoke)\s+execute")
                self.assertTrue(any(sig in x and sig in y for sig in a.READERS))
            with self.assertRaises(RuntimeError):a.production_variant(kind,source+b"\n")
        with self.assertRaises(RuntimeError):a.production_variant("other",b"")

    def test_historical_picker(self):
        for profile,v in (("production",a.PICKER_PROD),("staging",a.PICKER_STAGE)):
            self.assertEqual(a.picker_history({v:a.picker.NAME},profile),v)
            for history in ({},{a.PICKER_PROD:a.picker.NAME,a.PICKER_STAGE:a.picker.NAME},
                            {v:"other"},{v:a.picker.NAME,"20260101000000":a.picker.NAME}):
                with self.assertRaises(RuntimeError):a.picker_history(history,profile)

    def test_readback_requires_exact_acl(self):
        expected={}
        for sig in a.READERS:
            body,definer,volatility,*_=a.core.DEPENDENCIES[sig]
            expected[sig]=dict(body=body,owner="postgres",definer=definer,volatility=volatility,
                               config=['search_path=""'],auth=True,anon=False,service=True,acl=copy.deepcopy(a.EXACT_ACL))
        self.assertEqual(a.validate_readers(expected),expected)
        for key,val in (("service",False),("anon",True),("acl",a.EXACT_ACL+[["PUBLIC","postgres","EXECUTE",False]]),
                        ("acl",a.EXACT_ACL[:-1]+[["service_role","postgres","EXECUTE",True]])):
            bad=copy.deepcopy(expected);bad[a.READERS[0]][key]=val
            with self.assertRaises(RuntimeError):a.validate_readers(bad)

    def test_installed_readback_rejects_drift(self):
        files={name:("fixture "+name).encode() for name,_ in a.SOURCES}
        sources=tuple((name,a.ledger.git_blob(data)) for name,data in files.items())
        history={name[:14]:name[15:-4] for name,_ in sources}
        history[a.PICKER_STAGE]=a.picker.NAME
        probe=dict(contract="super-ai1-v1-staging-installed-v1",
                   decision="INSTALLED_READBACK_ONLY_NOT_OPS1_RECEIPT",
                   apply_authorized=False,read_only=True,db_identity=True,chain_exact=6,
                   staging_picker=1,functions_exact=49,functions_mismatched=0,
                   core_functions=25,boundary_triggers=11,assisted_closed=1)
        for k in ("service_admissions","assisted_admissions","assisted_confirmations","assisted_intents",
                  "boundary_admissions","confirmations","claims","verified_events","result_receipts","verified_intents"):
            probe[k]=0
        with patch.object(a,"SOURCES",sources),patch.object(a.ops,"ledger",return_value=history) as l,patch.object(a.ops,"query",return_value=json.dumps(probe)) as q:
            result=a.installed_readback({},files)
            self.assertEqual(result["exact_functions"],49)
            self.assertFalse(result["apply_authorized"])
            self.assertEqual(l.call_count,2)
            self.assertTrue(q.call_args.args[1].startswith("-- SUPER-AI1 V1 installed-staging attestation"))
            self.assertIn("BEGIN READ ONLY;",q.call_args.args[1])
            self.assertTrue(q.call_args.args[1].endswith("ROLLBACK;\n"))
            q.return_value=json.dumps({**probe,"functions_mismatched":1})
            with self.assertRaises(RuntimeError):a.installed_readback({},files)
            q.return_value=json.dumps(probe)
            l.return_value={**history,"20261201000000":next(iter(history.values()))}
            with self.assertRaises(RuntimeError):a.installed_readback({},files)
            l.return_value=history
            with self.assertRaises(RuntimeError):a.installed_readback({}, {**files,sources[0][0]:b"changed"})

@unittest.skipUnless(os.environ.get("SUPER_AI1_V1_PRODUCTION_LOCAL_TEST")=="1","isolated CI only")
class LocalProductionShape(unittest.TestCase):
    def test_full_chain_and_rollback(self):
        self.assertEqual(os.environ.get("CI"),"true")
        self.assertFalse(os.environ.get("VERCEL_ENV"))
        root=a.ROOT;candidate=root/"candidate";directory=candidate/"supabase/migrations"
        self.assertEqual(subprocess.check_output(["git","rev-parse","HEAD"],cwd=candidate,text=True).strip(),a.BASELINE)
        # Exact repository objects, no remote DB, no hosted Auth or data.
        env={k:os.environ[k] for k in ("PATH","HOME")}
        env.update(LC_ALL="C",PGHOST="127.0.0.1",PGPORT="54322",PGDATABASE="postgres",
                   PGUSER="postgres",PGPASSWORD="postgres",PGSSLMODE="disable",PGCONNECT_TIMEOUT="5",
                   PGOPTIONS="-c lock_timeout=1500 -c statement_timeout=90000")
        def query(sql,ok=True):
            r=subprocess.run(["psql","-X","-qAt","-w","-v","ON_ERROR_STOP=1","-v","VERBOSITY=sqlstate"],
                             env=env,input=sql,text=True,capture_output=True,timeout=180)
            if ok:self.assertEqual(r.returncode,0,r.stderr[:700])
            else:self.assertNotEqual(r.returncode,0)
            return r.stdout.strip() if ok else r.stderr
        def read(sql):
            return json.loads(query("BEGIN READ ONLY;\nSET LOCAL search_path=public,pg_catalog;\n"+sql+"\nROLLBACK;"))
        def history():
            return read("select jsonb_object_agg(version,name) from supabase_migrations.schema_migrations;")
        def cli(args):
            r=subprocess.run(["supabase",*args],cwd=candidate,env={k:env[k] for k in ("PATH","HOME","LC_ALL")},
                             text=True,capture_output=True,timeout=240)
            self.assertEqual(r.returncode,0,r.stderr[-1200:])
            return r.stdout
        self.assertEqual(read("select to_jsonb(current_database()='postgres' and session_user='postgres' and current_user='postgres' and (select count(*) from auth.users)=0 and to_regnamespace('rfqh_assisted_private') is null and to_regclass('private.super_ai1_c1_admissions') is null);"),True)
        start=history()
        a.picker_history(start,"production")
        self.assertTrue(all(n[:14] not in start for n,_ in a.SOURCES))
        # Restore the three historical files from their exact Git objects
        # only after the disposable pre-install baseline has started.
        for name,blob in a.SOURCES[:3]:
            dest=directory/name;self.assertFalse(dest.exists())
            data=subprocess.check_output(["git","show","HEAD:supabase/migrations/"+name],cwd=candidate)
            dest.write_bytes(a.verify(data,blob))
        sources=a.pinned_sources(candidate)
        locked = os.getenv("SUPER_AI1_V1_LOCKED_BATCH") == "1"
        if locked:
            package = batch.materialize(sources, start)
            # Content validation alone never grants execution. The protected
            # runner independently authenticates the run and its artifact.
            now = datetime.now(timezone.utc)
            receipt = dict(schema=1, run_id=1234, tooling="a"*40, mode="readback",
                target="staging", batch=a.ops.V1_READBACK, sha=a.QUALIFICATION_HEAD,
                authorization="v1-staging-installed-readback-v1", created_at=now.isoformat(),
                pending=[], result="installed_verified", apply_authorized=False,
                source=batch.QUALIFIED, versions=[n[:14] for n,_ in a.SOURCES], history_count=6,
                evidence=dict(source=batch.QUALIFIED, history_count=6, apply_authorized=False,
                    source_digests={n:hashlib.sha256(b).hexdigest() for n,b in sources.items()},
                    exact_functions=49, core=25, triggers=11,
                    catalog_digest="a8e9b15f7d98be387c4a67f73020c88b3beed42e303e4dc4fe7d51892ed77520"))
            batch.check_readback(receipt, "a"*40, 1234, sources)
            for change in (dict(mode="apply"),dict(apply_authorized=True),dict(tooling="b"*40),
                           dict(target="production"),dict(created_at=(now-timedelta(hours=25)).isoformat()),
                           dict(evidence={**receipt["evidence"],"source_digests":{}})):
                with self.assertRaisesRegex(RuntimeError, "readback mismatch"):
                    batch.check_readback({**receipt, **change}, "a"*40, 1234, sources)
            for collision in ({batch.FILES[3][0][:14]:"other"}, {"1":batch.FILES[5][0][15:-4]}):
                with self.assertRaisesRegex(RuntimeError,"already installed"):
                    batch.materialize(sources, collision)
            for n, _ in batch.FILES[:3]:
                self.assertEqual((directory/n).read_bytes(), package[n])
        # Model only the three known production ACLs in this empty local DB.
        # No live role grants are changed by the adapter.
        q=a.reader_sql()
        rows=read(q)
        self.assertTrue(all(rows[s]["auth"] is True and rows[s]["anon"] is False for s in a.READERS))
        for sig in a.READERS:
            if rows[sig]["service"] is False:
                query("GRANT EXECUTE ON FUNCTION "+sig+" TO service_role;")
        readers=a.validate_readers(read(q))
        probe=json.loads(query((a.DOC/"production-before.sql").read_text()))
        a.validate_production_probe(probe)
        before=a.ops.state(env,start)
        self.assertFalse(before["c3_schema"]);self.assertFalse(before["d4_schema"])
        self.assertEqual(cli(["--version"]).strip(),"2.118.0")
        self.assertIn("--local",cli(["db","push","--help"]))
        cli(["db","push","--local","--include-all","--yes"])
        commercial_history={**start,**{n[:14]:n[15:-4] for n,_ in a.SOURCES[:3]}}
        self.assertEqual(history(),commercial_history)
        commercial=a.ops.state(env,commercial_history)
        self.assertTrue(commercial["c3_closed"] and commercial["d4_closed"])
        self.assertEqual(read(q),readers)
        print("V1_PRODUCTION_SHAPE_COMMERCIAL_PASS: exact C3/D4 selective CLI, closed admissions, legacy guards")
        release=os.environ.get("SUPER_AI1_V1_RELEASE_PACKAGE")=="1"
        def new_local_file(name,data):
            if locked:
                filename, = [f for f in package if f[15:-4] == name]
                self.assertEqual(data, package[filename])
                with (directory/filename).open("xb") as file:
                    file.write(data)
                return filename
            before=set(directory.iterdir())
            cli(["migration","new",name])
            added=set(directory.iterdir())-before
            self.assertEqual(len(added),1)
            p=added.pop();self.assertRegex(p.name,r"^\d{14}_"+name+r"\.sql$")
            self.assertTrue(p.is_file() and not p.is_symlink())
            self.assertNotIn(p.name[:14],history())
            p.write_bytes(data);return p.name
        # Keep the accepted bytes in both modes. Only release uses a fresh CLI identity.
        ledger_name=a.SOURCES[3][0];ledger_bytes=sources[ledger_name]
        lb=a.ledger.validate(read(a.ledger.catalog_sql(False)),False)
        if release or locked:
            ln=new_local_file("v1_production_inert_ledger",ledger_bytes)
        else:
            dest=directory/ledger_name;self.assertFalse(dest.exists());dest.write_bytes(ledger_bytes)
            ln=ledger_name
        cli(["db","push","--local","--include-all","--yes"])
        h={**commercial_history,ln[:14]:ln[15:-4]}
        self.assertEqual(history(),h)
        la=a.ledger.validate(read(a.ledger.catalog_sql(True)),True)
        a.ledger.preserve(lb,la)
        self.assertEqual(read(q),readers)
        def rehearsal(data,catalog_sql,validate,preserve,prior):
            # Also prove failure on an incorrect pre-existing service grant.
            denial=query("BEGIN;\nREVOKE EXECUTE ON FUNCTION "+a.READERS[0]+" FROM service_role;\n"
                         +data.decode()+"\nROLLBACK;",ok=False)
            self.assertIn("55000",denial)
            self.assertEqual(read(q),readers)
            out=query("BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+data.decode()+"\n"+catalog_sql+"\nROLLBACK;")
            rows=a.ledger.parse_rows(out);self.assertEqual(len(rows),1)
            after=validate(rows[0]);preserve(prior,after)
            self.assertEqual(read(q),readers)
            return after
        core_data=sources[a.SOURCES[4][0]]
        runtime_sql=a.production_variant("runtime",core_data)
        want=a.runtime.expected_routines(core_data,a.cut.CORE_DIGEST)
        runtime_catalog=rehearsal_catalog(a.runtime.catalog_sql(), ln, release or locked)
        rb=a.runtime.validate(read(runtime_catalog),want,False)
        rv=lambda x:a.runtime.validate(x,want,True)
        expected=rehearsal(runtime_sql,runtime_catalog,rv,a.runtime.preserve,rb)
        self.assertEqual(read(runtime_catalog),rb);self.assertEqual(history(),h)
        rn=new_local_file("v1_production_private_runtime" if release or locked else "v1_production_rehearsal_runtime",runtime_sql)
        cli(["db","push","--local","--include-all","--yes"])
        h={**h,rn[:14]:rn[15:-4]}
        self.assertEqual(history(),h)
        actual=rv(read(runtime_catalog));a.runtime.preserve(rb,actual);self.assertEqual(actual,expected)
        self.assertEqual(read(q),readers)
        print("V1_PRODUCTION_SHAPE_RUNTIME_PASS: exact 25 routines, rollback equals local CLI, preserved three ACLs")
        # Original boundary body/ACL validation stays unmodified.
        bd=sources[a.SOURCES[5][0]];bs=a.production_variant("boundary",bd)
        # Both boundary probes embed a second copy of the runtime query.
        boundary_before = rehearsal_catalog(a.cut.catalog_sql(False), ln, release or locked)
        boundary_after = rehearsal_catalog(a.cut.catalog_sql(True), ln, release or locked)
        bc=a.cut.validate(read(boundary_before),bd,False)
        bv=lambda x:a.cut.validate(x,bd,True)
        expected=rehearsal(bs,boundary_after,bv,a.cut.preserve,bc)
        self.assertEqual(read(boundary_before),bc);self.assertEqual(history(),h)
        bn=new_local_file("v1_production_protected_boundary" if release or locked else "v1_production_rehearsal_boundary",bs)
        cli(["db","push","--local","--include-all","--yes"])
        h={**h,bn[:14]:bn[15:-4]}
        self.assertEqual(history(),h)
        ac=bv(read(boundary_after));a.cut.preserve(bc,ac);self.assertEqual(ac,expected)
        self.assertEqual(read(q),readers)
        # Exact replay is forbidden even in the disposable fixture.
        self.assertIn("55000",query("BEGIN;\n"+bs.decode()+"\nROLLBACK;",ok=False))
        self.assertEqual(bv(read(boundary_after)),ac)
        self.assertEqual(history(),h)
        print("V1_PRODUCTION_SHAPE_BOUNDARY_PASS",json.dumps(dict(
            source=a.QUALIFIED,local_only=True,apply_authorized=False,
            exact_functions=49,core=25,triggers=11,reader_acls_preserved=3,
            history_delta=6,replay_denied=True,
            runtime_sha256=hashlib.sha256(runtime_sql).hexdigest(),
            boundary_sha256=hashlib.sha256(bs).hexdigest()),sort_keys=True))

        if locked:
            self.assertEqual([ln,rn,bn], list(package)[3:])
            self.assertEqual(len(h)-len(start), 6)
            batch.verify_workspace(directory, package)
            result = batch.installed(env, h, {"readers":a.ops.digest(readers)})
            self.assertEqual(result["catalog"], a.ops.digest(ac))
            with self.assertRaises(RuntimeError):
                batch.installed(env, {k:v for k,v in h.items() if k != bn[:14]}, {})
            with self.assertRaises(RuntimeError):
                batch.installed(env, {**h,"20000101000000":rn[15:-4]}, {})
            with self.assertRaises(RuntimeError):
                batch.verify_workspace(directory, {**package,ln:b"changed"})
            print("V1_FINAL_READBACK_PASS", result)
            print("V1_LOCKED_BATCH_PASS", list(package))
        if release:
            head=subprocess.check_output(["git","rev-parse","HEAD"],cwd=root,text=True).strip()
            self.assertEqual(head,os.environ["HEAD_SHA"])
            names=[ln,rn,bn]
            self.assertEqual(len(set(n[:14] for n in names)),3)
            self.assertEqual(names,sorted(names))
            self.assertGreater(names[0][:14],a.SOURCES[2][0][:14])
            out=Path(os.environ["RUNNER_TEMP"])/"sss-v1-production-candidate"
            out.mkdir(mode=0o700)
            rows=[]
            for n,data in zip(names,(ledger_bytes,runtime_sql,bs)):
                self.assertEqual((directory/n).read_bytes(),data)
                (out/n).write_bytes(data)
                rows.append(dict(name=n,git_blob=a.ledger.git_blob(data),sha256=hashlib.sha256(data).hexdigest()))
            receipt=dict(schema=1,contract="v1-production-candidate-v1",local_only=True,
                         apply_authorized=False,registered_batch=False,source=a.QUALIFIED,
                         qualification=a.QUALIFICATION_HEAD,head=head,
                         original_sources=[dict(name=n,git_blob=b) for n,b in a.SOURCES],
                         candidate_migrations=rows,exact_functions=49,core=25,triggers=11,
                         replay_denied=True)
            (out/"manifest.json").write_text(json.dumps(receipt,sort_keys=True,indent=2)+"\n")
            print("V1_PRODUCTION_CANDIDATE",json.dumps(receipt,sort_keys=True))
