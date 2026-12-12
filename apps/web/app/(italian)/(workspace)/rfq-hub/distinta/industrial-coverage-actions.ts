"use server";
import { executeIndustrialChatCoverage, type ChatCoverageReply } from "@/lib/super-ai1-chat-coverage-server";

/** Only a read-only analysis of a user-reviewed local Distinta. No saving,
 * supplier selection, external sending or AI inference from this action. */
export async function analyzeIndustrialDistinta(input: unknown): Promise<ChatCoverageReply> {
  return executeIndustrialChatCoverage(input);
}
