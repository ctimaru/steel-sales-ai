import { requirePlatformSuperadmin } from "@/lib/platform-admin";
import { createClient } from "@/lib/supabase/server";
import { parseEuMonitor, type EuMonitor } from "@/lib/net-eu-engine1-monitor";
import { EuropeanDiscoveryControlCenterView } from "@/components/eu-discovery-control-center";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export default async function EuropeanDiscoveryControlCenter(){
  await requirePlatformSuperadmin();
  let snapshot:EuMonitor|null=null;
  try{
    const client=await createClient();
    const {data,error}=await client.rpc("net_eu_engine1_owner_monitor");
    if(!error)snapshot=parseEuMonitor(data);
  }catch{snapshot=null;}
  return <EuropeanDiscoveryControlCenterView snapshot={snapshot}/>;
}
