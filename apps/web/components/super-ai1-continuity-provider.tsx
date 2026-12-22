"use client";

import {createContext,useContext,useState,type ReactNode} from "react";
import type {CommercialRfqTurn} from "./rfq-ai-intake-ux";
import {sameScope,attachContinuity,appendContinuity,type ContinuityScope,type ContinuityBinding,type ContinuityRecord,type ContinuityLocale} from "@/lib/super-ai1-commercial-continuity";

type ContinuityContext = {
  scope:ContinuityScope;
  record:ContinuityRecord|null;
  attach:(binding:ContinuityBinding,turns:readonly CommercialRfqTurn[],locale:ContinuityLocale)=>boolean;
  append:(binding:ContinuityBinding,locale:ContinuityLocale,message:string,answer:string)=>void;
};
const Context=createContext<ContinuityContext|null>(null);

/** Same mounted private RFQ Hub layout. One active journey, bounded history,
 * no persistence, browser storage, URL payload, provider request or server write. */
export function SuperAi1ContinuityProvider({scope,children}:{scope:ContinuityScope;children:ReactNode}){
  const [record,setRecord]=useState<ContinuityRecord|null>(null);
  const value:ContinuityContext={
    scope,
    record,
    attach:(binding,turns,locale)=>{
      const next=attachContinuity(scope,binding,turns,locale);
      if(!next)return false;
      setRecord(next);
      return true;
    },
    append:(binding,locale,message,answer)=>{
      if(!sameScope(scope,binding))return;
      setRecord(current=>appendContinuity(scope,current,binding,locale,message,answer)??current);
    }
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useSuperAi1Continuity(){return useContext(Context);}
