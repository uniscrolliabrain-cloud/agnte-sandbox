import {test} from "node:test";
import assert from "node:assert/strict";
import {runIsolatedTestJob,type TestWorkspaceBroker} from "../src/isolated-test-job.js";
const id="123e4567-e89b-42d3-a456-426614174000";
const session={id,principal:{tenantId:"t",ownerId:"o",actorId:"a"},repository:"org/repo",baseSha:"a".repeat(40),branch:"sandbox/"+id,expiresAt:"2099-01-01T00:00:00Z"};
const op={kind:"test",sessionId:id,operationId:id,profile:"unit"};
const snapshot={sessionId:id,head:session.baseSha,workspaceDigest:"b".repeat(64),lockDigest:"c".repeat(64),image:"test@sha256:"+"d".repeat(64)};
function fixture(mismatch=false,clean=true){let calls=0;const broker:TestWorkspaceBroker={prepare:async()=>({observed:{...snapshot,workspaceDigest:mismatch?"e".repeat(64):snapshot.workspaceDigest},launcher:{start:async()=>{calls++;return {completion:Promise.resolve({exitCode:0,output:"ok",truncated:false}),terminate:async()=>true}}},dispose:async()=>clean})};return {broker,calls:()=>calls};}
test("matching snapshot executes",async()=>{const f=fixture();assert.equal((await runIsolatedTestJob(f.broker,session,op,snapshot)).outcome.state,"exited");assert.equal(f.calls(),1)});
test("mismatch never executes",async()=>{const f=fixture(true);assert.equal((await runIsolatedTestJob(f.broker,session,op,snapshot)).outcome.state,"outcome_unknown");assert.equal(f.calls(),0)});
test("cleanup uncertainty invalidates result",async()=>{const f=fixture(false,false);assert.equal((await runIsolatedTestJob(f.broker,session,op,snapshot)).outcome.state,"outcome_unknown")});
