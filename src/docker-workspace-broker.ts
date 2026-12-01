import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {createHash} from "node:crypto";
import {provisionDocker} from "./docker-provision.js";
import {DockerTestLauncher} from "./docker-test-launcher.js";
import {materializeSnapshot} from "./snapshot-materialize.js";
import type {captureWorkspace} from "./workspace-snapshot.js";
import type {TestWorkspaceBroker} from "./isolated-test-job.js";
const exec=promisify(execFile);
const env={PATH:"/usr/bin:/bin",HOME:"/nonexistent",DOCKER_HOST:"unix:///var/run/docker.sock"};
type Snapshot=Awaited<ReturnType<typeof captureWorkspace>>;
// Dedicated trusted worker; image must contain node, pnpm and an offline dependency store.
// No host bind mounts or network access. Never expose this broker as an HTTP endpoint.
export function dockerWorkspaceBroker(snapshot:Snapshot,stagingRoot:string,limits:unknown):TestWorkspaceBroker{
 return {async prepare(session,expected,signal){
  if(signal?.aborted||snapshot.sessionId!==session.id||snapshot.head!==expected.head||snapshot.workspaceDigest!==expected.workspaceDigest||snapshot.lockDigest!==expected.lockDigest)throw Error("SNAPSHOT_MISMATCH");
  const staged=await materializeSnapshot(session,snapshot,stagingRoot);
  let id:string|undefined;
  const docker=async(args:string[],timeout=60000)=>(await exec("/usr/bin/docker",args,{env,timeout,maxBuffer:1048576})).stdout;
  try{
   id=await provisionDocker(session,expected.image,limits);
   if(signal?.aborted)throw Error("CANCELLED");
   await docker(["cp",staged.root+"/.",id+":/workspace"]);
   // docker cp creates root-owned files. Only this fixed setup command runs as root.
   await docker(["exec","--user","0:0",id,"chown","-R","10001:10001","/workspace"]);
   const manifestScript="const fs=require('node:fs'),p=require('node:path'),c=require('node:crypto');const out=[];function walk(d,r){for(const n of fs.readdirSync(d)){const a=p.join(d,n),b=r?r+'/'+n:n,s=fs.lstatSync(a);if(s.isDirectory())walk(a,b);else{if(!s.isFile()||s.nlink!==1)throw Error('invalid');out.push({path:b,sha256:c.createHash('sha256').update(fs.readFileSync(a)).digest('hex'),executable:!!(s.mode&73)});}}}walk('/workspace','');out.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);process.stdout.write(JSON.stringify(out));";
   const manifest=JSON.parse(await docker(["exec","--user","10001:10001",id,"node","-e",manifestScript]));
   const digest=createHash("sha256").update(JSON.stringify(manifest)).digest("hex");
   if(digest!==expected.workspaceDigest)throw Error("TRANSFER_DIGEST_MISMATCH");
   if(signal?.aborted||Date.parse(session.expiresAt)<=Date.now())throw Error("EXPIRED");
   // Fixed offline installation, no lifecycle scripts or network. The pinned image
   // must supply the admitted pnpm version and pre-populated read-only store.
   await docker(["exec","--user","10001:10001","--workdir","/workspace",id,"pnpm","install","--offline","--frozen-lockfile","--ignore-scripts","--store-dir","/opt/pnpm-store"],120000);
   const lock=await docker(["exec","--user","10001:10001",id,"node","-e","process.stdout.write(require('node:crypto').createHash('sha256').update(require('node:fs').readFileSync('/workspace/pnpm-lock.yaml')).digest('hex'))"]);
   if(lock!==expected.lockDigest||signal?.aborted||Date.parse(session.expiresAt)<=Date.now())throw Error("DEPENDENCY_SETUP_INVALID");
   const container=id;
   return {observed:{...expected,workspaceDigest:digest},launcher:new DockerTestLauncher(session,container),dispose:async()=>{
    try{await docker(["rm","--force",container],8000);return true;}catch{
     try{const ids=await docker(["ps","-aq","--no-trunc","--filter","id="+container],8000);return !ids.trim();}catch{return false;}
    }
   }};
  }catch(error){if(id)await docker(["rm","--force",id],8000).catch(()=>{});throw error;}
  finally{await staged.dispose();}
 }};
}
