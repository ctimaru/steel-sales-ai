/** Read-only commercial scope indicator; NEVER an authorization decision.
 * The current canonical picker owns the actual read/write boundary.
 */
import { NETWORK_PRO_MODULES, type NetworkProModuleKey, type NetworkProTerritory } from "./network-pro-catalog";
import type { NetworkProAccess } from "./network-pro-coverage";

export type RfqNetworkScope = {
  status: "full" | "scoped" | "none" | "unavailable";
  modules: {module: NetworkProModuleKey; territory: NetworkProTerritory}[];
};

export function rfqNetworkScope(networkEnabled: boolean, access: NetworkProAccess | null): RfqNetworkScope {
  if (networkEnabled === true) return {status:"full",modules:[]};
  // A contradictory snapshot may be caused by a grant/revocation between
  // requests. Do not infer the effective commercial permission from it.
  if (!access || access.legacyFullNetwork !== false) return {status:"unavailable",modules:[]};
  const modules: RfqNetworkScope["modules"]=[];
  for(const {key:module} of NETWORK_PRO_MODULES){
    const row=access.modules[module];
    if(!row || typeof row.italy!=="boolean" || typeof row.europe!=="boolean" || (row.europe&&!row.italy))
      return {status:"unavailable",modules:[]};
    if(row.italy)modules.push({module,territory:row.europe?"EU":"IT"});
  }
  return {status:modules.length?"scoped":"none",modules};
}
