import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp,rm,symlink,writeFile,readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrivateFileStore } from "../src/private-file-store.js";
import { fileDigest } from "../src/file-cas.js";
test("private store persists bytes and serializes CAS",async()=>{
 const root=await mkdtemp(join(tmpdir(),"agnte-"));
 try{
  const dir=join(root,"store"),store=await PrivateFileStore.create(dir);
  await store.seed("src/a.ts",Buffer.from("old"));
  const sha=fileDigest(Buffer.from("old"));
  assert.deepEqual(await Promise.all([store.compareAndReplace("src/a.ts",sha,Buffer.from("new")),store.compareAndReplace("src/a.ts",sha,Buffer.from("stale"))]),["replaced","conflict"]);
  assert.equal((await readFile(join(dir,fileDigest(Buffer.from("src/a.ts"))))).toString(),"new");
  await assert.rejects(store.readRegular("../outside",100));
 }finally{await rm(root,{recursive:true,force:true});}
});
test("symlink entries are rejected",async()=>{
 const root=await mkdtemp(join(tmpdir(),"agnte-"));
 try{
  const dir=join(root,"store"),store=await PrivateFileStore.create(dir);
  const outside=join(root,"outside");await writeFile(outside,"secret");
  await symlink(outside,join(dir,fileDigest(Buffer.from("a.ts"))));
  await assert.rejects(store.readRegular("a.ts",100));
  await assert.rejects(store.compareAndReplace("a.ts",fileDigest(Buffer.from("secret")),Buffer.from("changed")));
  assert.equal((await readFile(outside)).toString(),"secret");
 }finally{await rm(root,{recursive:true,force:true});}
});
