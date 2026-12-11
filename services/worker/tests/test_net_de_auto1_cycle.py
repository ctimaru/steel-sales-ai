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


def test_record_sql_canonicalizes_all_evidence_urls_and_holds_invalid_ones():
    import base64
    import re
    from copy import deepcopy
    finding={"outcome":"supported","legal_name":"Muster Metall GmbH",
             "role":"processor_service_provider","country_code":"DE",
             "source_url":"https://"+DOMAIN+":443/produkte",
             "impressum_source_url":"https://"+DOMAIN+":443/impressum",
             "terms_source_url":"https://www."+DOMAIN+":443/agb",
             "terms_checked":True,"restriction_detected":False,
             "rights_attested":False,"publication_eligible":False}
    def payload(value):
        sql=c.record_sql(DOMAIN,TOKEN,value)
        encoded=re.search(r"decode\('([A-Za-z0-9+/=]+)'",sql).group(1)
        return json.loads(base64.b64decode(encoded))["finding"]
    saved=payload(finding)
    for key in ("source_url","impressum_source_url","terms_source_url"):
        assert saved[key]==finding[key].replace(":443","")
    assert ":443" in finding["source_url"]
    assert saved["publication_eligible"] is False
    for key in ("source_url","impressum_source_url","terms_source_url"):
        invalid=deepcopy(finding)
        invalid[key]="https://outside.example:443/"
        assert payload(invalid)=={"outcome":"insufficient_evidence"}
