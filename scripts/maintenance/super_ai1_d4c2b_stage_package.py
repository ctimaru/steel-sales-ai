#!/usr/bin/env python3
"""Generate the exact staging-only candidate using the pinned Supabase CLI.

Only an offline review package. No connection string, secrets, remote
installation, history repair or registration. The generated filename must
be committed/pinned by a separate protected OPS1 registration.
"""
from pathlib import Path
import hashlib
import json
import os
import re
import subprocess
import tempfile

ROOT=Path(__file__).resolve().parents[2]
SOURCES=("supabase/review/super_ai1_d4c2_pilot_ledger.sql",
         "supabase/review/super_ai1_d4c2b_runtime_role.sql")
NAME="super_ai1_d4c2b_staging_pilot"
def sha(data):
    return hashlib.sha256(data).hexdigest()
def body(data):
    # The reviewed source files are each standalone atomic transactions.
    # Combine into one atomic installation; do not strip arbitrary SQL.
    txt=data.decode("utf-8")
    if len(re.findall(r"^BEGIN;$",txt,re.M))!=1 or len(re.findall(r"^COMMIT;$",txt,re.M))!=1:
        raise RuntimeError("Review transaction boundaries changed")
    if not txt.rstrip().endswith("COMMIT;"):
        raise RuntimeError("Unexpected content after commit")
    return re.sub(r"^BEGIN;$|^COMMIT;$","",txt,flags=re.M).strip()+"\n"
def main():
    if os.getenv("GITHUB_ACTIONS")!="true" or os.getenv("GITHUB_EVENT_NAME")!="pull_request":
        raise RuntimeError("Offline PR CI only")
    tmp=Path(os.environ["RUNNER_TEMP"]).resolve()
    out=tmp/"super-ai1-d4c2b-package"
    out.mkdir(exist_ok=False)
    sources={p:(ROOT/p).read_bytes() for p in SOURCES}
    combined=("-- SUPER-AI1.D.4.C2.B staging-only; default disabled, NOLOGIN.\n"
              "-- Generated from the two reviewed sources; never install in production.\nBEGIN;\n"+
              "\n".join(body(b) for b in sources.values())+"COMMIT;\n").encode()
    with tempfile.TemporaryDirectory(dir=tmp) as d:
        wd=Path(d)
        env={k:os.environ[k] for k in ("PATH","HOME","LANG") if k in os.environ}
        subprocess.run(["supabase","init"],cwd=wd,env=env,check=True,capture_output=True,timeout=30)
        subprocess.run(["supabase","migration","new",NAME],cwd=wd,env=env,check=True,capture_output=True,timeout=30)
        files=list((wd/"supabase"/"migrations").glob("*_"+NAME+".sql"))
        if len(files)!=1 or not re.fullmatch(r"[0-9]{14}_"+NAME+r"\.sql",files[0].name):
            raise RuntimeError("CLI migration name invalid")
        path=out/files[0].name
        path.write_bytes(combined)
    receipt={"contract":"super-ai1-d4c2b-offline-package-v1","target":"staging",
             "head_sha":os.environ["GITHUB_SHA"],"run_id":os.environ["GITHUB_RUN_ID"],
             "migration":path.name,"sha256":sha(combined),
             "sources":{p:sha(b) for p,b in sources.items()},
             "active":False,"remote_installation":False}
    (out/"receipt.json").write_text(json.dumps(receipt,sort_keys=True,indent=2)+"\n")
    print("SUPER_AI1_D4C2B_OFFLINE_PACKAGE="+json.dumps(receipt,sort_keys=True,separators=(",",":")))
if __name__=="__main__":
    main()
