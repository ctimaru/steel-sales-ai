"""NET-DE-AUTO1.C: bounded first-party German company evidence.

Evidence-only. No database or publication privileges, no contact harvesting.
Transport reuses main's public-IP-pinned TLS, bounded HTML and robots checks.
A German website or Impressum link alone is not proof of legal identity.
"""
from __future__ import annotations

import argparse
from collections import Counter
import concurrent.futures
import json
from pathlib import Path
from html.parser import HTMLParser
import re
import time
import unicodedata
from urllib.parse import unquote, urljoin, urlsplit

from .company_discovery import (_extract_structured_data, _walk_structured_nodes,
                               _PublicHTMLParser, _OfficialContentEvidenceParser)
from .net_pro_producers_catalog_discovery import (
    DiscoveryProblem, _read_firstparty_bytes, _official_url, _robots_allows, USER_AGENT,
)

MAX_BATCH = 50
MAX_CONCURRENCY = 8
MAX_PAGES = 4
MAX_DELAY = 5
COUNTRIES = {"de", "deu", "deutschland", "germany"}
DOMAIN = re.compile(r"[a-z0-9][a-z0-9.-]*[.][a-z]{2,24}")
HOSTED = re.compile(r"(^|[.])(weblocator[.]de|regional[.]de|jimdo[.]com|jimdoweb[.]com|kpage[.]de|comodul[.]de|facebook[.]com|instagram[.]com|linkedin[.]com|wordpress[.]com|wixsite[.]com)$")
LEGAL = re.compile(r"(?:\bgmbh\s*(?:&|und)\s*co[.]?\s*kg|\bgmbh|\bag|\bse|\bkg|\bohg|\bug\s*\(haftungsbeschrankt\))$", re.I)
BAD_NAME = re.compile(r"^(?:copyright|kontakt|impressum|datenschutz|willkommen|privacy|www\b)|https?://|[@<>\r\n]", re.I)
NEGATION = re.compile(r"\b(?:kein\w*|nicht|niemals|ohne|ehemalig\w*|not|never|without|no longer)\b", re.I)
ROLE_PATTERNS = {
    "processor_service_provider": r"\b(?:stahlbau|metallbau|blechbearbeitung|blechverarbeitung|rohrbiegen|rohrlaserschneiden|rohrlaser|laserschneiden|stahlverarbeitung|metallbearbeitung|schweissarbeiten|schweisstechnik|metallverarbeitung)\b|\b(?:bearbeiten|verarbeiten|schneiden|schweissen|biegen)\b.{0,50}\b(?:stahl|metall|blech\w*|rohr\w*)\b",
    "producer": r"\b(?:stahlrohrhersteller|rohrhersteller|stahlprofilhersteller|stahlwerk)\b|\b(?:hersteller|herstellung|produktion|fertigung)\s+(?:von\s+)?(?:stahlrohr\w*|stahlprofil\w*|stahl\b|hohlprofil\w*|stahlblech\w*)|\b(?:produzieren|fertigen|herstellen)\b.{0,45}\b(?:stahlrohr\w*|stahlprofil\w*|hohlprofil\w*|stahlblech\w*)",
    "trader_distributor": r"\b(?:stahlhandel|stahlgrosshandel|rohrhandel|stahlrohrhandel|stahlvertrieb|stahlhaendler|stahlhandler|metallgrosshandel|edelstahlhandel)\b|\b(?:handel|grosshandel|vertrieb|verkauf)\s+(?:mit\s+|von\s+)?(?:stahl\w*|edelstahl\w*|metall\w*|rohr\w*)",
    "end_user": r"\b(?:herstellung|hersteller|produktion|fertigung)\s+(?:von\s+)?(?:maschinen|industrieanlagen|fahrzeugen|anhangern|landmaschinen|nutzfahrzeugen|schienenfahrzeugen)\b|\b(?:produzieren|fertigen|bauen)\b.{0,45}\b(?:maschinen|industrieanlagen|fahrzeuge|anhanger|landmaschinen|nutzfahrzeuge|schienenfahrzeuge)\b",
}
TERMS = re.compile(r"(?:agb|nutzungsbedingungen|nutzungsrechte|terms|bedingungen)", re.I)
IMPRESSUM = re.compile(r"(?:impressum|imprint|anbieterkennzeichnung)", re.I)
PRIORITY = re.compile(r"(?:impressum|imprint|uber-uns|ueber-uns|unternehmen|about|leistungen|services|produkte|products|fertigung)", re.I)
TERMS_CONTENT = re.compile(r"\b(?:allgemeine\s+geschaftsbedingungen|nutzungsbedingungen|terms\s+(?:of\s+use|and\s+conditions))\b", re.I)
RESTRICT = re.compile(r"\b(?:scrap\w*|crawl\w*|automatisiert\w*|datenextraktion|datenbank\w*|weiterverwend\w*|vervielfaltig\w*|wiederverwend\w*|urheberrecht\w*|alle\s+rechte\s+vorbehalten|all\s+rights\s+reserved|reproduc\w*|reuse)\b", re.I)


def fold(value: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", value.casefold())
                   if not unicodedata.combining(c))


# Navigation hints only: these labels never establish an industrial role.
# Decode percent-escaped accents for ranking, not for transport or identity.
ACTIVITY_PATH = re.compile(
    r"(?:^|[/_.-])(?:leistungen|fertigung|produkte|services|products|"
    r"metallbau|stahlbau|blechbearbeitung|blechverarbeitung|rohrbearbeitung|"
    r"rohrbiegen|rohrlaserschneiden|maschinenbau|zerspanung|laserschneiden|"
    r"schweissen|stahlhandel|sortiment|kompetenzen|technologien)(?:$|[/_.-])", re.I)


def navigation_path(url):
    return fold(unquote(urlsplit(url).path, errors="replace"))


def priority_link(url):
    path=navigation_path(url)
    return bool(PRIORITY.search(path) or ACTIVITY_PATH.search(path)
                or re.search(r"(?:^|/)(?:uber|ueber)(?:/|[.]html?$|$)",path))


