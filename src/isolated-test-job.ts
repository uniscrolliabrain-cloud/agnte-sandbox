import {z} from "zod";
import {sessionSchema,operationSchema,type Session} from "./contracts.js";
import {executeTestProfile,type IsolatedTestLauncher} from "./test-execution.js";
const digest=z.string().regex(/^[a-f0-9]{64}$/);
export const testSnapshotSchema=z.strictObject({sessionId:z.uuid(),head:z.string().regex(/^[a-f0-9]{40}$/),workspaceDigest:digest,lockDigest:digest,image:z.string().regex(/^[a-z0-9][a-z0-9._:/-]*@sha256:[a-f0-9]{64}$/)});
export type TestSnapshot=z.infer<typeof testSnapshotSchema>;
// Trusted dedicated worker broker must provision, transfer and independently
// verify the complete workspace and dependency snapshot before returning.
export interface TestWorkspaceBroker {
 prepare(session:Session,expected:TestSnapshot,signal?:AbortSignal):Promise<{observed:unknown;launcher:IsolatedTestLauncher;dispose:()=>Promise<boolean>}>;
}
export async function runIsolatedTestJob(broker:TestWorkspaceBroker,rawSession:unknown,rawOperation:unknown,rawSnapshot:unknown,signal?:AbortSignal){
 const session=sessionSchema.parse(rawSession),op=operationSchema.parse(rawOperation),expected=testSnapshotSchema.parse(rawSnapshot);
 if(op.kind!=="test"||op.sessionId!==session.id||expected.sessionId!==session.id||Date.parse(session.expiresAt)<=Date.now()||signal?.aborted)throw Error("TEST_SCOPE_DENIED");
 let prepared:Awaited<ReturnType<TestWorkspaceBroker["prepare"]>>|undefined;
 let outcome:Awaited<ReturnType<typeof executeTestProfile>>={state:"outcome_unknown"};
 try{
  prepared=await broker.prepare(session,expected,signal);
  const observed=testSnapshotSchema.parse(prepared.observed);
  if(JSON.stringify(observed)===JSON.stringify(expected)&&!signal?.aborted)
   outcome=await executeTestProfile(prepared.launcher,session,op,signal);
 }catch{outcome={state:"outcome_unknown"};}
 finally{
  if(prepared){
   let timer:ReturnType<typeof setTimeout>|undefined;
   try{
    const clean=await Promise.race([Promise.resolve().then(()=>prepared!.dispose()).catch(()=>false),new Promise<boolean>(resolve=>{timer=setTimeout(()=>resolve(false),10000)})]);
    if(clean!==true)outcome={state:"outcome_unknown"};
   }finally{if(timer!==undefined)clearTimeout(timer);}
  }
 }
 return {operationId:op.operationId,snapshot:expected,outcome};
}
