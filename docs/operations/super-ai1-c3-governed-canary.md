# SUPER-AI1.C.3 — Governed catalog canary and private document intake

Refs #1732, #1733, #1737. Founder approved development. Main 955d31e,
previous exact head d4b62a3 (C.2 dedicated acceptance passed). Production
read-only inventory still 204 links, 77 producers, zero eligible licensed
catalogs and zero submissions. No real canary is possible yet. #1715
continues to own concurrent OPS1 files.

## C.3.1 — byte-bound CSV review candidate, no publication

Reuse the existing B1 licensed CSV parser and B3 exact source-row recheck
from services/worker/app. The C.2 canonical maintenance snapshot must be
trusted and current, with approved exact rights, source match and active
owner authority. The caller must already be authorized to read the exact
private bytes, and must independently bind that authority to the document.
The worker rehashes the bytes via B1, re-reads the original logical rows
via B3, returns bounded allowlisted facts and rejected counts; no fetch,
RPC, queue, storage, license or write. Reuse existing parser geometry;
no extra parser or crawler.

The web-side private review gate independently revalidates the C.2 snapshot,
fresh worker receipt, exact canonical verified rows and manually prepared
gold set (one complete tuple per locator, no rejected rows). It fingerprints
scope, document revision, current rights and canonical verification IDs and
dates. Independent trusted reviewer approval binds this fingerprint. A
reviewed candidate is still private, has canPublish=false, joint=[], no
training authorization. This is not a review registry, auth system or
public capability writer. Do not construct the receipt/benchmark/review
from user or LLM claims. Live integration must establish issuer, storage
reader, reviewer authority and durable canonical review, revalidate rights
and moderation at use time, and implement coordinated canonical publication.

The offline fixture builds three exact CSV rows with an independent hand-
written gold set, and checks changed bytes, cross-row/range, expiry/revocation
and scope. CI hands the actual worker output to TypeScript. The test only
models a private reviewed candidate and explicitly creates fixture-only
B.1 evidence for matching: exact vs mismatched wall/grade/standard, no stock
or manufacturer claim. No synthetic evidence written to hosted DB.
PDF remains in C.2 pending quarantine; PDF byte re-verification and real
review are future work (reuse B3.B, do not invent a reviewer).

## C.3.P — private commercial document interpretation
Reuse makeRfqAiBatchFromParserV4 and canonical RFQAI normalization, not
another parser or calculator. Bind a trusted parser receipt to exact private
source ID, digest, actor/organization, intent, purpose and short expiry.
Deny foreign, revoked, stale, digest-mismatched sources. Only explicitly
requested buyer lines proceed to review; quotes and ambiguous items require
manual review. Catalogs route to existing owner-submission process, never
public learning from a customer file. Preserve real page/row/line locators
only; otherwise existing adapter emits observation_index. No buyer target
from offer price; no default 12m. Output is tenant_private, pending human
review, not saved/approved/sent. No actual attachment parser run or upload
route changed here. The next step is binding the existing authenticated
attachment/ParserV4 receipt and review UX to the boundary.

No new paid LLM, migration, production deployment, grants, or Niki changes.
Actual first license/source match and staged catalog services remain blockers
for hosted canary. Do not convert link-only observations into licensed data.
