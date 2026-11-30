import assert from "node:assert/strict";
import { test } from "node:test";
import { describeCheckpoint,verifyCheckpoint,MAX_CHECKPOINT_BYTES } from "../src/checkpoint.js";
import { branchFor } from "../src/contracts.js";
const id="71726c0e-14aa-4be9-9cd9-8b252d8e75cb";
const principal={tenantId:"t",ownerId:"o",actorId:"a"};
const session={id,principal,repository:"example/repo",baseSha:"a".repeat(40),branch:branchFor(id),expiresAt:"2030-01-01T00:00:00.000Z"};
const raw={checkpointId:id,session,head:"b".repeat(40),createdAt:"2029-01-01T00:00:00.000Z"};
const diff=Buffer.from("diff"),artifact=Buffer.from("fixture");
test("manifest binds exact bytes and session",()=>{
 const c=describeCheckpoint(raw,diff,artifact);
 assert.deepEqual(verifyCheckpoint(c,session,principal,diff,artifact),c);
 assert.equal(c.artifactBytes,artifact.length);
});
test("tampering with diff or artifact is rejected",()=>{
 const c=describeCheckpoint(raw,diff,artifact);
 assert.throws(()=>verifyCheckpoint(c,session,principal,Buffer.from("other"),artifact),/CHECKPOINT_INTEGRITY/);
 assert.throws(()=>verifyCheckpoint(c,session,principal,diff,Buffer.from("changed")),/CHECKPOINT_INTEGRITY/);
});
test("cross tenant and repository substitution are denied",()=>{
 const c=describeCheckpoint(raw,diff,artifact);
 assert.throws(()=>verifyCheckpoint(c,session,{...principal,tenantId:"other"},diff,artifact),/SCOPE_DENIED/);
 assert.throws(()=>verifyCheckpoint(c,{...session,repository:"other/repo"},principal,diff,artifact),/SCOPE_DENIED/);
});
test("artifact size is bounded",()=>{
 assert.throws(()=>describeCheckpoint(raw,diff,new Uint8Array(0)),/CHECKPOINT_LIMIT/);
 assert.throws(()=>describeCheckpoint(raw,diff,new Uint8Array(MAX_CHECKPOINT_BYTES+1)),/CHECKPOINT_LIMIT/);
});
