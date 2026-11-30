import { operationSchema, sessionSchema, type Session } from "./contracts.js";
import { z } from "zod";
const sha=z.string().regex(/^[a-f0-9]{40}$/);
const resultSchema=z.discriminatedUnion("state",[
 z.object({state:z.literal("confirmed"),head:sha}).strict(),
 z.object({state:z.literal("conflict")}).strict(),
 z.object({state:z.literal("outcome_unknown")}).strict()
]);
export type GitOutcome=z.infer<typeof resultSchema>;
export interface AtomicGitPort {
 // All methods must use the exact session repository and branch.
 // Commit must compare HEAD and canonical diff atomically, including index state.
 commit(session:Readonly<Session>,input:Readonly<{expectedHead:string;expectedDiffSha256:string;message:string;operationId:string}>):Promise<GitOutcome>;
 // Push must publish the exact expected local commit with a remote ref CAS.
 // No force without lease, wildcard refspecs, tags, or credential exposure.
 push(session:Readonly<Session>,input:Readonly<{expectedHead:string;expectedRemoteHead:string|null;operationId:string}>):Promise<GitOutcome>;
}
// Caller must obtain host authorization for the exact operation before dispatch.
export async function executeGitMutation(port:AtomicGitPort,rawSession:unknown,rawOperation:unknown,now=Date.now()):Promise<GitOutcome>{
 const session=sessionSchema.parse(rawSession),op=operationSchema.parse(rawOperation);
 if(op.sessionId!==session.id||(op.kind!=="commit"&&op.kind!=="push"))throw Error("INVALID_GIT_OPERATION");
 if(!Number.isFinite(now)||Date.parse(session.expiresAt)<=now)throw Error("EXPIRED");
 try{
  const result=op.kind==="commit"
   ?await port.commit(session,{expectedHead:op.expectedHead,expectedDiffSha256:op.expectedDiffSha256,message:op.message,operationId:op.operationId})
   :await port.push(session,{expectedHead:op.expectedHead,expectedRemoteHead:op.expectedRemoteHead,operationId:op.operationId});
  const parsed=resultSchema.safeParse(result);
  if(!parsed.success)return {state:"outcome_unknown"};
  if(op.kind==="push"&&parsed.data.state==="confirmed"&&parsed.data.head!==op.expectedHead)return {state:"outcome_unknown"};
  return parsed.data;
 }catch{return {state:"outcome_unknown"};}
}