# Diagnostics are optional, local to an attempted site, and never enter a
# finding or the immutable persistence contract. Reasons are finite enums.
DIAGNOSTIC_REASONS = frozenset({
    "supported_structured","supported_editorial","no_reachable_page",
    "notice_unverified_or_conflicting","structured_identity_or_activity_conflict",
    "notice_unverified","missing_verified_notice","multiple_notice_identities",
    "no_industrial_role","multiple_industrial_roles","structured_identity_mismatch",
    "structured_role_mismatch","invalid_evidence_url",
})
FETCH_REASONS = frozenset({
    "blocked_or_redirect","crawl_delay_exceeds_budget","http_unavailable",
    "redirect_chain","unsafe_source","unsafe_dns","dns_failed","not_html",
    "compressed","html_too_large","redirect_non_firstparty","transport_or_parse",
})


def diagnostic_result(diagnostics, reason, result):
    if diagnostics is not None:
        diagnostics["reason"]=reason
    return result


def valid_domain(value: object) -> bool:
    return (isinstance(value, str) and len(value) <= 253 and bool(DOMAIN.fullmatch(value))
            and not value.startswith("www.") and not HOSTED.search(value)
            and all(1 <= len(p) <= 63 and not p.startswith("-") and not p.endswith("-")
                    and p not in {"localhost", "local", "internal"} for p in value.split(".")))


# Production must be an assertion about this organization, not a supplier,
# quoted partner, product availability or a bare industry keyword. The same
# conservative subject/predicate grammar is used for JSON-LD and visible prose.
# An offer of manufacturing services alone does not establish own production.
# A role/product noun must end at a complete grammatical object.
# Hyphenated compounds (including Unicode dashes), slash-joined product
# names and unknown following nouns are not evidence of own activity.
# The finite continuation vocabulary deliberately prefers precision.
_OBJECT_END = (
    r"\b(?=$|[.!?;]|,\s*|\s+(?:und|sowie|fur|in|an|aus|mit|nach|seit|"
    r"weltweit|europaweit|deutschlandweit|spezialisiert)\b)"
)

_PRODUCED_GOOD = r"(?:stahlrohr(?:e|en|s)?|stahlprofil(?:e|en|s)?|hohlprofil(?:e|en|s)?|stahlblech(?:e|en|s)?|stahl)"
_MANUFACTURER = r"(?:hersteller\s+(?:von\s+)?"+_PRODUCED_GOOD+r"|stahlrohrhersteller|rohrhersteller|stahlprofilhersteller|stahlwerk)"
_PRODUCTION_OTHER_SUBJECT = re.compile(
    r"\b(?:lieferant(?:en)?|zulieferer(?:n)?|partner(?:n)?|kunden?|auftraggeber(?:n)?|"
    r"dienstleister(?:n)?|konkurrent(?:en)?|dritte[nr]?|andere[nr]?\s+(?:firma|unternehmen)|"
    r"im\s+auftrag|lassen|lohnfertig\w*|fremdfertig\w*|auftragsfertig\w*|subunternehm\w*|"
    r"extern\w*|ausgelager\w*|outsourc\w*|durch|vergeben|handelsware|bezogen|beziehen)\b",re.I)


def _assertion_sentences(paragraph, name):
    """Split prose without splitting the legal name at e.g. 'Co. KG'."""
    text=fold(paragraph)
    legal_name=fold(name)
    if not legal_name:
        return []
    # Replace periods within the exact leading subject only for splitting.
    marker=legal_name.replace(".","\u0001")
    if marker!=legal_name:
        text=text.replace(legal_name,marker)
    return [s.strip().replace("\u0001",".") for s in re.split(r"(?<=[.!?;])\s+",text) if s.strip()]


def own_producer_assertion(paragraph, name):
    legal_name=re.escape(fold(name))
    personal = re.compile(
        r"^wir\s+(?:sind\s+(?:(?:ein|der)\s+)?(?:(?:fuhrender|spezialisierter|deutscher)\s+)?"
        +_MANUFACTURER+_OBJECT_END+r"|(?:produzieren|fertigen|herstellen)\s+(?:eigene\s+)?"
        +_PRODUCED_GOOD+_OBJECT_END+r"|stellen\s+(?:eigene\s+)?"+_PRODUCED_GOOD+r"\s+her\b)",re.I)
    corporate = re.compile(
        r"^(?:unser\s+unternehmen|(?:die\s+)?"+legal_name+r")\s+"
        r"(?:ist\s+(?:(?:ein|der)\s+)?(?:(?:fuhrender|spezialisierter|deutscher)\s+)?"
        +_MANUFACTURER+_OBJECT_END+r"|(?:produziert|fertigt)\s+(?:eigene\s+)?"
        +_PRODUCED_GOOD+_OBJECT_END+r"|stellt\s+(?:eigene\s+)?"+_PRODUCED_GOOD+r"\s+her\b)",re.I)
    for sentence in _assertion_sentences(paragraph,name):
        if (NEGATION.search(sentence) or _THIRD_PARTY.search(sentence)
                or _THIRD_PARTY_EXTRA.search(sentence)
                or _PRODUCTION_OTHER_SUBJECT.search(sentence)):
            continue
        if personal.search(sentence) or corporate.search(sentence):
            return True
    return False


def official_organization(html: str, domain: str) -> list[tuple[str, str | None, bool]]:
    """Only explicit corporate legalName + same-node DE country + official URL."""
    found = []
    for root in _extract_structured_data(html):
        for node in _walk_structured_nodes(root):
            kinds = node.get("@type", [])
            kinds = kinds if isinstance(kinds, list) else [kinds]
            if not any(k in ("Organization", "Corporation", "LocalBusiness") for k in kinds):
                continue
            url, name, address = node.get("url"), node.get("legalName"), node.get("address")
            if not isinstance(url, str) or not _official_url(url, domain) or urlsplit(url).query:
                continue
            if not isinstance(name, str) or not isinstance(address, dict):
                continue
            country = address.get("addressCountry")
            if isinstance(country, dict):
                country = country.get("name")
            if not isinstance(country, str):
                continue
            name = " ".join(name.split())
            if not (5 <= len(name) <= 120 and LEGAL.search(fold(name)) and not BAD_NAME.search(name)
                    and all(c.isalnum() or c in " .&'’()-," for c in name)):
                # An explicit same-site legalName with address and country
                # is still contradictory evidence when its form is unsupported.
                if name:
                    found.append((name,None,True))
                continue
            if fold(country.strip()) not in COUNTRIES:
                found.append((name, None, True))
                continue
            description = node.get("description")
            if isinstance(description, str) and 20 <= len(description) <= 2000:
                description = fold(description)
                mentions = {role for role, pattern in ROLE_PATTERNS.items() if re.search(pattern, description)}
                roles = editorial_roles(description,name)
                # Bare or conflicting role mentions are ambiguity signals only.
                # They cannot become evidence or be rescued by a different page.
                conflict = (len(roles) > 1 or bool(mentions - roles)
                            or bool(NEGATION.search(description) or _THIRD_PARTY.search(description)
                                    or _THIRD_PARTY_EXTRA.search(description)))
                found.append((name, next(iter(roles)) if len(roles) == 1 and not conflict else None, conflict))
            else:
                found.append((name, None, False))
    return found


