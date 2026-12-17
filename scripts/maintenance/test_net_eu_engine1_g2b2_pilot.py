import hashlib
from pathlib import Path
import unittest
from unittest.mock import patch
import net_eu_engine1_g2b2_pilot as p

class PilotGuard(unittest.TestCase):
    def test_exact_gate(self):
        for run_id,name in p.GATES.items():
            r={"id":run_id,"name":name,"head_sha":p.LEDGER_HEAD,"repository":{"full_name":p.REPO},
               "event":"pull_request","status":"completed","conclusion":"success"}
            p.verify_gate(r,run_id,name)
            for k,v in (("head_sha","0"*40),("conclusion","failure"),("status","in_progress"),("event","push"),("name","different")):
                with self.assertRaises(RuntimeError): p.verify_gate({**r,k:v},run_id,name)

    def test_missing_history_stops_before_catalog(self):
        with patch.object(p,"ledger",return_value={}),patch.object(p,"read_json") as read:
            with self.assertRaises(RuntimeError): p.verify_catalog({})
            read.assert_not_called()

    def test_unsafe_catalog(self):
        with patch.object(p,"ledger",return_value=p.PREREQUISITES),patch.object(p,"read_json",return_value={**p.EXPECTED,"writes":7}):
            with self.assertRaises(RuntimeError): p.verify_catalog({})
        with patch.object(p,"ledger",return_value=p.PREREQUISITES),patch.object(p,"read_json",return_value=p.EXPECTED):
            p.verify_catalog({})

    def test_immutable_migration_hash(self):
        f=p.ROOT/"supabase"/"migrations"/p.LEDGER_FILE
        self.assertEqual(hashlib.sha256(f.read_bytes()).hexdigest(),p.LEDGER_SHA)

if __name__=="__main__":
    unittest.main()
