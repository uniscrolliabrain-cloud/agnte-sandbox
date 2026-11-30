import { operationSchema, sessionSchema, type Session } from "./contracts.js";
import { superviseProcess, type IsolatedProcess, type ProcessOutcome } from "./process-boundary.js";
export type TestProfile="typecheck"|"unit"|"build";
export type TestInvocation={executable:"pnpm";args:readonly string[];timeoutMs:number};
const profiles:Record<TestProfile,{script:string;timeoutMs:number}>={
 typecheck:{script:"typecheck",timeoutMs:120000},
 unit:{script:"test",timeoutMs:300000},
 build:{script:"build",timeoutMs:600000}
};
export interface IsolatedTestLauncher {
 // Must launch inside the bound session, never on the API host.
 // Launch failure may be ambiguous; provider owns cleanup and reconciliation.
 start(session:Readonly<Session>,invocation:Readonly<TestInvocation>,signal?:AbortSignal):Promise<IsolatedProcess>;
}
export function testInvocation(profile:TestProfile):TestInvocation{
 if(!Object.hasOwn(profiles,profile))throw Error("INVALID_TEST_PROFILE");
 const p=profiles[profile];
 return {executable:"pnpm",args:["run",p.script],timeoutMs:p.timeoutMs};
}
// Host authorization is a precondition. This is not an authorization service.
export async function executeTestProfile(launcher:IsolatedTestLauncher,rawSession:unknown,rawOperation:unknown,signal?:AbortSignal):Promise<ProcessOutcome>{
 const session=sessionSchema.parse(rawSession),op=operationSchema.parse(rawOperation);
 if(op.kind!=="test"||op.sessionId!==session.id)throw Error("INVALID_TEST_OPERATION");
 if(Date.parse(session.expiresAt)<=Date.now())throw Error("EXPIRED");
 if(signal?.aborted)throw Error("CANCELLED_BEFORE_DISPATCH");
 const invocation=testInvocation(op.profile);
 try{
  const process=await launcher.start(session,invocation,signal);
  return await superviseProcess(process,invocation.timeoutMs,10000,signal);
 }catch{return {state:"outcome_unknown"};}
}
