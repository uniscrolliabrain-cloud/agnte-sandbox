import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTestProfile,testInvocation,type IsolatedTestLauncher } from "../src/test-execution.js";
import { branchFor } from "../src/contracts.js";
const id="71726c0e-14aa-4be9-9cd9-8b252d8e75cb";
const session={id,principal:{tenantId:"t",ownerId:"o",actorId:"a"},repository:"example/repo",baseSha:"a".repeat(40),branch:branchFor(id),expiresAt:"2099-01-01T00:00:00.000Z"};
const op={sessionId:id,operationId:id,kind:"test",profile:"unit"};
test("profiles map to fixed argv",()=>{
 assert.deepEqual(testInvocation("unit"),{executable:"pnpm",args:["run","test"],timeoutMs:300000});
 assert.deepEqual(testInvocation("build").args,["run","build"]);
 assert.deepEqual(testInvocation("typecheck").args,["run","typecheck"]);
});
test("profile executes through isolated launcher and preserves exit status",async()=>{
 const result={exitCode:1,output:"failed test",truncated:false};
 const launcher:IsolatedTestLauncher={start:async(s,i)=>{
  assert.equal(s.id,id);assert.deepEqual(i.args,["run","test"]);
  return {completion:Promise.resolve(result),terminate:async()=>false};
 }};
 assert.deepEqual(await executeTestProfile(launcher,session,op),{state:"exited",result});
});
test("arbitrary commands, expired sessions and cancellation never dispatch",async()=>{
 let calls=0;
 const launcher:IsolatedTestLauncher={start:async()=>{calls++;throw Error("unexpected")}};
 await assert.rejects(executeTestProfile(launcher,session,{...op,command:"env"}));
 await assert.rejects(executeTestProfile(launcher,{...session,expiresAt:"2000-01-01T00:00:00.000Z"},op),/EXPIRED/);
 const parent=new AbortController();parent.abort();
 await assert.rejects(executeTestProfile(launcher,session,op,parent.signal),/CANCELLED_BEFORE_DISPATCH/);
 assert.equal(calls,0);
});
test("launch failure is uncertain",async()=>{
 const launcher:IsolatedTestLauncher={start:async()=>{throw Error("lost transport")}};
 assert.deepEqual(await executeTestProfile(launcher,session,op),{state:"outcome_unknown"});
});
