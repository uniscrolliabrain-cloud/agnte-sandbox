import { operationSchema,sessionSchema,type Session } from "./contracts.js";
import { readRevision,replaceRevision,type AtomicWorkspaceFiles,type FileRevision,type ReplaceOutcome } from "./file-cas.js";
import { executeGitMutation,type AtomicGitPort,type GitOutcome } from "./git-boundary.js";
import { executeTestProfile,type IsolatedTestLauncher } from "./test-execution.js";
import { type ProcessOutcome } from "./process-boundary.js";
export interface WorkspacePorts {
 files:AtomicWorkspaceFiles;
 git:AtomicGitPort;
 tests:IsolatedTestLauncher;
 inspect(session:Readonly<Session>,kind:"status"|"diff"):Promise<string>;
}
export type WorkspaceResult=
 | {kind:"read";result:FileRevision}
 | {kind:"replace";result:ReplaceOutcome}
 | {kind:"commit"|"push";result:GitOutcome}
 | {kind:"test";result:ProcessOutcome}
 | {kind:"status"|"diff";result:string};
// Ports must already be bound to the exact authorized session by the provider.
// The parent owns authorization, durable idempotency and outcome reconciliation.
export async function dispatchWorkspace(ports:WorkspacePorts,rawSession:unknown,rawOperation:unknown,signal?:AbortSignal):Promise<WorkspaceResult>{
 const session=sessionSchema.parse(rawSession),op=operationSchema.parse(rawOperation);
 if(session.id!==op.sessionId)throw Error("SCOPE_DENIED");
 if(Date.parse(session.expiresAt)<=Date.now())throw Error("EXPIRED");
 if(signal?.aborted)throw Error("CANCELLED_BEFORE_DISPATCH");
 switch(op.kind){
 case "read":return {kind:op.kind,result:await readRevision(ports.files,op)};
 case "replace":return {kind:op.kind,result:await replaceRevision(ports.files,op)};
 case "commit":case "push":return {kind:op.kind,result:await executeGitMutation(ports.git,session,op)};
 case "test":return {kind:op.kind,result:await executeTestProfile(ports.tests,session,op,signal)};
 case "status":case "diff":{
  const result=await ports.inspect(session,op.kind);
  if(typeof result!=="string"||Buffer.byteLength(result)>131072)throw Error("INSPECTION_LIMIT");
  return {kind:op.kind,result};
 }
 }
}
