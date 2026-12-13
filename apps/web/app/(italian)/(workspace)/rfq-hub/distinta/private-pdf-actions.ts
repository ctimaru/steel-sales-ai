"use server";

import { createHash, randomUUID } from "node:crypto";
import { requireWorkspaceWriteRole } from "@/lib/workspace-context";
import { privatePdfPilotAllowed } from "@/lib/super-ai1-private-pdf-pilot";
import { preparePrivateDocumentIntake } from "@/lib/super-ai1-private-document";
import { mapParserV4Observation, type ParserV4Observation } from "@/lib/rfq-ai-parser-v4-adapter";
import type { RfqAiLocator } from "@/lib/rfq-ai-intake-contract";
import type { RfqAiTextDraftResult } from "@/lib/rfq-ai-free-text";

const MAX_BYTES = 512 * 1024;
type Result = {ok:true;result:RfqAiTextDraftResult}|{ok:false;error:string};
const fail=(error:string):Result=>({ok:false,error});
const safeRecord=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const recent=new Map<string,number>();
function acquire(key:string, now:number) {
  if(recent.size>2000) for(const [k,v] of recent) if(v<=now) recent.delete(k);
  if(recent.size>=4000||(recent.get(key)??0)>now) return false;
  recent.set(key,now+15000);return true;
}

/** Explicit upload only, viewer-authenticated, no database or LLM calls.
 * Worker address/token are deployment secrets, never browser inputs.
 */
export async function analyzePrivatePdf(form:FormData):Promise<Result> {
  const scope=await requireWorkspaceWriteRole("/rfq-hub");
  if(!privatePdfPilotAllowed(scope)) return fail("Lettura PDF non disponibile per questo profilo pilota.");
  const token=process.env.SUPER_AI1_PRIVATE_PDF_TOKEN;
  const endpoint=process.env.SUPER_AI1_PRIVATE_PDF_WORKER_URL;
  let url:URL;
  try {
    url=new URL(endpoint??"");
    if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||url.pathname!=="/"||!token||token.length<32) throw Error();
  } catch {return fail("Lettura PDF non configurata.");}
  if(!(form instanceof FormData)||form.getAll("file").length!==1||form.get("buyerRequest")!=="yes")return fail("Conferma che il documento contiene una richiesta di acquisto.");
  const file=form.get("file");
  if(!(file instanceof File)||!file.name.toLowerCase().endsWith(".pdf")||file.size<1||file.size>MAX_BYTES)return fail("Seleziona un PDF testuale di massimo 512 KB.");
  if(!acquire(scope.organizationId+":"+scope.userId,Date.now()))return fail("Riprova tra qualche secondo.");
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),25000);
  try {
    const bytes=await file.arrayBuffer();
    if(bytes.byteLength!==file.size||new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-")return fail("Il file non è un PDF valido.");
    const sha=createHash("sha256").update(new Uint8Array(bytes)).digest("hex");
    const response=await fetch(new URL("/v1/super-ai1/private-pdf/preview",url),{
      method:"POST",headers:{"content-type":"application/pdf","x-private-pdf-token":token!},
      body:bytes,cache:"no-store",redirect:"error",signal:controller.signal,
    });
    if(!response.ok)return fail("Non sono riuscito a leggere il PDF. Nessuna riga importata.");
    // The sealed worker returns at most 80 rows; bound the streamed response.
    if(!response.body)return fail("Risposta PDF non valida.");
    const reader=response.body.getReader();
    const chunks:Uint8Array[]=[];let total=0;
    while(true){
      const {done,value}=await reader.read();if(done)break;
      total+=value.byteLength;
      if(total>256*1024){await reader.cancel();return fail("Risposta PDF troppo grande.");}
      chunks.push(value);
    }
    const result:unknown=JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if(!safeRecord(result)||result.contract!=="super-ai1-private-pdf-worker-v1"||result.documentSha256!==sha||!Array.isArray(result.rows)||result.rows.length>80)return fail("Risposta PDF non verificabile.");
    if(result.status==="manual_review")return fail("Il PDF contiene righe ambigue o non è una richiesta di acquisto esplicita. Usa il testo o la distinta manuale.");
    if(result.status==="no_rows")return fail("Non ho trovato righe leggibili. Le scansioni e le tabelle non esplicite non sono supportate.");
    if(result.status!=="ready"||!result.rows.length)return fail("Risposta PDF non valida.");
    const observations:ParserV4Observation[]=[];
    const locators:RfqAiLocator[]=[];
    for(const entry of result.rows){
      if(!safeRecord(entry)||!safeRecord(entry.observation)||!safeRecord(entry.locator)||entry.locator.kind!=="pdf_page"||typeof entry.locator.page!=="number"||!Number.isInteger(entry.locator.page)||entry.locator.page<1||entry.locator.page>15)return fail("Provenienza PDF non valida.");
      const row=entry.observation;
      if(row.item_role!=="requested"||typeof row.source_text!=="string"||row.source_text.length>800||row.price_value!=null)return fail("Riga PDF non verificabile.");
      observations.push(row);locators.push({kind:"pdf_page",page:entry.locator.page});
    }
    const sourceId=randomUUID(), now=Date.now();
    const prepared=preparePrivateDocumentIntake(scope,sourceId,{
      organizationId:scope.organizationId,userId:scope.userId,contract:"super-ai1-private-document-v1",
      sourceId,documentSha256:sha,parserSha256:result.documentSha256,state:"ready",
      purpose:"distinta",intent:"buyer_request",observedAt:new Date(now).toISOString(),
      expiresAt:new Date(now+5*60*1000).toISOString(),observations,locators,
    },now);
    if(prepared.status!=="ready_for_review"||!prepared.batch||!prepared.batch.candidates.length)return fail("Il documento richiede una verifica manuale.");
    return {ok:true,result:{
      candidates:prepared.batch.candidates,
      rawById:Object.fromEntries(prepared.batch.candidates.map((c,i)=>[c.candidateId,mapParserV4Observation(observations[i])])),
      warnings:["Controlla ogni riga e la pagina originale: nessun dato è stato salvato o inviato."],
    }};
  } catch {return fail("Lettura PDF non riuscita. Nessuna riga è stata importata.");}
  finally{clearTimeout(timeout);}
}
