import type { BuyerDistintaDraftLine } from "./buyer-distinta";
import { parseIndustrialTubeRequest } from "./super-ai1-industrial-evidence";
import { parseReasoningRequest, type ReasoningRequest } from "./super-ai1-industrial-reasoning";
import { EUROPE_NETWORK_COUNTRIES } from "./network-eu-countries";
import { MAX_REASONING_ITEMS } from "./super-ai1-multi-item-reasoning";

const COUNTRIES = new Set(EUROPE_NETWORK_COUNTRIES.map(c => c.code));
export type CoverageLocale = "it" | "en";
export type CoverageDraftRow = Pick<BuyerDistintaDraftLine, "id" | "description" | "standard" | "grade" | "quantityMode" | "quantity" | "barLengthM">;
export type CoverageDraftInput = { country: string; locale: CoverageLocale; rows: CoverageDraftRow[] };
export type CoverageBatch = { country: string; locale: "it-IT" | "en-GB"; purpose: "buyer_request"; items: Array<{id: string; spec: ReasoningRequest["spec"]; quantity: ReasoningRequest["quantity"]; barLengthM: number | null}> };
export type CoverageInputResult = {ok: true; batch: CoverageBatch} | {ok: false; reason: "invalid_input" | "line_limit" | "review_lines"; rows: number[]};

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const keys = (v: Record<string, unknown>, fields: readonly string[]) => Object.keys(v).every(k => fields.includes(k)) && Object.keys(v).length === fields.length;
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const rowKeys = ["id","description","standard","grade","quantityMode","quantity","barLengthM"] as const;
// Canonical builder labels use decimal commas or points. Refuse grouping and
// ambiguous thousand notation rather than silently normalize free text.
function decimal(v: unknown): number | null {
  if (typeof v !== "string" || v.length > 32) return null;
  const s = v.trim();
  if (!/^[0-9]+(?:[.,][0-9]{1,3})?$/.test(s) || /^[1-9]\d{0,2}[.,]\d{3}$/.test(s)) return null;
  const n = Number(s.replace(",","."));
  return Number.isFinite(n) && n > 0 ? n : null;
}
// Accept only complete single-section descriptions already used by the
// canonical Distinta editor. Do not select one size from prose, alternatives,
// tolerances, lengths, inch units or an arbitrary free-form product.
function parseDescription(description: string, standard: string, grade: string) {
  const d = description.trim();
  const match = /^(?:(tubo\s+(?:tondo|quadro|rettangolare)|round\s+tube|square\s+tube|rectangular\s+tube|CHS|SHS|RHS)\s+)?([Ø⌀]\s*)?([0-9]+(?:[.,][0-9]+)?)(?:\s*[x×]\s*)([0-9]+(?:[.,][0-9]+)?)(?:\s*[x×]\s*([0-9]+(?:[.,][0-9]+)?))?\s*(?:mm)?$/iu.exec(d);
  if (!match) return null;
  const values = [match[3], match[4], ...(match[5] ? [match[5]] : [])].map(decimal);
  if (values.some(n => n === null)) return null;
  const name = (match[1] ?? "").toLowerCase();
  const named = /tondo|round|chs/.test(name) ? "CHS" : /quadro|square|shs/.test(name) ? "SHS" : /rettangolare|rectangular|rhs/.test(name) ? "RHS" : null;
  // A two-axis number pair is only a round tube with explicit diameter/shape.
  if (values.length === 2 && !match[2] && named !== "CHS") return null;
  if (match[2] && (values.length !== 2 || (named !== null && named !== "CHS"))) return null;
  const q = parseIndustrialTubeRequest((values.length === 2 ? "Ø" : "") + values.join("x") + " " + grade + " " + standard);
  return q && (!named || q.shape === named) ? q : null;
}

