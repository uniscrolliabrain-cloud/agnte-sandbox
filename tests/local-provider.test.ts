import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtemp,mkdir,writeFile,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { LocalProvider } from "../src/local-provider.js";
import { DevelopmentCoordinator } from "../src/coordinator.js";
import { branchFor } from "../src/contracts.js";
import { fileDigest } from "../src/file-cas.js";
test("coordinator dispatches authorized local edits and commits with replay receipts",async()=>{
 const root=await mkdtemp(join(tmpdir(),"agnte-provider-"));
 try{
  const mirror=join(root,"mirror"),parent=join(root,"sessions");await mkdir(mirror);await mkdir(parent);
  const git=(...args:string[])=>execFileSync("/usr/bin/git",["-c","user.name=Fixture","-c","user.email=fixture@example.invalid","-c","commit.gpgsign=false",...args],{cwd:mirror,encoding:"utf8"}).trim();
  git("init");await writeFile(join(mirror,"a.txt"),"old");git("add","a.txt");git("commit","-m","base");
  const id=randomUUID(),principal={tenantId:"t",ownerId:"o",actorId:"a"},baseSha=git("rev-parse","HEAD");
  const session={id,principal,repository:"example/repo",baseSha,branch:branchFor(id),expiresAt:"2099-01-01T00:00:00.000Z"};
  const coordinator=new DevelopmentCoordinator(new LocalProvider(repo=>repo===session.repository?{mirror,parent}:undefined),async(_p,_s,action)=>action!=="push");
  await coordinator.open(session,principal);
  const edit={kind:"replace",sessionId:id,operationId:randomUUID(),path:"a.txt",expectedSha256:fileDigest(Buffer.from("old")),text:"new"};
  const first=await coordinator.run(principal,edit);assert.equal(first.state,"completed");
  if(first.state!=="completed")throw Error("EDIT_FAILED");
  assert.equal(first.result.exitCode,0);assert.deepEqual(await coordinator.run(principal,edit),first);
  await assert.rejects(coordinator.run(principal,{...edit,text:"other"}),/OPERATION_CONFLICT/);
  const diff=await coordinator.run(principal,{kind:"diff",sessionId:id,operationId:randomUUID()});
  if(diff.state!=="completed")throw Error("DIFF_FAILED");
  const snapshot=JSON.parse(diff.result.output);
  const commit=await coordinator.run(principal,{kind:"commit",sessionId:id,operationId:randomUUID(),expectedHead:baseSha,expectedDiffSha256:snapshot.diffSha256,message:"approved"});
  if(commit.state!=="completed")throw Error("COMMIT_FAILED");
  assert.equal(JSON.parse(commit.result.output).state,"confirmed");
  await assert.rejects(coordinator.run(principal,{kind:"push",sessionId:id,operationId:randomUUID(),expectedHead:baseSha,expectedRemoteHead:null}),/DENIED/);
  await coordinator.close(principal,id);assert.equal(git("rev-parse","HEAD"),baseSha);
 }finally{await rm(root,{recursive:true,force:true});}
});
