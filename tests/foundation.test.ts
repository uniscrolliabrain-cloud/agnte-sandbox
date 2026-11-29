import assert from "node:assert/strict";
import { test } from "node:test";
import { branchFor, operationSchema, sessionSchema, DevelopmentCoordinator, dockerLaunchArgs, type SandboxProvider } from "../src/index.js";
const id="71726c0e-14aa-4be9-9cd9-8b252d8e75cb";
const opId="f7c09b02-6df3-4f20-8f35-255c5113d9ef";
const principal={tenantId:"t1",ownerId:"o1",actorId:"a1"};
const session={id,principal,repository:"example/repository",baseSha:"a".repeat(40),branch:branchFor(id),expiresAt:"2030-01-01T00:00:00.000Z"};
const op={sessionId:id,operationId:opId,kind:"status"};
const now=()=>Date.parse("2029-01-01T00:00:00Z");
const fake=():SandboxProvider=>({prepare:async()=>"fixture",execute:async()=>({exitCode:0,output:"ok",truncated:false}),destroy:async()=>{}});

test("strict operation and session boundaries",()=>{
  assert.equal(sessionSchema.safeParse({...session,branch:"main"}).success,false);
  for(const path of ["/etc/passwd","../x","a/.git/config","a/.ENV","a//b","C:/x","a\\b"])
    assert.equal(operationSchema.safeParse({...op,kind:"read",path}).success,false,path);
  assert.equal(operationSchema.safeParse({...op,kind:"shell",command:"env"}).success,false);
  assert.equal(operationSchema.safeParse({...op,kind:"push",expectedHead:"a".repeat(40),expectedRemoteHead:null,branch:"main"}).success,false);
});

test("scope, authorization and replay are enforced",async()=>{
  let count=0, allowed=true;
  const p=fake();
  p.execute=async()=>{count++;return {exitCode:0,output:"ok",truncated:false}};
  const c=new DevelopmentCoordinator(p,async()=>allowed,now);
  await c.open(session,principal);
  await assert.rejects(c.run({...principal,tenantId:"t2"},op),/SCOPE_DENIED/);
  assert.equal((await c.run(principal,op)).state,"completed");
  assert.equal((await c.run(principal,op)).state,"completed");
  assert.equal(count,1);
  await assert.rejects(c.run(principal,{...op,kind:"diff"}),/OPERATION_CONFLICT/);
  allowed=false;
  await assert.rejects(c.run(principal,op),/DENIED/);
});

test("ambiguous result quarantines session; no retry",async()=>{
  let count=0;
  const p=fake();
  p.execute=async()=>{count++;throw Error("connection lost")};
  const c=new DevelopmentCoordinator(p,async()=>true,now);
  await c.open(session,principal);
  assert.equal((await c.run(principal,op)).state,"outcome_unknown");
  assert.equal((await c.run(principal,op)).state,"outcome_unknown");
  assert.equal(count,1);
  await assert.rejects(c.run(principal,{...op,operationId:id}),/SESSION_UNAVAILABLE/);
  await c.close(principal,id);
});

test("concurrent operations cannot share a session",async()=>{
  let release!:()=>void;
  const pending=new Promise<void>(r=>{release=r});
  const p=fake();
  p.execute=async()=>{await pending;return {exitCode:0,output:"ok",truncated:false}};
  const c=new DevelopmentCoordinator(p,async()=>true,now);
  await c.open(session,principal);
  const first=c.run(principal,op);
  await assert.rejects(c.run(principal,{...op,operationId:id}),/SESSION_UNAVAILABLE/);
  release();
  await first;
});

test("docker spec pins image and strips privileged launch options",()=>{
  const limits={memoryMiB:1024,cpus:1,pids:128,workspaceMiB:512};
  const args=dockerLaunchArgs(id,"example/image@sha256:"+"a".repeat(64),limits);
  for(const option of ["--read-only","--cap-drop","--network","none","--pids-limit","--user"])assert.ok(args.includes(option));
  for(const option of ["--privileged","--volume","--mount","--env-file"])assert.ok(!args.includes(option));
  assert.throws(()=>dockerLaunchArgs(id,"example/image:latest",limits));
  assert.throws(()=>dockerLaunchArgs(id,"example/image@sha256:"+"a".repeat(64),{...limits,cpus:100}));
});
