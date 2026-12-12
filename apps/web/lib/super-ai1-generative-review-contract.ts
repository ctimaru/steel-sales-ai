import type {CoverageDraftRow,CoverageLocale} from "./super-ai1-chat-coverage-input";
import type {GenerativePlan,Calculation,SourcingStrategy} from "./super-ai1-generative-plan";
import type {IntegratedCoverageResult} from "./super-ai1-integrated-coverage";
export type GenerativeReviewInput={objective:string;locale:CoverageLocale;country:string|null;rows:CoverageDraftRow[]};
export type ReviewedPlan={attemptId:string;plan:Extract<GenerativePlan,{kind:"plan"}>;country:string|null;rowCount:number;maxEvidencePages:number};
export type GenerativePreviewReply=
 | {status:"waiting_review";review:ReviewedPlan}
 | {status:"needs_clarification";field:Extract<GenerativePlan,{kind:"clarify"}>["field"]}
 | {status:"disabled"|"blocked"|"invalid_input"|"unavailable"|"budget_unavailable"|"invalid_output"};
export type GenerativeExecutionReply=
 | {status:"ready_for_review";calculation:Calculation;coverage:IntegratedCoverageResult|null;strategy:SourcingStrategy|null}
 | {status:"disabled"|"blocked"|"invalid_input"|"unavailable"|"invalid_output"|"review_unavailable"};
export type GenerativeChatActions={
 preview:(input:GenerativeReviewInput)=>Promise<GenerativePreviewReply>;
 confirm:(input:GenerativeReviewInput,review:ReviewedPlan)=>Promise<GenerativeExecutionReply>;
};