def persisted_evidence_url(url, domain):
    """Match the immutable SQL URL contract without changing transport.

    An explicitly fetched default HTTPS port has the same origin. Remove only
    that port (and normalize DNS case); never rewrite the fetched path or
    accept credentials, another host, a query, fragment or unverified port.
    """
    if not isinstance(url,str) or not valid_domain(domain) or not _official_url(url,domain):
        return None
    if any(ch.isspace() or ord(ch)<32 or 127<=ord(ch)<=159 for ch in url):
        return None
    if any(ch in url for ch in ("?","#","\\")):
        return None
    parsed=urlsplit(url)
    host=parsed.hostname or ""
    if host not in (domain,"www."+domain) or parsed.netloc.lower() not in (host,host+":443"):
        return None
    canonical="https://"+host+parsed.path
    return canonical if 9<=len(canonical)<=1200 else None


def canonical_evidence(finding,domain):
    """A malformed evidence URL is a held finding, never an invalid DB lease."""
    if finding.get("outcome")!="supported":
        return finding
    result=dict(finding)
    for key in ("source_url","impressum_source_url","terms_source_url"):
        if key not in finding:
            return {"outcome":"insufficient_evidence"}
        url=finding[key]
        if url is None and key!="source_url":
            continue
        normalized=persisted_evidence_url(url,domain)
        if normalized is None:
            return {"outcome":"insufficient_evidence"}
        result[key]=normalized
    return result


def analyze_structured(pages: list[tuple[str, str]], domain: str, terms_urls: set[str]) -> dict:
    if not valid_domain(domain):
        raise ValueError("Invalid corporate domain")
    facts = {}
    identities = set()
    conflict = restricted = False
    terms_source = impressum_source = None
    for url, html in pages:
        if not _official_url(url, domain) or urlsplit(url).query:
            continue
        nodes = official_organization(html, domain)
        for name, role, contradictory in nodes:
            identities.add(fold(name))
            conflict = conflict or contradictory
            if role is not None:
                facts.setdefault((fold(name), role), (name, role, url))
        parser = _PublicHTMLParser()
        parser.feed(html)
        body = fold(" ".join(parser._text))
        if url in terms_urls and len(body.strip()) >= 100 and TERMS_CONTENT.search(body):
            terms_source = url
        if IMPRESSUM.search(urlsplit(url).path) and "impressum" in body:
            impressum_source = url
        restricted = restricted or bool(RESTRICT.search(body))
    if len(facts) != 1 or len(identities) != 1 or conflict:
        return {"outcome": "insufficient_evidence"}
    name, role, source = next(iter(facts.values()))
    return canonical_evidence(
        {"outcome": "supported", "legal_name": name, "role": role,
         "country_code": "DE", "source_url": source,
         "impressum_source_url": impressum_source,
         "terms_checked": terms_source is not None, "terms_source_url": terms_source,
         "restriction_detected": restricted,
         "rights_attested": False, "publication_eligible": False},domain)



# Fallback: an explicit legal notice, and independently source-backed,
# first-person industrial prose. No footer/menu/keyword-only classification.
_NOTICE_SKIP = {"head","title","nav","header","footer","aside","script","style","noscript","svg","template","form","a","button"}
_NOTICE_BLOCKS = {"p","div","section","article","address","li","td","tr","h1","h2","h3","h4","h5","h6"}
_NOTICE_VOID = {"area","base","br","col","embed","hr","img","input","link","meta","param","source","track","wbr"}
_NOTICE_CHROME = re.compile(r"(?:^|[-_ ])(?:menu|nav|footer|header|cookie|modal|sidebar|popup)(?:$|[-_ ])",re.I)
_NOTICE_NAME_PREFIX = re.compile(r"^(?:(?:firma|anbieter|gesellschaft|unternehmen|betreiber)\s*:\s*)",re.I)
_NOTICE_NON_NAME = re.compile(r"^(?:vertret|geschaftsfuhrer|verantwortlich|inhaber|register|handelsregister|amtsgericht|haftung|datenschutz|website|webdesign|hosting|design|realisation|realisierung|kontakt|anschrift|adresse|angaben|copyright|impressum)\b",re.I)
_NOTICE_REGISTER = re.compile(r"\b(?:handelsregister|registergericht|amtsgericht|hr[ab]\s*[-:]?\s*\d+)\b",re.I)
_NOTICE_COUNTRY = re.compile(r"^(?:deutschland|germany|(?:d|de)[-\s]+\d{5}\s+.+)$",re.I)

