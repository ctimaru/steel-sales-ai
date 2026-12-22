"use client";

import {createContext,useContext} from "react";
import type {CampaignCommandHandler,DispatchDocumentState,SupplierDocumentState} from "@/lib/super-ai1-campaign-document";

/** A scoped presentation bridge. It does not expose any server action.
 * The existing picker/dispatch panel owns search and draft fields. */
export type CampaignUiBridge={
  rfqId:string;
  publishSuppliers:(value:SupplierDocumentState)=>void;
  publishDispatch:(value:DispatchDocumentState)=>void;
  register:(handler:CampaignCommandHandler)=>()=>void;
};
export const CampaignUiContext=createContext<CampaignUiBridge|null>(null);
export function useCampaignUiBridge(){return useContext(CampaignUiContext);}
