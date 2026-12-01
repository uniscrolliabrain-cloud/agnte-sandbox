import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,mkdir,writeFile,readFile,rm,chmod} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,dirname} from "node:path";
import {createHash} from "node:crypto";
import {captureWorkspace} from "./workspace-snapshot.js";
import {sessionSchema,operationSchema} from "./contracts.js";
const exec=promisify(execFile);
const hash=(b:Uint8Array|string)=>createHash("sha256").update(b).digest("hex");
const env={PATH:"/usr/bin:/bin",HOME:"/nonexistent",DOCKER_HOST:"unix:///var/run/docker.sock"};
// Dedicated trusted worker. Container must be freshly provisioned and verified,
// exclusively owned by this job, with no repository code running yet.
export async function transferWorkspace(rawSession:unknown,id:string,snapshot:Awaited<ReturnType<typeof captureWorkspace>>){
 const s=sessionSchema.parse(rawSession);
 if(!/^[a-f0-9]{64}$/.test(id)||snapshot.sessionId!==s.id||Date.parse(s.expiresAt)<=Date.now())throw Error("TRANSFER_DENIED");
 if(snapshot.files.length>10000)throw Error("TRANSFER_LIMIT");
 const root=await mkdtemp(join(tmpdir(),"agnte-transfer-"));
 const docker=async(args:string[])=>(await exec("/usr/bin/docker",args,{env,timeout:60000,maxBuffer:8388608})).stdout;
 try{
  let total=0;const seen=new Set<string>();
  for(const f of snapshot.files){
   operationSchema.parse({kind:"read",sessionId:s.id,operationId:s.id,path:f.path});
   if(seen.has(f.path)||f.path.split("/").some(p=>[".npmrc",".netrc",".ssh",".aws","node_modules"].includes(p.toLowerCase())))throw Error("TRANSFER_PATH_DENIED");
   seen.add(f.path);total+=f.bytes.length;
   if(f.bytes.length>4194304||total>67108864||hash(f.bytes)!==f.sha256)throw Error("TRANSFER_INTEGRITY");
   const path=join(root,f.path);await mkdir(dirname(path),{recursive:true,mode:0o755});
   await writeFile(path,f.bytes,{flag:"wx",mode:f.executable?0o755:0o644});
  }
  const manifest=snapshot.files.map(({path,sha256,executable})=>({path,sha256,executable}));
  if(hash(JSON.stringify(manifest))!==snapshot.workspaceDigest||snapshot.files.find(f=>f.path==="pnpm-lock.yaml")?.sha256!==snapshot.lockDigest)throw Error("TRANSFER_DIGEST");
  await chmod(root,0o755);
  await docker(["cp",root+"/.",id+":/workspace"]);
  // Read back every file using fixed argv, not repository scripts.
  for(const f of snapshot.files){
   const output=await docker(["exec","--user","10001:10001",id,"/usr/bin/sha256sum","--","/workspace/"+f.path]);
   if(output.slice(0,64)!==f.sha256)throw Error("TRANSFER_VERIFY_FAILED");
  }
  if(Date.parse(s.expiresAt)<=Date.now())throw Error("EXPIRED");
  return {sessionId:s.id,head:snapshot.head,workspaceDigest:snapshot.workspaceDigest,lockDigest:snapshot.lockDigest};
 }finally{await rm(root,{recursive:true,force:true});}
}
