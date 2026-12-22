"use server";
import { executeIndustrialChatCoverage, executeIndustrialCandidateSearch, type ChatCoverageReply, type ExploratoryChatReply } from "@/lib/super-ai1-chat-coverage-server";

/** Only a read-only analysis of a user-reviewed local Distinta. No saving,
 * supplier selection, external sending or AI inference from this action. */
export async function analyzeIndustrialDistinta(input: unknown): Promise<ChatCoverageReply> {
  return executeIndustrialChatCoverage(input);
}

/** Explicit read-only exploratory discovery, separate from exact analysis. */
export async function analyzeIndustrialCandidates(input:unknown,mode:unknown="standard"):Promise<ExploratoryChatReply>{
  return executeIndustrialCandidateSearch(input,mode);
}
