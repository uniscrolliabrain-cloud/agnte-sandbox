import assert from "node:assert/strict";
import { test } from "node:test";
import { executeGitMutation,type AtomicGitPort } from "../src/git-boundary.js";
import { branchFor } from "../src/contracts.js";
const id="71726c0e-14aa-4be9-9cd9-8b252d8e75cb";
const head="a".repeat(40);
const session={id,principal:{tenantId:"t",ownerId:"o",actorId:"a"},repository:"example/repo",baseSha:head,branch:branchFor(id),expiresAt:"2099-01-01T00:00:00.000Z"};
const push={sessionId:id,operationId:id,kind:"push",expectedHead:head,expectedRemoteHead:null};
const commit={sessionId:id,operationId:id,kind:"commit",expectedHead:head,expectedDiffSha256:"b".repeat(64),message:"change"};
test("commit forwards exact revision and session",async()=>{
 const port:AtomicGitPort={commit:async(s,input)=>{
 assert.equal(s.branch,branchFor(id));assert.equal(input.expectedDiffSha256,commit.expectedDiffSha256);assert.equal(input.expectedHead,head);
 return {state:"confirmed",head:"c".repeat(40)};
 },push:async()=>({state:"conflict"})};
 assert.deepEqual(await executeGitMutation(port,session,commit),{state:"confirmed",head:"c".repeat(40)});
});
test("push forwards remote CAS and rejects mismatched receipt",async()=>{
 const port:AtomicGitPort={commit:async()=>({state:"conflict"}),push:async(s,input)=>{
 assert.equal(s.repository,session.repository);assert.equal(input.expectedRemoteHead,null);
 return {state:"confirmed",head:"c".repeat(40)};
 }};
 assert.deepEqual(await executeGitMutation(port,session,push),{state:"outcome_unknown"});
 port.push=async()=>({state:"confirmed",head});
 assert.deepEqual(await executeGitMutation(port,session,push),{state:"confirmed",head});
});
test("invalid scope, expiry and arbitrary refs never dispatch",async()=>{
 let calls=0;
 const port:AtomicGitPort={commit:async()=>{calls++;return {state:"conflict"}},push:async()=>{calls++;return {state:"conflict"}}};
 await assert.rejects(executeGitMutation(port,session,{...push,branch:"main"}));
 await assert.rejects(executeGitMutation(port,{...session,branch:"main"},push));
 await assert.rejects(executeGitMutation(port,session,push,Infinity),/EXPIRED/);
 assert.equal(calls,0);
});
test("conflict and lost transport remain distinct",async()=>{
 const port:AtomicGitPort={commit:async()=>({state:"conflict"}),push:async()=>{throw Error("lost transport")}};
 assert.deepEqual(await executeGitMutation(port,session,commit),{state:"conflict"});
 assert.deepEqual(await executeGitMutation(port,session,push),{state:"outcome_unknown"});
});
