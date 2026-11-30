import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtemp,mkdir,writeFile,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { publishLocal } from "../src/local-publish.js";
import { branchFor } from "../src/contracts.js";
const id="71726c0e-14aa-4be9-9cd9-8b252d8e75cb";
test("publish only session ref, reject stale lease and preserve main",async()=>{
 const root=await mkdtemp(join(tmpdir(),"agnte-publish-"));
 try{
  const work=join(root,"work"),home=join(root,"home"),remote=join(root,"remote");
  await mkdir(work);await mkdir(home);await mkdir(remote);
  const git=(cwd:string,...args:string[])=>execFileSync("/usr/bin/git",["-c","user.name=Fixture","-c","user.email=fixture@example.invalid","-c","commit.gpgsign=false","-c","core.hooksPath=/dev/null",...args],{cwd,encoding:"utf8"}).trim();
  git(remote,"init","--bare");git(work,"init","-b","main");
  await writeFile(join(work,"a.txt"),"base");git(work,"add","a.txt");git(work,"commit","-m","base");
  const baseSha=git(work,"rev-parse","HEAD");git(work,"push",remote,"main:main");
  const branch=branchFor(id);git(work,"checkout","-b",branch);
  await writeFile(join(work,"a.txt"),"new");git(work,"commit","-am","change");
  const head=git(work,"rev-parse","HEAD");
  const session={id,principal:{tenantId:"t",ownerId:"o",actorId:"a"},repository:"example/repo",baseSha,branch,expiresAt:"2099-01-01T00:00:00.000Z"};
  const binding={repository:session.repository,work,home,remote};
  const op={kind:"push",sessionId:id,operationId:id,expectedHead:head,expectedRemoteHead:null};
  assert.deepEqual(await publishLocal(session,op,binding),{state:"confirmed",head});
  assert.equal(git(remote,"rev-parse","refs/heads/"+branch),head);
  assert.deepEqual(await publishLocal(session,op,binding),{state:"conflict"});
  await assert.rejects(publishLocal({...session,branch:"main"},op,binding));
  await assert.rejects(publishLocal(session,op,{...binding,repository:"other/repo"}));
  assert.equal(git(remote,"rev-parse","refs/heads/main"),baseSha);
 }finally{await rm(root,{recursive:true,force:true});}
});
