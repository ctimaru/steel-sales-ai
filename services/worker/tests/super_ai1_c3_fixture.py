"""Generate a private synthetic catalog fixture. No hosted credentials."""
from datetime import datetime, timedelta, timezone
import hashlib

COMPANY = "00000000-0000-4000-8000-000000000004"
CATALOG = "00000000-0000-4000-8000-000000000003"
CSV = ("standard,grade,shape,dimensions_mm\n"
       "EN 10219,S355J2H,RHS,200x100x6\n"
       "EN 10219,S235JRH,SHS,100x100x5\n"
       "EN 10210,S355J2H,CHS,OD 608x12\n").encode()
NOW = datetime(2026, 12, 8, 15, 0, tzinfo=timezone.utc)
URL = "https://mill.example.test/catalog.csv"
# Independent hand-written gold set, not parser-derived.
GOLD = [
    {"sourceLocator":"csv_row:2","standard":"EN 10219","grade":"S355J2H","shape":"RHS","dimensionsMm":[200,100,6]},
    {"sourceLocator":"csv_row:3","standard":"EN 10219","grade":"S235JRH","shape":"SHS","dimensionsMm":[100,100,5]},
    {"sourceLocator":"csv_row:4","standard":"EN 10210","grade":"S355J2H","shape":"CHS","dimensionsMm":[608,12]},
]

def iso(d):
    return d.isoformat().replace("+00:00","Z")

def snapshot(content=CSV):
    digest=hashlib.sha256(content).hexdigest()
    common={"catalog_id":CATALOG,"company_id":COMPANY,"document_sha256":digest,"source_url":URL,"edition":"2026","document_format":"csv"}
    grant={**common,"rights":["extract","store_derived","use_in_producer_search"],"verification_method":"verified_company_authorization","verified_at":iso(NOW-timedelta(days=2)),"expires_at":iso(NOW+timedelta(days=30)),"status":"approved","revoked_at":None}
    sub={**common,"state":"in_analysis","uploaded_at":iso(NOW-timedelta(days=3)),"source_checked_at":grant["verified_at"],"source_match_sha256":digest,"withdrawn_at":None}
    producer={"id":COMPANY,"name":"Synthetic mill","country_code":"IT","website_domain":"mill.example.test","publication_status":"published","archived_at":None,"role_active":True,"owner_authority_current":True}
    rows=[]
    for i,r in enumerate(GOLD,5):
        rowid="00000000-0000-4000-8000-"+str(i).zfill(12)
        row={"id":rowid,"catalog_id":CATALOG,"company_id":COMPANY,"document_sha256":digest,"source_locator":r["sourceLocator"],"source_page":None,"source_line":None,"source_line_sha256":None,"extraction_method":None,"standard":r["standard"].replace(" ",""),"grade":r["grade"],"shape":r["shape"],"dimensions_mm":r["dimensionsMm"],"evidence_status":"pending_verification","observed_at":iso(NOW-timedelta(days=1))}
        row["verification"]={"candidate_row_id":rowid,"catalog_id":CATALOG,"company_id":COMPANY,"document_sha256":digest,"source_locator":row["source_locator"],"verification_method":"licensed_csv_exact_row_v1","evidence_status":"source_verified","verified_at":iso(NOW-timedelta(hours=12)),"stale_at":None}
        rows.append(row)
    return {"contract":"super-ai1-c2-canonical-snapshot-v1","status":"eligible","grant":grant,"submission":sub,"producer":producer,"rows":rows}
