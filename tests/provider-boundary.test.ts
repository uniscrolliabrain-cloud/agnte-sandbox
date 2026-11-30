import assert from "node:assert/strict";
import { test } from "node:test";
import { DevelopmentCoordinator, branchFor, type SandboxProvider, type ProviderResult } from "../src/index.js";
const id="71726c0e-14aa-4be9-9cd9-8b252d8e75cb";
const principal={tenantId:"t",ownerId:"o",actorId:"a"};
const session={id,principal,repository:"example/repo",baseSha:"a".repeat(40),branch:branchFor(id),expiresAt:"2030-01-01T00:00:00.000Z"};
const op={sessionId:id,operationId:id,kind:"status"};
const valid={exitCode:0,output:"ok",truncated:false};
function fixture(result:unknown,handle:unknown="fixture"){
 let calls=0;
 const provider:SandboxProvider={prepare:async()=>handle as string,execute:async()=>{calls++;return result as ProviderResult},destroy:async()=>{}};
 return {c:new DevelopmentCoordinator(provider,async()=>true,()=>Date.parse("2029-01-01T00:00:00Z")),calls:()=>calls};
}
test("malformed handles never permit dispatch",async()=>{
 for(const handle of [null,42," ","x".repeat(257)]){
  const {c,calls}=fixture(valid,handle);
  await assert.rejects(c.open(session,principal),/PREPARE_OUTCOME_UNKNOWN/);
  await assert.rejects(c.run(principal,op),/SESSION_UNAVAILABLE/);
  assert.equal(calls(),0);
 }
});
test("malformed provider results quarantine without replay",async()=>{
 for(const result of [null,{...valid,exitCode:-1},{...valid,exitCode:256},{...valid,exitCode:NaN},{...valid,output:"é".repeat(65537)},{...valid,truncated:0}]){
  const {c,calls}=fixture(result);
  await c.open(session,principal);
  assert.deepEqual(await c.run(principal,op),{state:"outcome_unknown"});
  assert.deepEqual(await c.run(principal,op),{state:"outcome_unknown"});
  assert.equal(calls(),1);
 }
});
test("receipt contains only the defined provider fields",async()=>{
 const {c}=fixture({...valid,extra:"not part of receipt"});
 await c.open(session,principal);
 assert.deepEqual(await c.run(principal,op),{state:"completed",result:valid});
});