# A domestic corporate registry context is a second route to DE evidence.
# A .de hostname, five-digit postal code, +49 or GmbH alone never establishes
# country. Require all corroborating markers; do not retain tax/registry IDs.
_NOTICE_POSTAL = re.compile(r"^(?:(?:d|de)\s*[-–]\s*)?\d{5}\s+[a-z][a-z .'-]{1,65}$",re.I)
_NOTICE_COURT = re.compile(r"\b(?:amtsgericht|registergericht)\s*:?\s*[a-z][a-z .'-]{2,65}",re.I)
_NOTICE_HR_NUMBER = re.compile(r"\bhr[ab]\s*[-:]?\s*\d(?:[\d ]{0,14}\d)?\b",re.I)
_NOTICE_VAT_LABEL = re.compile(r"(?:umsatzsteuer(?:[- ]identifikationsnummer|[- ]id(?:nr)?[.]?)?|ust[.]?[- ]?id(?:nr)?[.]?|vat[- ](?:id|number))",re.I)
_NOTICE_VAT_DE = re.compile(r"\bde\s*(?:\d\s*){9}(?!\d)",re.I)
_NOTICE_FOREIGN = re.compile(r"^(?:osterreich|austria|schweiz|switzerland|suisse|liechtenstein|luxemburg|luxembourg|frankreich|france|italien|italy|polen|poland|niederlande|netherlands|belgien|belgium|tschechien|czechia|danemark|denmark|grossbritannien|united kingdom|romania|rumanien|(?:at|a|ch|fl|li|lu|fr|f|it|i|pl|nl|be|b|cz|dk|gb|uk|ro)\s*[-–]\s*\d{4,6}\s+.+)$",re.I)

# A DDG heading is not geographic evidence. For its alternate registry
# layout, require an explicit German country marker attached to the operator
# postal address, as well as labelled DE VAT and HR number.
# Official basis: https://www.gesetze-im-internet.de/ddg/__5.html
_NOTICE_DDG_HEADING = re.compile(
    r"^(?:angaben\s+gemass|angaben\s+nach)\s+§\s*5\s+ddg\s*:?\s*$",re.I)
_NOTICE_LABELLED_HR = re.compile(
    r"^handelsregister\s*:\s*hr[ab]\s*[-:]?\s*\d(?:[\d ]{0,14}\d)?(?:\s+[a-z][a-z .'-]{1,65})?\s*$",re.I)


def notice_country(lines, *, postal, ddg_operator_heading=False):
    if any(_NOTICE_FOREIGN.fullmatch(line) for line in lines):
        return False
    # Positive country evidence must belong to THIS operator's address, not
    # a later disclaimer or another location. A DDG heading and bare five
    # digits do not distinguish Germany from Spain or other countries.
    explicit_country = (
        bool(_NOTICE_COUNTRY.fullmatch(lines[postal]))
        or (postal + 1 < len(lines) and lines[postal + 1] in {"deutschland", "germany"})
    )
    if explicit_country and not ddg_operator_heading:
        return True
    # Match the VAT value only within its explicit label or nearby lines.
    # This avoids using an unrelated DE number anywhere in the legal text.
    labelled_vat = any(_NOTICE_VAT_LABEL.search(line) and
                       _NOTICE_VAT_DE.search(" ".join(lines[i:i+3]))
                       for i,line in enumerate(lines))
    standard_register = (any(_NOTICE_COURT.search(line) for line in lines)
                         and any(_NOTICE_HR_NUMBER.search(line) for line in lines))
    if ddg_operator_heading:
        return (explicit_country
                and any(_NOTICE_LABELLED_HR.fullmatch(line) for line in lines)
                and labelled_vat)
    return standard_register and labelled_vat

_THIRD_PARTY = re.compile(r"\b(?:unser(?:e|en|er|em)?\s+kunden|unsere\s+partner|fur\s+hersteller|zulieferer\s+von|im\s+auftrag\s+von|arbeiten\s+mit)\b",re.I)
_THIRD_PARTY_EXTRA = re.compile(r"\b(?:herstellern\s+von|produkte\s+(?:der|von)\s+(?:firma|hersteller)|referenzen|kundenreferenz|stellenangebot|bewerbung|ausbildung|stellenanzeige|wir\s+suchen|(?:kunden|partner|lieferanten|zulieferer|dienstleister)\s*,\s*(?:die|welche|der|denen)|(?:kunden|partner|lieferanten)\s+(?:konnen|schneiden|biegen|bearbeiten|verarbeiten))\b",re.I)

# All role evidence uses the same subject-bound grammar, in both structured
# and editorial channels. An industrial noun elsewhere in a sentence may
# describe a use case, product destination or another company, not the operator.
_PROCESS_NOUN = r"(?:stahlbau|metallbau|blechbearbeitung|blechverarbeitung|rohrbiegen|rohrlaser(?:schneiden)?|laser(?:schneiden|schweissen)|stahlverarbeitung|metallbearbeitung|schweissarbeiten|schweisstechnik|metallverarbeitung)"
_TRADE_NOUN = r"(?:stahlhandel|stahlgrosshandel|rohrhandel|stahlrohrhandel|stahlvertrieb|stahlhaendler|stahlhandler|stahlgrosshandler|rohrhandler|metallgrosshandel|edelstahlhandel|(?:grosshandel|handel|vertrieb|verkauf)\s+(?:mit\s+|von\s+)?(?:stahl|edelstahl|metall)(?:rohr(?:e|en)?|profil(?:e|en)?|blech(?:e|en)?)?)"
_MATERIAL_NOUN = r"(?:stahl|edelstahl|metall|blech(?:e|en|teile|bauteile)?|rohr(?:e|en|teile)?|(?:stahl|edelstahl)(?:rohr(?:e|en)?|profil(?:e|en)?|blech(?:e|en)?))"
_MACHINE_NOUN = r"(?:maschinen|industrieanlagen|fahrzeuge|anhanger|landmaschinen|nutzfahrzeuge|schienenfahrzeuge)"
_PROCESS_PLURAL = r"(?:schneiden|biegen|schweissen|kanten|stanzen|bearbeiten|verarbeiten|formen|zerspanen|lasern)"
_PROCESS_SINGULAR = r"(?:schneidet|biegt|schweisst|kantet|stanzt|bearbeitet|verarbeitet|formt|zerspant|lasert)"
_OTHER_SUBJECT = re.compile(
    r"\b(?:kund(?:e|en)|partner\w*|lieferant\w*|zulieferer\w*|dienstleister\w*|"
    r"dritte\w*|andere\w*\s+(?:unternehmen|firma)|wobei|damit|dass|sodass|wenn|wahrend|"
    r"deren|welche\w*|lohnfertig\w*|fremdfertig\w*|auftragsfertig\w*|subunternehm\w*|"
    r"extern\w*|ausgelager\w*|outsourc\w*|lassen|vergeben|durch)\b",re.I)
