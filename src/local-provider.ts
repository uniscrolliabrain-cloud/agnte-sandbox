import { join } from "node:path";
import { rm } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { sessionSchema,operationSchema,type Session,type Operation,type SandboxProvider,type ProviderResult } from "./contracts.js";
import { prepareLocalCheckout } from "./local-checkout.js";
import { LocalEdit } from "./local-edit.js";
import { LocalGit } from "./local-git.js";
import { publishLocal } from "./local-publish.js";
import { OutputBudget } from "./execution-budget.js";
import {captureWorkspace} from "./workspace-snapshot.js";
import {dockerWorkspaceBroker} from "./docker-workspace-broker.js";
import {runIsolatedTestJob} from "./isolated-test-job.js";
import {CheckpointStore} from "./checkpoint-store.js";
import {describeCheckpoint} from "./checkpoint.js";
import {uuid} from "./contracts.js";
const exec=promisify(execFile);
type TestBinding={image:string;stagingRoot:string;limits:unknown};
type Binding={mirror:string;parent:string;remote?:string;test?:TestBinding;checkpointRoot?:string};
type Entry={session:Session;root:string;work:string;home:string;edit:LocalEdit;git:LocalGit;remote?:string;test?:TestBinding;checkpointRoot?:string};
function result(value:unknown,exitCode=0):ProviderResult{
 const budget=new OutputBudget();budget.append(Buffer.from(JSON.stringify(value)));
 return {exitCode,...budget.snapshot()};
}
// Trusted local development only. Coordinator provides exclusive dispatch.
// Testing requires an explicitly configured dedicated Docker worker binding.
export class LocalProvider implements SandboxProvider{
 private entries=new Map<string,Entry>();
 constructor(private readonly resolveBinding:(repository:string)=>Binding|undefined){}
 async prepare(raw:Readonly<Session>){
  const s=sessionSchema.parse(raw),binding=this.resolveBinding(s.repository);
  if(!binding||this.entries.has(s.id))throw Error("BINDING_DENIED");
  const c=await prepareLocalCheckout(s,binding.mirror,binding.parent),home=join(c.root,"home");
  this.entries.set(s.id,{session:s,root:c.root,work:c.work,home,edit:new LocalEdit(c.work,home),git:new LocalGit(c.work,home),remote:binding.remote,test:binding.test,checkpointRoot:binding.checkpointRoot});
  return s.id;
 }
 async execute(id:string,raw:Readonly<Session>,input:Readonly<Operation>):Promise<ProviderResult>{
  const s=sessionSchema.parse(raw),op=operationSchema.parse(input),e=this.entries.get(id);
  if(!e||JSON.stringify(e.session)!==JSON.stringify(s)||op.sessionId!==s.id||Date.parse(s.expiresAt)<=Date.now())throw Error("SCOPE_DENIED");
  switch(op.kind){
   case "replace":{const r=await e.edit.editAndStage(s,op);if(r.state==="outcome_unknown")throw Error("EDIT_UNKNOWN");return result(r,r.state==="conflict"?1:0);}
   case "commit":{const r=await e.git.commit(s,op);if(r.state==="outcome_unknown")throw Error("COMMIT_UNKNOWN");return result(r,r.state==="conflict"?1:0);}
   case "push":{if(!e.remote)return result({state:"unsupported"},1);const r=await publishLocal(s,op,{repository:s.repository,work:e.work,home:e.home,remote:e.remote});if(r.state==="outcome_unknown")throw Error("PUSH_UNKNOWN");return result(r,r.state==="conflict"?1:0);}
   case "diff":{const r=await e.git.inspect(s);return result({head:r.head,diffSha256:r.diffSha256,diff:r.diff.toString("utf8")});}
   case "status":{const r=await e.git.inspect(s);return result({head:r.head,stagedBytes:r.diff.length,diffSha256:r.diffSha256});}
   case "read":return result(await e.edit.readRevision(s,op));
   case "test":{
    if(!e.test)return result({state:"unsupported"},1);
    const snapshot=await captureWorkspace(s,e.work,e.home);
    const expected={sessionId:s.id,head:snapshot.head,workspaceDigest:snapshot.workspaceDigest,lockDigest:snapshot.lockDigest,image:e.test.image};
    const job=await runIsolatedTestJob(dockerWorkspaceBroker(snapshot,e.test.stagingRoot,e.test.limits),s,op,expected);
    if(job.outcome.state==="outcome_unknown")throw Error("TEST_UNKNOWN");
    if(job.outcome.state==="terminated")return result(job,1);
    return result(job,job.outcome.result.exitCode);
   }
  }
 }
 // Host must reserve the session exclusively and authorize checkpoint creation.
 async checkpoint(id:string,raw:unknown,rawCheckpointId:unknown){
  const s=sessionSchema.parse(raw),checkpointId=uuid.parse(rawCheckpointId),e=this.entries.get(id);
  if(!e||!e.checkpointRoot||JSON.stringify(e.session)!==JSON.stringify(s)||Date.parse(s.expiresAt)<=Date.now())throw Error("CHECKPOINT_DENIED");
  const before=await e.git.inspect(s);
  const snapshot=await captureWorkspace(s,e.work,e.home);
  const after=await e.git.inspect(s);
  if(before.head!==snapshot.head||after.head!==before.head||after.diffSha256!==before.diffSha256)throw Error("CHECKPOINT_CHANGED");
  const artifact=Buffer.from(JSON.stringify({version:1,head:snapshot.head,workspaceDigest:snapshot.workspaceDigest,lockDigest:snapshot.lockDigest,files:snapshot.files.map(f=>({path:f.path,sha256:f.sha256,executable:f.executable,content:f.bytes.toString("base64")}))}));
  const manifest=describeCheckpoint({checkpointId,session:s,head:before.head,createdAt:new Date().toISOString()},before.diff,artifact);
  const store=new CheckpointStore(e.checkpointRoot);
  await store.save(manifest,s,s.principal,before.diff,artifact);
  return (await store.load(checkpointId,s,s.principal)).checkpoint;
 }
 async destroy(id:string){const e=this.entries.get(id);if(!e)throw Error("UNKNOWN_SESSION");await rm(e.root,{recursive:true,force:true});this.entries.delete(id);}
}
