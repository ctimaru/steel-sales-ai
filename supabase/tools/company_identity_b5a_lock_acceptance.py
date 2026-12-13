"""Verify actual NOWAIT lock fencing in a disposable loopback database.

No company, evidence, auth or provider data is modified. One independent
connection holds a normal writer table lock, the maintenance connection must
fail closed with SQLSTATE 55P03 instead of waiting, then succeed after release.
"""
import json
import os
import subprocess
import time
import uuid

BASE=["psql","-X","-qAt","-h","127.0.0.1","-p","54322","-U","postgres","-d","postgres","-v","ON_ERROR_STOP=1"]
ENV={**os.environ,"PGPASSWORD":"postgres"}

def sql(command):
    return subprocess.run(BASE+["-c",command],env=ENV,text=True,capture_output=True,timeout=8,check=True).stdout.strip()

def check(table):
    app="b5a-lock-"+uuid.uuid4().hex
    holder=subprocess.Popen(BASE+["-c",f"BEGIN; LOCK TABLE {table} IN ROW EXCLUSIVE MODE; SELECT pg_sleep(15); ROLLBACK;"],
        env={**ENV,"PGAPPNAME":app},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        until=time.monotonic()+6
        while time.monotonic()<until:
            found=sql(f"SELECT EXISTS(SELECT 1 FROM pg_locks l JOIN pg_stat_activity a ON a.pid=l.pid WHERE a.application_name='{app}' AND l.relation='{table}'::regclass AND l.mode='RowExclusiveLock' AND l.granted);")
            if found=="t":
                break
            if holder.poll() is not None:
                raise AssertionError("synthetic writer exited")
            time.sleep(.1)
        else:
            raise AssertionError("writer lock not acquired")
        sql("""DO $test$ BEGIN
            BEGIN PERFORM private.company_identity_b5a_lock();
            RAISE EXCEPTION 'B5A unexpectedly acquired fence';
            EXCEPTION WHEN lock_not_available THEN NULL; END;
        END $test$;""")
    finally:
        if holder.poll() is None:
            # Cancel the synthetic backend, releasing its entire transaction.
            sql(f"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name='{app}';")
        holder.wait(timeout=5)
    sql("BEGIN; SELECT private.company_identity_b5a_lock(); ROLLBACK;")

if __name__=="__main__":
    if os.environ.get("IDENTITY_B5A_DISPOSABLE_LOCAL")!="1":
        raise RuntimeError("explicit disposable local opt-in required")
    check("public.network_companies")
    check("private.net_it_auto2_evidence")
    print(json.dumps({"contract":"company-identity-b5a-concurrency-v1","canonical_writer_fenced":True,
                      "evidence_writer_fenced":True,"production_touched":False}))