_SERVICE_ITEM = re.compile(r"(?:(?P<processor>"+_PROCESS_NOUN+r")|(?P<trader>"+_TRADE_NOUN+r"))"+_OBJECT_END,re.I)
_LIST_JOIN = re.compile(r"\s*(?:,\s*(?:und\s+)?|\bund\s+|\bsowie\s+)",re.I)


_COMPOUND_SUFFIX = re.compile(
    r"^\s*(?:[-\u2010-\u2015\u2212\u00ad/]|(?:software|apps?|plattform\w*|"
    r"portal\w*|system\w*|maschinen\w*|anlagen\w*|zubehor|werkzeug\w*|"
    r"ersatzteil\w*|komponenten\w*|beratung|dienstleistungssoftware|"
    r"schulung\w*|kurs\w*|seminar\w*|ausbildung|bedarf|losung\w*)\b)",re.I)


def _service_list(text):
    """Recognize only immediate coordinated objects, never scan a purpose phrase."""
    roles=set()
    remainder=text
    while True:
        match=_SERVICE_ITEM.match(remainder)
        if not match:
            break
        remainder=remainder[match.end():]
        if _COMPOUND_SUFFIX.match(remainder):
            break
        roles.add("processor_service_provider" if match.lastgroup=="processor" else "trader_distributor")
        join=_LIST_JOIN.match(remainder)
        if not join:
            break
        remainder=remainder[join.end():]
    return roles


def editorial_roles(paragraph,name):
    """Explicit activity of the legal operator, shared by JSON-LD and visible prose."""
    roles=set()
    named=r"(?:unser\s+unternehmen|(?:die\s+)?"+re.escape(fold(name))+r")"
    for sentence in _assertion_sentences(paragraph,name):
        if (not sentence or NEGATION.search(sentence) or _THIRD_PARTY.search(sentence)
                or _THIRD_PARTY_EXTRA.search(sentence) or _OTHER_SUBJECT.search(sentence)):
            continue
        if own_producer_assertion(sentence,name):
            roles.add("producer")
        # Strip only a recognized subject + service predicate. Parse the
        # objects directly attached to it (never a later subordinate clause).
        prefixes=(
            r"^wir\s+(?:bieten|betreiben|ubernehmen|realisieren|erbringen)\s+",
            r"^"+named+r"\s+(?:bietet|betreibt|ubernimmt|realisiert|erbringt)\s+",
            r"^unser(?:e|es)?\s+(?:leistungsspektrum|leistungen|kernkompetenz(?:en)?|angebot|kompetenz(?:en)?)\s+(?:umfasst|umfassen|beinhaltet|beinhalten)\s+",
            r"^wir\s+(?:sind\s+spezialisiert\s+auf|spezialisieren\s+uns\s+auf|konzentrieren\s+uns\s+auf)\s+",
            r"^(?:wir\s+sind|"+named+r"\s+ist)\s+auf\s+",
            r"^(?:wir\s+sind|"+named+r"\s+ist)\s+(?:(?:ein|der)\s+)?",
        )
        for prefix in prefixes:
            match=re.match(prefix,sentence,re.I)
            if match:
                roles.update(_service_list(sentence[match.end():]))
        if (re.match(r"^wir\s+(?:handeln\s+mit|vertreiben|verkaufen)\s+"+_MATERIAL_NOUN+_OBJECT_END,sentence)
                or re.match(r"^"+named+r"\s+(?:handelt\s+mit|vertreibt|verkauft)\s+"+_MATERIAL_NOUN+_OBJECT_END,sentence)):
            roles.add("trader_distributor")
        if (re.match(r"^wir\s+"+_PROCESS_PLURAL+r"(?:\s+und\s+"+_PROCESS_PLURAL+r")?\s+"+_MATERIAL_NOUN+_OBJECT_END,sentence)
                or re.match(r"^"+named+r"\s+"+_PROCESS_SINGULAR+r"(?:\s+und\s+"+_PROCESS_SINGULAR+r")?\s+"+_MATERIAL_NOUN+_OBJECT_END,sentence)
                or re.match(r"^(?:hier\s+konnen\s+wir|wir\s+konnen)\s+in\s+"+_MATERIAL_NOUN+
                            r"(?:\s+und\s+"+_MATERIAL_NOUN+r")?\s+(?:jede\s+kontur\s+)?"+_PROCESS_PLURAL+r"\b",sentence)):
            roles.add("processor_service_provider")
        # Manufacturing the end product is different from providing steel
        # intended for its manufacture, or merely offering outsourced products.
        if (re.match(r"^wir\s+(?:produzieren|fertigen|bauen|entwickeln\s+und\s+fertigen)\s+(?:eigene\s+)?"+_MACHINE_NOUN+_OBJECT_END,sentence)
                or re.match(r"^"+named+r"\s+(?:produziert|fertigt|baut|entwickelt\s+und\s+fertigt)\s+(?:eigene\s+)?"+_MACHINE_NOUN+_OBJECT_END,sentence)
                or re.match(r"^(?:wir\s+sind|"+named+r"\s+ist)\s+(?:(?:ein|der)\s+)?hersteller\s+(?:von\s+)?"+_MACHINE_NOUN+_OBJECT_END,sentence)):
            roles.add("end_user")
    return roles


# Third-party quotations are not the operator's assertions. The shared
# editorial parser keeps DOM provenance but also accepts paragraphs inside
# blockquotes. Apply a DE-specific exclusion without changing other crawlers.
_QUOTE_TAGS = {"blockquote","q","cite"}
_QUOTE_CONTEXT = re.compile(
    r"testimonial|kundenstimm|kundenmeinung|kundenbewertung|rezension|erfahrungsbericht|"
    r"(?:^|[^a-z0-9])(?:quotes?|quotation|zitate?|reviews?|reviewbody|"
    r"customer[-_ ]?stor(?:y|ies)|customer[-_ ]?feedback|doc[-_ ]?pullquote|"
    r"doc[-_ ]?epigraph)(?:$|[^a-z0-9])",re.I)


def quoted_context(tag, attrs):
    if tag.lower() in _QUOTE_TAGS:
        return True
    context = " ".join((value or "") for key,value in attrs
                       if key.lower() in {"class","id","role","aria-label","itemprop",
                                          "itemtype","data-widget_type","data-component"})
    return bool(_QUOTE_CONTEXT.search(fold(context)))


