import assert from "node:assert/strict";
import { test } from "node:test";
import { dispatchWorkspace,type WorkspacePorts } from "../src/workspace-dispatch.js";
import { branchFor } from "../src/contracts.js";
import { fileDigest } from "../src/file-cas.js";
const id="71726c0e-14aa-4be9-9cd9-8b252d8e75cb";
const head="a".repeat(40);
const session={id,principal:{tenantId:"t",ownerId:"o",actorId:"a"},repository:"example/repo",baseSha:head,branch:branchFor(id),expiresAt:"2099-01-01T00:00:00.000Z"};
const op={sessionId:id,operationId:id};
function fixture(){
 let bytes=Buffer.from("original"),calls=0;
 const ports:WorkspacePorts={
 files:{readRegular:async()=>{calls++;return Buffer.from(bytes)},compareAndReplace:async(_p,expected,next)=>{calls++;if(fileDigest(bytes)!==expected)return "conflict";bytes=Buffer.from(next);return "replaced"}},
 git:{commit:async()=>{calls++;return {state:"confirmed",head}},push:async()=>{calls++;return {state:"confirmed",head}}},
 tests:{start:async()=>{calls++;return {completion:Promise.resolve({exitCode:0,output:"ok",truncated:false}),terminate:async()=>true}}},
 inspect:async()=>{calls++;return "fixture"}
 };
 return {ports,calls:()=>calls};
}
test("composed read edit inspect test and git dispatch",async()=>{
 const {ports,calls}=fixture();
 const read=await dispatchWorkspace(ports,session,{...op,kind:"read",path:"a.ts"});
 assert.equal(read.kind,"read");
 if(read.kind!=="read")throw Error("unexpected");
 assert.equal((await dispatchWorkspace(ports,session,{...op,kind:"replace",path:"a.ts",expectedSha256:read.result.sha256,text:"new"})).kind,"replace");
 assert.deepEqual(await dispatchWorkspace(ports,session,{...op,kind:"diff"}),{kind:"diff",result:"fixture"});
 assert.equal((await dispatchWorkspace(ports,session,{...op,kind:"test",profile:"unit"})).kind,"test");
 assert.deepEqual(await dispatchWorkspace(ports,session,{...op,kind:"push",expectedHead:head,expectedRemoteHead:null}),{kind:"push",result:{state:"confirmed",head}});
 assert.equal(calls(),5);
});
test("invalid session or cancellation cannot reach ports",async()=>{
 const {ports,calls}=fixture();
 await assert.rejects(dispatchWorkspace(ports,session,{...op,sessionId:"f7c09b02-6df3-4f20-8f35-255c5113d9ef",kind:"status"}),/SCOPE_DENIED/);
 const parent=new AbortController();parent.abort();
 await assert.rejects(dispatchWorkspace(ports,session,{...op,kind:"status"},parent.signal),/CANCELLED_BEFORE_DISPATCH/);
 assert.equal(calls(),0);
});
test("inspection output is bounded",async()=>{
 const {ports}=fixture();ports.inspect=async()=>"x".repeat(131073);
 await assert.rejects(dispatchWorkspace(ports,session,{...op,kind:"diff"}),/INSPECTION_LIMIT/);
});
