import { randomUUID } from "node:crypto";
import { requirePlatformSuperadmin } from "@/lib/platform-admin";
import { createClient } from "@/lib/supabase/server";
import { parseEuMonitor, type EuMonitor } from "@/lib/net-eu-engine1-monitor";
import { parseOperationsState,parseReviewQuery,type OperationsState } from "@/lib/net-eu-engine1-operations";
import { EuropeanDiscoveryControlCenterView } from "@/components/eu-discovery-control-center";
import { EuropeanDiscoveryOperationsView } from "@/components/eu-discovery-operations";
import { applyEuropeanDiscoveryOperation } from "./actions";
import { parseOperationalIntelligence,type OperationalIntelligence } from "@/lib/net-eu-engine1-intelligence";
import { EuropeanOperationalIntelligenceView } from "@/components/eu-operational-intelligence";
import { evaluateSpecialists } from "@/lib/net-eu-engine1-specialists";
import { EuropeanSpecialistsView } from "@/components/eu-specialists";
import { prepareReasoning,buildAgenda } from "@/lib/net-eu-engine1-reasoning";
import { EuropeanStrategicAgendaView } from "@/components/eu-strategic-agenda";
import { parseAiBudget,type AiBudget } from "@/lib/net-eu-engine1-ai-budget";
import { EuropeanAiBudgetView } from "@/components/eu-ai-budget";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export default async function EuropeanDiscoveryControlCenter({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  await requirePlatformSuperadmin();
  const query=await searchParams;
  let snapshot:EuMonitor|null=null;
  let operations:OperationsState|null=null;
  let intelligence:OperationalIntelligence|null=null;
  let budget:AiBudget|null=null;
  // F1 telemetry can be unavailable while a safety pause is still possible.
  // Read only the fixed owner RPCs independently; never synthesize policy values.
  try{
    const client=await createClient();
    const [monitor,ops,intel,budgetRead]=await Promise.allSettled([
      client.rpc("net_eu_engine1_owner_monitor"),client.rpc("net_eu_engine1_owner_operations"),client.rpc("net_eu_engine1_owner_intelligence"),client.rpc("net_eu_engine1_owner_ai_budget")
    ]);
    if(monitor.status==="fulfilled"&&!monitor.value.error)snapshot=parseEuMonitor(monitor.value.data);
    if(ops.status==="fulfilled"&&!ops.value.error)operations=parseOperationsState(ops.value.data);
    if(intel.status==="fulfilled"&&!intel.value.error)intelligence=parseOperationalIntelligence(intel.value.data);
    if(budgetRead.status==="fulfilled"&&!budgetRead.value.error)budget=parseAiBudget(budgetRead.value.data);
  }catch{snapshot=null;operations=null;intelligence=null;budget=null;}
  const receipt=typeof query.receipt==="string"&&/^\d{1,15}$/.test(query.receipt)?Number(query.receipt):undefined;
  const evaluatedAt=new Date();
  const advisory=evaluateSpecialists({monitor:snapshot,operations,intelligence},evaluatedAt);
  // G2.A stays local. No gateway import, credentials or automatic paid request.
  const agenda=buildAgenda(prepareReasoning(advisory,evaluatedAt),evaluatedAt);
  return <EuropeanDiscoveryControlCenterView snapshot={snapshot} reasoning={<><EuropeanStrategicAgendaView agenda={agenda}/><EuropeanAiBudgetView state={budget}/></>} specialists={<EuropeanSpecialistsView report={advisory}/>} intelligence={<EuropeanOperationalIntelligenceView data={intelligence}/>} operations={
    <EuropeanDiscoveryOperationsView state={operations} proposal={parseReviewQuery(query)} requested={query.op!==undefined}
      requestId={randomUUID()} result={typeof query.result==="string"?query.result:undefined}
      receiptRevision={receipt} submit={applyEuropeanDiscoveryOperation}/>
  }/>;
}
