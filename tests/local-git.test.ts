import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtemp,mkdir,writeFile,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LocalGit } from "../src/local-git.js";
import { branchFor } from "../src/contracts.js";
const id="71726c0e-14aa-4be9-9cd9-8b252d8e75cb";
test("local commit binds staged diff and rejects stale revision",async()=>{
 const root=await mkdtemp(join(tmpdir(),"agnte-local-git-"));
 try{
  const work=join(root,"work"),home=join(root,"home");await mkdir(work);await mkdir(home);
  const git=(...args:string[])=>execFileSync("/usr/bin/git",["-c","user.name=Fixture","-c","user.email=fixture@example.invalid","-c","commit.gpgsign=false","-c","core.hooksPath=/dev/null",...args],{cwd:work,encoding:"utf8"}).trim();
  git("init");await writeFile(join(work,"a.txt"),"old");git("add","a.txt");git("commit","-m","base");
  const baseSha=git("rev-parse","HEAD"),branch=branchFor(id);git("checkout","-b",branch);
  const session={id,principal:{tenantId:"t",ownerId:"o",actorId:"a"},repository:"example/repo",baseSha,branch,expiresAt:"2099-01-01T00:00:00.000Z"};
  const adapter=new LocalGit(work,home);
  await writeFile(join(work,"a.txt"),"new");git("add","a.txt");
  const snapshot=await adapter.inspect(session);
  const op={kind:"commit",sessionId:id,operationId:id,expectedHead:baseSha,expectedDiffSha256:snapshot.diffSha256,message:"approved change"};
  assert.deepEqual(await adapter.commit(session,{...op,expectedDiffSha256:"0".repeat(64)}),{state:"conflict"});
  assert.equal(git("rev-parse","HEAD"),baseSha);
  const result=await adapter.commit(session,op);
  assert.deepEqual(result,{state:"confirmed",head:git("rev-parse","HEAD")});
  assert.equal(git("rev-parse","HEAD^"),baseSha);
  assert.equal(git("show","HEAD:a.txt"),"new");
  assert.deepEqual(await adapter.commit(session,op),{state:"conflict"});
 }finally{await rm(root,{recursive:true,force:true});}
});
