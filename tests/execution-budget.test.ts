import assert from "node:assert/strict";
import { test } from "node:test";
import { OutputBudget, executionDeadline } from "../src/execution-budget.js";

test("output is bounded across chunks and copies caller memory",()=>{
 const b=new OutputBudget(4);
 const input=Buffer.from("ab");
 b.append(input); input.fill(0);
 b.append(Buffer.from("cdef"));
 assert.deepEqual(b.snapshot(),{output:"abcd",truncated:true});
});
test("split UTF-8 is decoded across chunks",()=>{
 const b=new OutputBudget(4);
 const bytes=Buffer.from("😀");
 b.append(bytes.subarray(0,2)); b.append(bytes.subarray(2));
 assert.deepEqual(b.snapshot(),{output:"😀",truncated:false});
});
test("invalid UTF-8 cannot expand past output budget",()=>{
 const b=new OutputBudget(2);
 b.append(Uint8Array.of(255,255));
 assert.deepEqual(b.snapshot(),{output:"",truncated:true});
});
test("deadline propagates cancellation and already aborted parents",()=>{
 const parent=new AbortController();
 const d=executionDeadline(1000,parent.signal);
 try {parent.abort();assert.equal(d.signal.aborted,true);assert.match(String(d.signal.reason),/EXECUTION_CANCELLED/);}
 finally {d.dispose();}
 const next=executionDeadline(1000,parent.signal);
 try {assert.equal(next.signal.aborted,true);} finally {next.dispose();}
});
test("deadline fires and dispose is idempotent",async()=>{
 const d=executionDeadline(5);
 try {
  await new Promise<void>(resolve=>setTimeout(resolve,30));
  assert.equal(d.signal.aborted,true);
  assert.match(String(d.signal.reason),/EXECUTION_TIMEOUT/);
 } finally {d.dispose();d.dispose();}
});
test("invalid limits fail closed",()=>{
 for(const n of [0,-1,NaN,Infinity,1.5,900001]) assert.throws(()=>executionDeadline(n),/INVALID_TIMEOUT/);
 for(const n of [0,-1,NaN,Infinity,1.5,131073]) assert.throws(()=>new OutputBudget(n),/INVALID_OUTPUT_LIMIT/);
});
