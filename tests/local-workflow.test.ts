import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtemp,mkdir,writeFile,readFile,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareLocalCheckout } from "../src/local-checkout.js";
import { LocalEdit } from "../src/local-edit.js";
import { LocalGit } from "../src/local-git.js";
import { fileDigest } from "../src/file-cas.js";
import { branchFor } from "../src/contracts.js";
const id="71726c0e-14aa-4be9-9cd9-8b252d8e75cb";
test("pinned checkout through CAS edit, staged diff and local commit",async()=>{
 const root=await mkdtemp(join(tmpdir(),"agnte-flow-"));
 try{
  const mirror=join(root,"mirror"),parent=join(root,"sessions");
  await mkdir(mirror);await mkdir(parent);
  const git=(args:string[],cwd=mirror)=>execFileSync("/usr/bin/git",["-c","user.name=Fixture","-c","user.email=fixture@example.invalid","-c","commit.gpgsign=false","-c","core.hooksPath=/dev/null",...args],{cwd,encoding:"utf8"}).trim();
  git(["init"]);await writeFile(join(mirror,"a.txt"),"old");git(["add","a.txt"]);git(["commit","-m","base"]);
  const baseSha=git(["rev-parse","HEAD"]);
  const session={id,principal:{tenantId:"t",ownerId:"o",actorId:"a"},repository:"example/repo",baseSha,branch:branchFor(id),expiresAt:"2099-01-01T00:00:00.000Z"};
  const checkout=await prepareLocalCheckout(session,mirror,parent);
  const home=join(checkout.root,"home"),edit=new LocalEdit(checkout.work,home),local=new LocalGit(checkout.work,home);
  const op={kind:"replace",sessionId:id,operationId:id,path:"a.txt",expectedSha256:fileDigest(Buffer.from("old")),text:"new"};
  assert.deepEqual(await edit.editAndStage(session,{...op,expectedSha256:"0".repeat(64)}),{state:"conflict"});
  assert.equal((await readFile(join(checkout.work,"a.txt"))).toString(),"old");
  assert.deepEqual(await edit.editAndStage(session,op),{state:"staged",sha256:fileDigest(Buffer.from("new"))});
  const snapshot=await local.inspect(session);
  assert.equal(snapshot.head,baseSha);
  assert.match(snapshot.diff.toString(),/\+new/);
  const result=await local.commit(session,{kind:"commit",sessionId:id,operationId:id,expectedHead:baseSha,expectedDiffSha256:snapshot.diffSha256,message:"approved"});
  assert.deepEqual(result,{state:"confirmed",head:git(["rev-parse","HEAD"],checkout.work)});
  assert.equal(git(["show","HEAD:a.txt"],checkout.work),"new");
  assert.equal(git(["rev-parse","HEAD"]),baseSha);
 }finally{await rm(root,{recursive:true,force:true});}
});
