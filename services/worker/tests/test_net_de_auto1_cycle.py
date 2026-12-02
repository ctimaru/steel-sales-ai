import json
from unittest.mock import patch
from uuid import UUID
import pytest
from app import net_de_auto1_cycle as c

REF = "ecrafjdummcdfycznitx"
DOMAIN = "muster.example"
TOKEN = str(UUID(int=1))
ENV = {"NET_DE_AUTO1_MAINTENANCE_ENABLED":"true","PGHOST":"db."+REF+".supabase.co",
       "PGPORT":"5432","PGDATABASE":"postgres","PGUSER":"postgres",
       "PGSSLMODE":"verify-full","PGPASSWORD":"fixture_only",
       "PGHOSTADDR":"127.0.0.1","PGOPTIONS":"-c search_path=public","PGSERVICE":"wrong"}

def test_dry_run_no_db_or_sites():
    with patch.object(c,"psql_json",side_effect=AssertionError), patch.object(c.reviewer,"run",side_effect=AssertionError):
        assert c.run()["claimed"] == 0
    for limit in (0,51,True):
        with pytest.raises(ValueError):
            c.run(limit)

def test_target_and_env_guard():
    actual = c.maintenance_env(REF,ENV)
    for k in ("PGHOSTADDR","PGOPTIONS","PGSERVICE","NET_DE_AUTO1_MAINTENANCE_ENABLED"):
        assert k not in actual
    for changes in ({"PGHOST":"db.other.supabase.co"},{"PGSSLMODE":"require"},
                    {"PGPORT":"6543"},{"PGUSER":"anon"},{"NET_DE_AUTO1_MAINTENANCE_ENABLED":"false"}):
        with pytest.raises(ValueError):
            c.maintenance_env(REF,{**ENV,**changes})

def test_claim_to_record_is_private_only(monkeypatch):
    claim={"contract":c.CONTRACT,"status":"claimed","claimed":1,
           "items":[{"domain":DOMAIN,"lease_token":TOKEN}],"published":0}
    saved={"contract":c.CONTRACT,"status":"recorded","state":"retry","published":0,"publication_eligible":False}
    with patch.object(c,"maintenance_env",return_value={}), \
         patch.object(c,"psql_json",side_effect=[claim,saved]) as db, \
         patch.object(c.reviewer,"run",return_value={"published":0,"staged":0,
              "findings":[{"domain":DOMAIN,"outcome":"source_unreachable"}]}) as inspect:
        report=c.run(execute=True,project_ref=REF)
    inspect.assert_called_once_with([DOMAIN],fetch=True)
    assert db.call_count==2 and report["recorded"]==1 and report["states"]=={"retry":1}
    assert DOMAIN not in db.call_args.args[0] and TOKEN not in db.call_args.args[0]

def test_no_fetch_if_disabled():
    with patch.object(c,"maintenance_env",return_value={}), \
         patch.object(c,"psql_json",return_value={"contract":c.CONTRACT,"status":"disabled","claimed":0,"items":[],"published":0}), \
         patch.object(c.reviewer,"run",side_effect=AssertionError):
        assert c.run(execute=True,project_ref=REF)["claim_status"]=="disabled"
