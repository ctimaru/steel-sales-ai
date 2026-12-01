import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const sql=readFileSync(new URL("../../../supabase/migrations/20261201132500_net_geo3_national_evidence_cycle.sql",import.meta.url),"utf8");

test("GEO3.A national municipality uniqueness precedes regional publication",()=>{
  const func=sql.slice(sql.indexOf("CREATE OR REPLACE FUNCTION private.net_it_region_auto3_evidence_geo_publish("),
                       sql.indexOf("-- Existing owner-enabled Piemonte and Lombardia"));
  assert.match(func,/JOIN public\.network_it_municipalities m\s+ON m\.is_current\s+AND m\.province_code=t\.province_code/);
  assert.match(func,/unique_company AS \(\s+SELECT company_id\s+FROM verified\s+GROUP BY company_id\s+HAVING count\(DISTINCT istat_code\)=1/);
  assert.match(func,/JOIN unique_company agreed ON agreed\.company_id=v\.company_id\s+WHERE v\.region_name=p_region/);
  assert.match(func,/DISTINCT ON \(o\.company_id\)/);
  assert.doesNotMatch(func,/ON m\.is_current AND m\.region_name=p_region/);
});

test("GEO3.A preserves delegated identity, privacy, source, and RLS boundaries",()=>{
  for(const key of [
    "proof.identity_confidence>=0.94",
    "proof.page_evidence_hash~'^[a-f0-9]{64}$'",
    "c.personal_data_detected IS NOT TRUE",
    "c.match_signals='[]'::jsonb",
    "a.policy='first_party_minimal_facts_only_v1'",
    "geography",
  ].filter(x=>x!=="geography")) assert.ok(sql.includes(key),key);
  assert.match(sql,/session_user <> 'postgres' OR auth\.uid\(\) IS NOT NULL/);
  assert.match(sql,/NOT EXISTS \(\s+SELECT 1 FROM public\.network_it_geo_evidence_candidates/);
  assert.match(sql,/NOT EXISTS \(\s+SELECT 1 FROM public\.network_facilities/);
  assert.match(sql,/REVOKE ALL ON FUNCTION private\.net_geo3_national_evidence_cycle/);
});

test("GEO3.A bounded single cron rotates outside existing Piemonte and Lombardia lanes",()=>{
  assert.match(sql,/p_max_per_region NOT BETWEEN 1 AND 25/);
  assert.match(sql,/p\.region NOT IN \('Piemonte','Lombardia'\)/);
  assert.match(sql,/v_hour \* 2 \+ i/);
  assert.equal((sql.match(/SELECT cron\.schedule\(/g)||[]).length,1);
  assert.match(sql,/'net-geo3-italy-evidence-cycle','53 \* \* \* \*'/);
  assert.match(sql,/'unverified'/);
});