class _DEOfficialContentEvidenceParser(_OfficialContentEvidenceParser):
    """Exclude quote subtrees and reject parent blocks that mix own/quoted text."""

    def handle_starttag(self, tag, attrs):
        if quoted_context(tag,attrs):
            # Inherited parser propagates hidden state to every descendant.
            # Discard captures spanning the quote; don't concatenate the
            # surrounding fragments into an invented first-person claim.
            for capture in self._captures:
                capture["interactive_child"] = True
            attrs = [*attrs,("hidden","")]
        super().handle_starttag(tag,attrs)


class _NoticeLines(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []
        self.parts = []
        self.lines = []
        self.title_parts = []
        self.title_count = 0
        self.title_active = False
        self.title_invalid = False

    def flush(self):
        value = " ".join(" ".join(self.parts).split())
        if value and len(value)<=400 and len(self.lines)<250:
            self.lines.append(value)
        self.parts = []

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        props = dict(attrs)
        # A document title in the real head is metadata, not visible
        # operator text. Never accept a title embedded in body/quotes.
        if tag=="title" and self.stack and self.stack[-1][0]=="head":
            self.title_count+=1
            self.title_active=True
        elif self.title_active:
            self.title_invalid=True
        parent_blocked = bool(self.stack and self.stack[-1][1])
        chrome = " ".join((props.get("class") or "",props.get("id") or ""))
        blocked = (parent_blocked or quoted_context(tag,attrs) or tag in _NOTICE_SKIP or bool(_NOTICE_CHROME.search(chrome))
                   or "hidden" in props or props.get("aria-hidden")=="true"
                   or bool(re.search(r"display\s*:\s*none\b",(props.get("style") or ""),re.I)))
        if tag in _NOTICE_BLOCKS or tag=="br" or (blocked and not parent_blocked):
            self.flush()
        if tag not in _NOTICE_VOID:
            self.stack.append((tag,blocked))

    def handle_startendtag(self,tag,attrs):
        self.handle_starttag(tag,attrs)
        if tag not in _NOTICE_VOID:
            self.handle_endtag(tag)

    def handle_endtag(self,tag):
        if tag in ("title","head"):
            self.title_active=False
        if tag in _NOTICE_BLOCKS:
            self.flush()
        for i in range(len(self.stack)-1,-1,-1):
            if self.stack[i][0]==tag:
                del self.stack[i:]
                break

    def handle_data(self,data):
        if self.title_active:
            if sum(map(len,self.title_parts))+len(data)<=300:
                self.title_parts.append(data)
            else:
                self.title_invalid=True
        if self.stack and not self.stack[-1][1] and sum(map(len,self.parts))<500:
            self.parts.append(data)

    def has_legal_title(self):
        if self.title_count!=1 or self.title_active or self.title_invalid:
            return False
        title=fold(" ".join("".join(self.title_parts).split()))
        # Match a complete title segment only (e.g. "Company | Impressum").
        # A sentence about legal notices is not an Impressum title.
        segments=re.split(r"\s*[|·]\s*|\s+[–—-]\s+",title)
        return bool(segments and (segments[0] in NOTICE_HEADINGS
                                   or segments[-1] in NOTICE_HEADINGS))


# Names outside the notice operator's address are never identity evidence.
# A vendor credit can itself contain a corporate legal suffix and address.
_NOTICE_VENDOR_HEADING = re.compile(
    r"^(?:web(?:site|design|entwicklung|agentur|hosting)|hosting|agentur|"
    r"design|realisierung|realisation|umsetzung|technische\s+(?:betreuung|umsetzung)|"
    r"konzeption|bildnachweis|fotografie|powered\s+by|dienstleister|"
    r"datenschutzbeauftragte[rn]?|externe[rn]?\s+datenschutz)\s*[:.]?$",re.I)
_NOTICE_ANY_ENTITY = re.compile(
    r"(?:\bgmbh\s*(?:&|und)\s*co[.]?\s*kg|\bgmbh|\bag|\bse|\bkg|\bohg|"
    r"\bug\s*\(haftungsbeschrankt\)|\be[.]?\s*k[.]?(?:fm[.]?|fr[.]?)?|"
    r"\bgbr|\be[.]?\s*g[.]?|\be[.]?\s*v[.]?|\bltd[.]?|\bsarl|\bs[.]?r[.]?l[.]?)$",re.I)
_NOTICE_OPERATOR_LABEL = re.compile(
    r"^(?:firma|anbieter|gesellschaft|unternehmen|betreiber|diensteanbieter)\s*:\s*",re.I)
_NOTICE_STREET = re.compile(
    r"^[a-z][a-z0-9 ./'-]{1,90}\s+\d{1,5}[a-z]?(?:\s*[-/]\s*\d{1,5}[a-z]?)?$",re.I)


NOTICE_HEADINGS = frozenset({"impressum","imprint","anbieterkennzeichnung"})


def notice_address_lines(lines):
    """Recover an explicitly delimited street + postal locality on one line.

    Keep original text unless ALL components match a complete address shape.
    A foreign-country suffix remains visible as a separate negative signal.
    Never split legal names, registry prose or arbitrary space-separated text.
    """
    result=[]
    for line in lines:
        parts=[x.strip() for x in re.split(r"\s*[,·;]\s*",line)]
        if (len(parts) in (2,3) and _NOTICE_STREET.fullmatch(fold(parts[0]))
                and not _NOTICE_NON_NAME.search(fold(parts[0]))
                and _NOTICE_POSTAL.fullmatch(fold(parts[1]))
                and (len(parts)==2 or _NOTICE_COUNTRY.fullmatch(fold(parts[2]))
                     or _NOTICE_FOREIGN.fullmatch(fold(parts[2])))):
            result.extend(parts)
        else:
            result.append(line)
    return result


def _notice_operator(lines):
    """Validate a complete operator block without discarding any entity."""
    lines=notice_address_lines(lines)
    normalized=[fold(x) for x in lines]
    if not any(_NOTICE_REGISTER.search(x) for x in normalized):
        return set()
    postal=next((i for i,x in enumerate(normalized) if _NOTICE_POSTAL.fullmatch(x)),None)
    if postal is None:
        return set()
    candidates={}
    for i,line in enumerate(lines):
        name=_NOTICE_OPERATOR_LABEL.sub("",line).strip()
        n=fold(name)
        # A vendor-looking word in a full legal name is NOT a heading.
        # Treat other explicit entities as ambiguity signals, even if they
        # cannot pass the positive legal-name contract.
        if (5<=len(name)<=120 and _NOTICE_ANY_ENTITY.search(n)
                and all(ch.isalnum() or ch in " .&'’()-," for ch in name)):
            candidates.setdefault(n,[]).append((i,name))
    if len(candidates)!=1:
        return set()
    for i,name in next(iter(candidates.values())):
        if (not LEGAL.search(fold(name)) or BAD_NAME.search(name)
                or _NOTICE_NON_NAME.search(fold(name)) or not 1<=postal-i<=4):
            continue
        # The alternative legal heading must directly introduce THIS operator,
        # not occur later in a disclaimer or third-party section.
        ddg_heading=bool(i>0 and _NOTICE_DDG_HEADING.fullmatch(normalized[i-1]))
        if not notice_country(normalized,postal=postal,ddg_operator_heading=ddg_heading):
            continue
        between=normalized[i+1:postal]
        if (between and _NOTICE_STREET.fullmatch(between[-1])
                and not _NOTICE_NON_NAME.search(between[-1])
                and not any(_NOTICE_VENDOR_HEADING.fullmatch(x) or _NOTICE_ANY_ENTITY.search(x) for x in between)):
            return {name}
    return set()


def inspect_notice(html):
    """Return (verified names, substantive notice present).

    Never allow a failed legal-name check or early vendor-looking prefix to
    erase negative evidence. Ignore a vendor section only after a complete
    prior operator block has passed every check. An uncertain layout is held.
    """
    parser = _NoticeLines()
    parser.feed(html)
    parser.flush()
    folded=[fold(x) for x in parser.lines]
    headings=[i for i,x in enumerate(folded)
              if x.rstrip(":. ").strip() in NOTICE_HEADINGS]
    start=headings[0]+1 if headings else 0
    lines=parser.lines[start:]
    normalized=folded[start:]
    generic=re.compile(r"(?:impressum|imprint|anbieterkennzeichnung|kontakt|kontaktinformationen|contact|contact information|anschrift|adresse|angaben)(?:\s*[:.]?)",re.I)
    substantive=any(not generic.fullmatch(x) for x in normalized)
    if not substantive or (not headings and not parser.has_legal_title()):
        return set(),substantive
    # A full heading before a verified operator is not a trusted boundary:
    # do not accidentally select a later vendor as the operator.
    boundary=next((i for i,x in enumerate(normalized)
                   if _NOTICE_VENDOR_HEADING.fullmatch(x)),len(normalized))
    return _notice_operator(lines[:boundary]),True


def notice_names(html):
    """Verified German operator names, kept for existing callers."""
    return inspect_notice(html)[0]

def analyze(pages,domain,terms_urls,*,diagnostics=None):
    structured = analyze_structured(pages,domain,terms_urls)
    if structured["outcome"]=="supported":
        # A visible conflicting corporate identity must never be overridden.
        for url,html in pages:
            if _official_url(url,domain) and IMPRESSUM.search(urlsplit(url).path):
                names,substantive=inspect_notice(html)
                if substantive and {fold(n) for n in names}!={fold(structured["legal_name"])}:
                    return diagnostic_result(diagnostics,"notice_unverified_or_conflicting",
                                             {"outcome":"insufficient_evidence"})
        return diagnostic_result(diagnostics,"supported_structured",structured)
    identities = {}
    notice_url = None
    facts = {}
    activity_blocks = []
    restricted = False
    terms_source = None
    structured_names = set()
    structured_roles = set()
    for url,html in pages:
        if not _official_url(url,domain) or urlsplit(url).query:
            continue
        for name,role,conflict in official_organization(html,domain):
            if conflict:
                return diagnostic_result(diagnostics,"structured_identity_or_activity_conflict",
                                         {"outcome":"insufficient_evidence"})
            structured_names.add(fold(name))
            if role:
                structured_roles.add(role)
        full = _PublicHTMLParser()
        full.feed(html)
        body=fold(" ".join(full._text))
        restricted = restricted or bool(RESTRICT.search(body))
        if url in terms_urls and len(body.strip())>=100 and TERMS_CONTENT.search(body):
            terms_source=url
        path=urlsplit(url).path
        if IMPRESSUM.search(path):
            names,substantive=inspect_notice(html)
            if substantive and not names:
                return diagnostic_result(diagnostics,"notice_unverified",
                                         {"outcome":"insufficient_evidence"})
            for name in names:
                identities.setdefault(fold(name),name)
                notice_url=url
        elif not TERMS.search(path):
            editorial=_DEOfficialContentEvidenceParser()
            editorial.feed(html)
            editorial.close()
            activity_blocks.extend((url,paragraph) for paragraph in editorial.blocks)
    if len(identities)==1:
        name=next(iter(identities.values()))
        for url,paragraph in activity_blocks:
            for role in editorial_roles(paragraph,name):
                facts.setdefault(role,url)
    reason=None
    if not identities or not notice_url:
        reason="missing_verified_notice"
    elif len(identities)!=1:
        reason="multiple_notice_identities"
    elif not facts:
        reason="no_industrial_role"
    elif len(facts)!=1:
        reason="multiple_industrial_roles"
    elif structured_names and structured_names!=set(identities):
        reason="structured_identity_mismatch"
    elif structured_roles and structured_roles!=set(facts):
        reason="structured_role_mismatch"
    if reason:
        return diagnostic_result(diagnostics,reason,{"outcome":"insufficient_evidence"})
    name=next(iter(identities.values()))
    role,source=next(iter(facts.items()))
    result=canonical_evidence(
        {"outcome":"supported","legal_name":name,"role":role,"country_code":"DE",
         "source_url":source,"impressum_source_url":notice_url,
         "terms_checked":terms_source is not None,"terms_source_url":terms_source,
         "restriction_detected":restricted,"rights_attested":False,"publication_eligible":False},domain)
    return diagnostic_result(diagnostics,
                             "supported_editorial" if result["outcome"]=="supported" else "invalid_evidence_url",
                             result)


def prioritized_links(candidates):
    """Preserve room for one legal notice, terms page and activity page."""
    def rank(url):
        path=navigation_path(url)
        if ACTIVITY_PATH.search(path):
            priority=0
        elif re.search(r"(?:unternehmen|uber-uns|ueber-uns|about|(?:^|/)(?:uber|ueber)(?:/|[.]html?$|$))",path):
            priority=1
        else:
            priority=2
        return priority,len(path),url
    unique=sorted({u for u in candidates
                   if not re.search(r"(?:karriere|jobs?|stellenangebote|downloads?|[.]pdf$|datenschutz|privacy)",navigation_path(u),re.I)},
                  key=rank)
    groups=[
        [u for u in unique if IMPRESSUM.search(urlsplit(u).path)],
        [u for u in unique if TERMS.search(urlsplit(u).path) and not IMPRESSUM.search(urlsplit(u).path)],
        [u for u in unique if not IMPRESSUM.search(urlsplit(u).path) and not TERMS.search(urlsplit(u).path)],
    ]
    chosen=[group[0] for group in groups if group]
    chosen.extend(u for u in unique if u not in chosen)
    return chosen[:MAX_PAGES-1]


def read_allowed_page(url: str, domain: str, robots: dict) -> tuple[bytes, str]:
    """Check robots for each redirect target; respect delay or skip the site."""
    seen = set()
    for _ in range(4):
        if url in seen or not _official_url(url, domain) or not _robots_allows(url, domain, robots):
            raise DiscoveryProblem("blocked_or_redirect")
        seen.add(url)
        rules = robots.get(urlsplit(url).hostname)
        delay = 0.5
        if rules not in (True, False, None):
            rate = rules.request_rate(USER_AGENT)
            delay = max(delay, rules.crawl_delay(USER_AGENT) or 0,
                        rate.seconds / rate.requests if rate and rate.requests else 0)
        if delay > MAX_DELAY:
            raise DiscoveryProblem("crawl_delay_exceeds_budget")
        time.sleep(delay)
        status, body, location = _read_firstparty_bytes(url, domain)
        if status in (301, 302, 307, 308):
            url = urljoin(url, location)
            continue
        if status != 200:
            raise DiscoveryProblem("http_unavailable")
        return body, url
    raise DiscoveryProblem("redirect_chain")


def inspect(item: dict, *, diagnostics=None) -> dict:
    domain = item["domain"]
    root = "https://" + domain + "/"
    robots = {}
    pages: list[tuple[str, str]] = []
    terms_urls: set[str] = set()
    queue = [root]
    seen = set()
    blocked = False
    fetch_errors = Counter()
    while queue and len(seen) < MAX_PAGES:
        url = queue.pop(0)
        if url in seen or not _official_url(url, domain):
            continue
        seen.add(url)
        try:
            raw, final = read_allowed_page(url, domain, robots)
            html = raw.decode("utf-8", "replace")
            pages.append((final, html))
            if TERMS.search(urlsplit(url).path) and TERMS.search(urlsplit(final).path):
                terms_urls.add(final)
            if len(pages) == 1:
                parser = _PublicHTMLParser()
                parser.feed(html)
                links = parser.result(final).links
                links = [urljoin(final, href) for href in links[:1000]]
                candidates = [u for u in links if _official_url(u, domain)
                              and not urlsplit(u).query
                              and (TERMS.search(urlsplit(u).path) or priority_link(u))]
                queue.extend(prioritized_links(candidates))
        except (DiscoveryProblem, ValueError, OSError) as exc:
            blocked = True
            reason=str(exc) if isinstance(exc,DiscoveryProblem) else "transport_or_parse"
            fetch_errors[reason if reason in FETCH_REASONS else "transport_or_parse"]+=1
    if diagnostics is not None:
        diagnostics.update(pages_attempted=len(seen),pages_reached=len(pages),
                           notice_reached=any(IMPRESSUM.search(urlsplit(u).path) for u,_ in pages),
                           fetch_errors=dict(fetch_errors))
    if not pages:
        return diagnostic_result(diagnostics,"no_reachable_page",{"outcome": "source_unreachable"})
    result = analyze(pages, domain, terms_urls,diagnostics=diagnostics)
    if blocked and result["outcome"] == "supported":
        # A missing/restricted requested page cannot establish a rights check.
        result["terms_checked"] = False
        result["terms_source_url"] = None
    return result



def run(domains: list[str], *, fetch: bool = False) -> dict:
    """Explicit network mode; no database, raw HTML, personal data or publication."""
    if not 1 <= len(domains) <= MAX_BATCH or len(set(domains)) != len(domains):
        raise ValueError("Invalid batch size or duplicates")
    if any(not valid_domain(d) for d in domains):
        raise ValueError("Invalid domain in batch")
    report = {"contract": "net-de-auto1-evidence-v1", "mode": "live" if fetch else "dry_run",
              "requested": len(domains), "attempted": 0, "published": 0, "staged": 0,
              "outcomes": {}, "findings": []}
    if not fetch:
        return report
    with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_CONCURRENCY) as executor:
        futures = {executor.submit(inspect, {"domain": d}): d for d in domains}
        for future in concurrent.futures.as_completed(futures):
            try:
                result = future.result()
            except Exception:
                result = {"outcome": "source_unreachable"}
            report["findings"].append({"domain": futures[future], **result})
    report["findings"].sort(key=lambda row: row["domain"])
    report["attempted"] = len(report["findings"])
    report["outcomes"] = dict(Counter(row["outcome"] for row in report["findings"]))
    return report


def cli() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--domains", type=Path, required=True, help="Preflight-approved JSON domain array")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--fetch", action="store_true", help="Explicit evidence-only network run")
    args = parser.parse_args()
    domains = json.loads(args.domains.read_text(encoding="utf-8"))
    if not isinstance(domains, list) or not all(isinstance(d, str) for d in domains):
        raise ValueError("Expected domain array")
    report = run(domains, fetch=args.fetch)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "findings"}, sort_keys=True))


if __name__ == "__main__":
    cli()
