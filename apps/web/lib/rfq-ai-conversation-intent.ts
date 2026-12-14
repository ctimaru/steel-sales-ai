import {extractV1RfqText} from "@/lib/rfq-ai-v1-text";
import type {RfqAiTextDraftResult} from "@/lib/rfq-ai-free-text";

/** Recognition only: the authorised server action still performs extraction.
 * Complete material phrases are new requests, not implicit row edits.
 * Unsupported or partially matched prose never reaches this append path. */
export function isNewRfqMaterialRequest(message:string):boolean{
  try{return extractV1RfqText(message).rows.length>0;}catch{return false;}
}

/** Merge private unapproved proposals without replacing previous evidence or
 * human corrections. Parser IDs are batch-local; rekey every appended row.
 * This is not a Distinta insertion, save, or RFQ action. */
export function appendRfqTextProposals(previous:RfqAiTextDraftResult,incoming:RfqAiTextDraftResult,serial:number):RfqAiTextDraftResult|null{
  if(!Number.isSafeInteger(serial)||serial<1||!incoming.candidates.length||
    previous.candidates.length+incoming.candidates.length>30)return null;
  const ids=new Set(previous.candidates.map(c=>c.candidateId));
  if(ids.size!==previous.candidates.length)return null;
  const incomingIds=new Set<string>();
  const rawById={...previous.rawById};
  const additions=[];
  for(const [index,row] of incoming.candidates.entries()){
    if(row.source.channel!=="free_text"||row.sourceIntent!=="buyer_request"||!row.sourceExcerpt||
      incomingIds.has(row.candidateId)||!Object.prototype.hasOwnProperty.call(incoming.rawById,row.candidateId))return null;
    incomingIds.add(row.candidateId);
    const id="chat-"+serial+"-"+(index+1);
    if(ids.has(id)||Object.prototype.hasOwnProperty.call(rawById,id))return null;
    ids.add(id);
    additions.push({...row,candidateId:id,proposedLine:{...row.proposedLine,id}});
    rawById[id]=incoming.rawById[row.candidateId];
  }
  return {candidates:[...previous.candidates,...additions],rawById,warnings:[...previous.warnings,...incoming.warnings].slice(0,60)};
}
