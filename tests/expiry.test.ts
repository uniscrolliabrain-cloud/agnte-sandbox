import assert from "node:assert/strict";
import { test } from "node:test";
import { DevelopmentCoordinator, branchFor, type SandboxProvider } from "../src/index.js";
const id="71726c0e-14aa-4be9-9cd9-8b252d8e75cb";
const principal={tenantId:"t",ownerId:"o",actorId:"a"};
const session={id,principal,repository:"example/repo",baseSha:"a".repeat(40),branch:branchFor(id),expiresAt:"2030-01-01T00:00:00.000Z"};
const deadline=Date.parse(session.expiresAt);
const op={sessionId:id,operationId:id,kind:"status"};
function fixture(){
  let clock=deadline-1, prepares=0, executes=0, destroys=0;
  const provider:SandboxProvider={
    prepare:async()=>{prepares++;return "fixture"},
    execute:async()=>{executes++;return {exitCode:0,output:"ok",truncated:false}},
    destroy:async()=>{destroys++}
  };
  return {provider,now:()=>clock,expire:()=>{clock=deadline},invalid:()=>{clock=NaN},counts:()=>[prepares,executes,destroys]};
}
test("expiry during open authorization prevents provider dispatch",async()=>{
  const f=fixture();
  const c=new DevelopmentCoordinator(f.provider,async()=>{f.expire();return true},f.now);
  await assert.rejects(c.open(session,principal),/EXPIRED/);
  assert.deepEqual(f.counts(),[0,0,0]);
});
test("expiry during operation authorization prevents provider dispatch",async()=>{
  const f=fixture();
  const c=new DevelopmentCoordinator(f.provider,async(_p,_s,action)=>{if(action==="status")f.expire();return true},f.now);
  await c.open(session,principal);
  await assert.rejects(c.run(principal,op),/EXPIRED/);
  await c.close(principal,id);
  assert.deepEqual(f.counts(),[1,0,1]);
});
test("expiry during prepare preserves handle for authorized cleanup",async()=>{
  const f=fixture();
  const prepare=f.provider.prepare;
  f.provider.prepare=async(s)=>{const handle=await prepare(s);f.expire();return handle};
  const c=new DevelopmentCoordinator(f.provider,async()=>true,f.now);
  await assert.rejects(c.open(session,principal),/EXPIRED/);
  await assert.rejects(c.run(principal,op),/EXPIRED/);
  await c.close(principal,id);
  assert.deepEqual(f.counts(),[1,0,1]);
});
test("invalid clock fails closed",async()=>{
  const f=fixture();f.invalid();
  const c=new DevelopmentCoordinator(f.provider,async()=>true,f.now);
  await assert.rejects(c.open(session,principal),/EXPIRED/);
  assert.deepEqual(f.counts(),[0,0,0]);
});
