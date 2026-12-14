import "server-only";
import { createWorkspaceKnowledgeReaders } from "./super-ai1-knowledge-server";
import { integrateSupplierCoverage, type IntegratedCoverageResult } from "./super-ai1-integrated-coverage";
import type { ReasoningAuthority } from "./super-ai1-industrial-reasoning";

/** Trusted server composition only. D.4 must supply the actual authorized
 * buyer mandate; never expose a caller-controlled authority or grant.
 * No action/route, persistence, RFQ sending or paid inference. */
export async function readSupplierCoverageForWorkspace(input: unknown, readAuthority: () => ReasoningAuthority): Promise<IntegratedCoverageResult> {
  return integrateSupplierCoverage(input, readAuthority, createWorkspaceKnowledgeReaders());
}