export function projectCoverageDraft(lines: readonly BuyerDistintaDraftLine[], country: string, locale: CoverageLocale): CoverageDraftInput {
  // Do not send notes, finish, attachments, buyer target or entered kg/m.
  return {country, locale, rows: lines.map(l => ({ id:l.id, description:l.description, standard:l.standard, grade:l.grade,
    quantityMode:l.quantityMode, quantity:l.quantity, barLengthM:l.barLengthM }))};
}
export function normalizeCoverageDraft(input: unknown): CoverageInputResult {
  const fail = (reason: Exclude<CoverageInputResult,{ok:true}>["reason"], rows: number[] = []): CoverageInputResult => ({ok:false,reason,rows});
  if (!record(input) || !keys(input,["country","locale","rows"]) || typeof input.country !== "string" ||
      !COUNTRIES.has(input.country) || (input.locale !== "it" && input.locale !== "en") || !Array.isArray(input.rows)) return fail("invalid_input");
  if (input.rows.length < 1 || input.rows.length > MAX_REASONING_ITEMS) return fail("line_limit");
  const items: CoverageBatch["items"] = [], bad: number[] = [], seen = new Set<string>();
  for (const [i,row] of input.rows.entries()) {
    if (!record(row) || !keys(row,rowKeys) || typeof row.id !== "string" || !ID.test(row.id) || seen.has(row.id)) {bad.push(i+1);continue;}
    seen.add(row.id);
    if (typeof row.description !== "string" || row.description.length > 160 || /[\r\n\x00]/.test(row.description) ||
        typeof row.standard !== "string" || row.standard.length > 20 || !/^EN\s*102(?:10|19)(?:-[12])?$/i.test(row.standard.trim()) ||
        typeof row.grade !== "string" || row.grade.length > 20 || !/^S(?:235|275|355|420|460)(?:JRH|J0H|J2H|K2H|NH|NLH|MH|MLH)$/i.test(row.grade.trim()) ||
        typeof row.barLengthM !== "string" || row.barLengthM.length > 32) {bad.push(i+1);continue;}
    const spec = parseDescription(row.description,row.standard.trim(),row.grade.trim());
    const amount = decimal(row.quantity);
    const length = row.quantityMode === "bars" ? decimal(row.barLengthM) : null;
    const parsed = parseReasoningRequest({country:input.country,spec,quantity:{unit:row.quantityMode,value:amount},barLengthM:length,targetEurT:null});
    if (!parsed.ok) {bad.push(i+1);continue;}
    items.push({id:row.id,spec:parsed.request.spec,quantity:parsed.request.quantity,barLengthM:parsed.request.barLengthM});
  }
  if (bad.length) return fail("review_lines",bad);
  return {ok:true,batch:{country:input.country,locale:input.locale === "it" ? "it-IT" : "en-GB",purpose:"buyer_request",items}};
}


/** Exploratory producer discovery is separate from exact procurement reasoning.
 * Known norm, explicit geometry and a strength class are sufficient here.
 * No assumed subgrade, quantity conversion, row omission or exact assertion.
 * Four rows maximum (one bounded directory page per distinct tuple). */
export type ExploratoryCoverageBatch = {country:string;locale:CoverageLocale;items:Array<{id:string;spec:ReasoningRequest["spec"];genericGrade:boolean}>};
export type ExploratoryCoverageInputResult = {ok:true;batch:ExploratoryCoverageBatch}|{ok:false;reason:"invalid_input"|"line_limit"|"review_lines";rows:number[]};
export function normalizeExploratoryCoverageDraft(input:unknown,allowCompleteGrades=false):ExploratoryCoverageInputResult{
  const fail=(reason:Exclude<ExploratoryCoverageInputResult,{ok:true}>["reason"],rows:number[]=[]):ExploratoryCoverageInputResult=>({ok:false,reason,rows});
  if(!record(input)||!keys(input,["country","locale","rows"])||typeof input.country!=="string"||
    !COUNTRIES.has(input.country)||(input.locale!=="it"&&input.locale!=="en")||!Array.isArray(input.rows))return fail("invalid_input");
  if(input.rows.length<1||input.rows.length>4)return fail("line_limit");
  const items:ExploratoryCoverageBatch["items"]=[],bad:number[]=[],seen=new Set<string>();
  for(const [i,row] of input.rows.entries()){
    if(!record(row)||!keys(row,rowKeys)||typeof row.id!=="string"||!ID.test(row.id)||seen.has(row.id)){bad.push(i+1);continue;}
    seen.add(row.id);
    if(typeof row.description!=="string"||row.description.length>160||/[\r\n\x00]/.test(row.description)||
      typeof row.standard!=="string"||row.standard.length>20||!/^EN\s*102(?:10|19)(?:-[12])?$/i.test(row.standard.trim())||
      typeof row.grade!=="string"||row.grade.length>20||!/^S(?:235|275|355|420|460)(?:JRH|J0H|J2H|K2H|NH|NLH|MH|MLH)?$/i.test(row.grade.trim())||
      typeof row.quantityMode!=="string"||!["bars","meters","tonnes"].includes(row.quantityMode)||
      typeof row.quantity!=="string"||row.quantity.length>32||typeof row.barLengthM!=="string"||row.barLengthM.length>32){bad.push(i+1);continue;}
    const spec=parseDescription(row.description,row.standard.trim(),row.grade.trim());
    if(!spec){bad.push(i+1);continue;}
    items.push({id:row.id,spec,genericGrade:/^S(?:235|275|355|420|460)$/.test(spec.grade)});
  }
  if(bad.length)return fail("review_lines",bad);
  if(!allowCompleteGrades&&!items.some(row=>row.genericGrade))return fail("invalid_input");
  return {ok:true,batch:{country:input.country,locale:input.locale,items}};
}
