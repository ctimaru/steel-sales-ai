#!/usr/bin/env python3
"""Rebuild only the public reference fixture from the hash-pinned SITUAS export.
No database connection or credentials; the output is fixture SQL for local rehearsal only.
"""
import argparse
import csv
import hashlib
import json
from pathlib import Path

p = argparse.ArgumentParser(description=__doc__)
p.add_argument('csv', type=Path)
p.add_argument('manifest', type=Path)
p.add_argument('output', type=Path)
a = p.parse_args()
raw = a.csv.read_bytes()
manifest = a.manifest.read_bytes()
if hashlib.sha256(raw).hexdigest() != '7c690fc2e56117195a4bcc84a12016e9f1b8c647f100b303135b33842ba117e4':
    raise ValueError('SITUAS source digest mismatch')
if hashlib.sha256(manifest).hexdigest() != 'f7153c10638f4621f2c3c058702a88b1f9b4976914c8526ee60d0d9e75f7b036':
    raise ValueError('Reviewed 27-row manifest digest mismatch')
diff = {d['istat_code']: d for d in json.loads(manifest)['changes']}
REGIONS = {"01":"Piemonte","02":"Valle d'Aosta","03":"Lombardia","04":"Trentino-Alto Adige",
           "05":"Veneto","06":"Friuli-Venezia Giulia","07":"Liguria","08":"Emilia-Romagna",
           "09":"Toscana","10":"Umbria","11":"Marche","12":"Lazio","13":"Abruzzo","14":"Molise",
           "15":"Campania","16":"Puglia","17":"Basilicata","18":"Calabria","19":"Sicilia","20":"Sardegna"}
rows = []
codes = set()
for r in csv.DictReader(raw.decode('utf-8-sig').splitlines(), delimiter=';'):
    key = r['Codice Comune (alfanumerico)']
    if key in codes:
        raise ValueError('Duplicate ISTAT code')
    codes.add(key)
    after = {"municipality_name":r['Comune (dizione italiana)'], "province_code":r['Sigla automobilistica'],
             "province_name":r['Provincia/Uts'], "region_code":r['Codice Regione']}
    if key in diff and diff[key]['after'] != after:
        raise ValueError('Reviewed change mismatch')
    row = diff[key]['before'] if key in diff else after
    n = row['municipality_name']
    rows.append([key,n,n.lower(),row['province_code'],row['province_name'],row['region_code'],REGIONS[row['region_code']]])
if len(rows) != 7894 or len(diff) != 27 or not set(diff) <= codes:
    raise ValueError('Reference cardinality mismatch')
def q(s):
    return "'" + s.replace("'", "''") + "'"
with a.output.open('w', encoding='utf-8') as f:
    for i in range(0,len(rows),500):
        f.write("INSERT INTO public.network_it_municipalities(istat_code,municipality_name,municipality_normalized,"
                "province_code,province_name,region_code,region_name) VALUES ")
        f.write(",\n".join("("+",".join(map(q,row))+")" for row in rows[i:i+500])+";\n")
