import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp,rm,writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CheckpointStore } from "../src/checkpoint-store.js";
import { describeCheckpoint } from "../src/checkpoint.js";
import { branchFor } from "../src/contracts.js";
const id="71726c0e-14aa-4be9-9cd9-8b252d8e75cb";
const principal={tenantId:"t",ownerId:"o",actorId:"a"};
const session={id,principal,repository:"example/repo",baseSha:"a".repeat(40),branch:branchFor(id),expiresAt:"2099-01-01T00:00:00.000Z"};
test("checkpoint survives store reconstruction and rejects tampering",async()=>{
 const root=await mkdtemp(join(tmpdir(),"agnte-checkpoint-"));
 try{
  const diff=Buffer.from("diff"),artifact=Buffer.from("artifact");
  const c=describeCheckpoint({checkpointId:id,session,head:session.baseSha,createdAt:"2029-01-01T00:00:00.000Z"},diff,artifact);
  await new CheckpointStore(root).save(c,session,principal,diff,artifact);
  const reopened=new CheckpointStore(root);
  assert.deepEqual(await reopened.load(id,session,principal),{checkpoint:c,diff,artifact});
  await assert.rejects(reopened.load(id,session,{...principal,tenantId:"other"}),/SCOPE_DENIED/);
  await assert.rejects(reopened.save(c,session,principal,diff,artifact));
  await writeFile(join(root,id,"artifact"),"tampered");
  await assert.rejects(reopened.load(id,session,principal),/CHECKPOINT_INTEGRITY/);
 }finally{await rm(root,{recursive:true,force:true});}
});
