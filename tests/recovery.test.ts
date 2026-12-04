import {test} from "node:test";
import assert from "node:assert/strict";
import {recoveryDecision} from "../src/recovery.js";
const b={principal:{tenantId:"t",ownerId:"o",actorId:"a"},sessionId:"00000000-0000-4000-8000-000000000001",operationId:"00000000-0000-4000-8000-000000000002",digest:"a".repeat(64)};
test("persisted intent or unknown never permits dispatch",()=>{
 for(const state of ["intent","outcome_unknown"]) assert.equal(recoveryDecision(b,{...b,state}),"reconcile");
});
test("completed requires receipt",()=>{
 assert.equal(recoveryDecision(b,{...b,state:"completed",receiptRef:"r1"}),"return_receipt");
 assert.throws(()=>recoveryDecision(b,{...b,state:"completed"}));
});
test("reject scope and digest conflicts",()=>{
 assert.throws(()=>recoveryDecision(b,{...b,principal:{...b.principal,tenantId:"other"},state:"intent"}),/SCOPE_DENIED/);
 assert.throws(()=>recoveryDecision(b,{...b,digest:"b".repeat(64),state:"intent"}),/OPERATION_CONFLICT/);
});
