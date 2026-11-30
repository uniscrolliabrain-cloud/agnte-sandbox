import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtemp,mkdir,writeFile,readFile,readdir,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareLocalCheckout } from "../src/local-checkout.js";
import { branchFor } from "../src/contracts.js";
const id="71726c0e-14aa-4be9-9cd9-8b252d8e75cb";
test("local checkout pins revision, removes origin and cleans failed checkout",async()=>{
 const root=await mkdtemp(join(tmpdir(),"agnte-git-"));
 try{
  const mirror=join(root,"mirror"),parent=join(root,"sessions");
  await mkdir(mirror);await mkdir(parent);
  const git=(args:string[],cwd=mirror)=>execFileSync("/usr/bin/git",["-c","user.name=Fixture","-c","user.email=fixture@example.invalid","-c","commit.gpgsign=false","-c","core.hooksPath=/dev/null",...args],{cwd,encoding:"utf8"}).trim();
  git(["init"]);await writeFile(join(mirror,"a.txt"),"first");git(["add","a.txt"]);git(["commit","-m","first"]);
  const baseSha=git(["rev-parse","HEAD"]);
  await writeFile(join(mirror,"a.txt"),"second");git(["commit","-am","second"]);
  const session={id,principal:{tenantId:"t",ownerId:"o",actorId:"a"},repository:"example/repo",baseSha,branch:branchFor(id),expiresAt:"2099-01-01T00:00:00.000Z"};
  const checkout=await prepareLocalCheckout(session,mirror,parent);
  assert.equal((await readFile(join(checkout.work,"a.txt"))).toString(),"first");
  assert.equal(git(["rev-parse","HEAD"],checkout.work),baseSha);
  assert.equal(git(["branch","--show-current"],checkout.work),session.branch);
  assert.equal(git(["remote"],checkout.work),"");
  await assert.rejects(prepareLocalCheckout({...session,baseSha:"0".repeat(40)},mirror,parent));
  assert.equal((await readdir(parent)).length,1);
 }finally{await rm(root,{recursive:true,force:true});}
});
