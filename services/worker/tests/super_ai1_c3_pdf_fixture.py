"""Real PDF bytes for disposable C.3.2 / C.3.P.2 tests only."""
import hashlib
from test_net_pro_producers_catalog_b3b_pdf import pdf_bytes
from super_ai1_c3_fixture import snapshot, NOW
from app.net_pro_producers_catalog_b3b_pdf import _read_pdf_lines
from app.super_ai1_private_pdf import interpret_private_pdf

TECH="EN 10219 | S355J2H | RHS | 200x100x6"
REQUEST="Richiesta 40 pz tubo 200x100x6 S355J2H EN 10219 lunghezza 12 m"

def catalog_fixture():
    data=pdf_bytes([TECH,"EN 10219 | S355J2H | RHS | 100-200x100x6"])
    s=snapshot(data)
    for k in ("grant","submission"):
        s[k]["document_format"]="pdf"
        s[k]["source_url"]="https://mill.example.test/catalog.pdf"
    # The independent fixture expects one exact tuple. Locate its original
    # layout line, not the extractor's candidate result.
    p=_read_pdf_lines(data)[0]
    matches=[(i,line) for i,line in enumerate(p["lines"],1) if line.strip()==TECH]
    assert len(matches)==1
    i,line=matches[0]
    row=s["rows"][0]
    row.update({"source_locator":f"pdf_page:1:line:{i}","source_page":1,"source_line":i,
                "source_line_sha256":hashlib.sha256(line.encode()).hexdigest(),
                "extraction_method":"pypdf_layout_exact_line_v1","verification":None,
                "standard":"EN10219","grade":"S355J2H","shape":"RHS","dimensions_mm":[200,100,6]})
    s["rows"]=[row]
    return s,data

def private_fixture():
    content=pdf_bytes([REQUEST])
    return content,interpret_private_pdf(content)
