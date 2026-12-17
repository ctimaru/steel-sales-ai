import type {ReactNode} from "react";
import {getWorkspaceContext} from "@/lib/workspace-context";
import {industrialChatAccessAllowed} from "@/lib/super-ai1-industrial-chat-pilot";
import {canWriteOffice} from "@/lib/office-profiles";
import {SuperAi1ContinuityProvider} from "@/components/super-ai1-continuity-provider";

/** Private route group only. A scope change remounts and discards the old
 * conversation. Each page and server action retains its own access checks. */
export default async function RfqHubLayout({children}:{children:ReactNode}){
  if(!process.env.NEXT_PUBLIC_SUPABASE_URL||!process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)return children;
  const context=await getWorkspaceContext();
  if(!industrialChatAccessAllowed(context)||!canWriteOffice(context.role,context.businessRole,"purchasing"))return children;
  const scope={organizationId:context.organizationId,userId:context.userId};
  return <SuperAi1ContinuityProvider key={scope.organizationId+":"+scope.userId} scope={scope}>{children}</SuperAi1ContinuityProvider>;
}
