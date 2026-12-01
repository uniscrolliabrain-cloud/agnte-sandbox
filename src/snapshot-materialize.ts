import {mkdir,open,readFile,lstat,rm} from "node:fs/promises";
import {join,isAbsolute} from "node:path";
import {createHash,randomUUID} from "node:crypto";
import {operationSchema,sessionSchema} from "./contracts.js";
import type {captureWorkspace} from "./workspace-snapshot.js";
type Snapshot=Awaited<ReturnType<typeof captureWorkspace>>;
const hash=(b:Uint8Array|string)=>createHash("sha256").update(b).digest("hex");
// Private staging root owned exclusively by the dedicated worker.
// No Docker mounts, credentials or dependency installation are performed here.
export async function materializeSnapshot(rawSession:unknown,snapshot:Snapshot,parent:string){
 const s=sessionSchema.parse(rawSession);
 if(!isAbsolute(parent)||snapshot.sessionId!==s.id||Date.parse(s.expiresAt)<=Date.now())throw Error("SNAPSHOT_DENIED");
 const st=await lstat(parent);
 if(!st.isDirectory()||st.isSymbolicLink()||(st.mode&0o077)!==0)throw Error("STAGING_ROOT_DENIED");
 if(snapshot.files.length>10000||!(/^[a-f0-9]{40}$/).test(snapshot.head))throw Error("SNAPSHOT_LIMIT");
 const files=snapshot.files.map(f=>({...f,bytes:Buffer.from(f.bytes)}));
 let total=0;const seen=new Set<string>();
 for(const f of files){
  operationSchema.parse({kind:"read",sessionId:s.id,operationId:s.id,path:f.path});
  if(f.path.split("/").some(p=>[".npmrc",".netrc",".ssh",".aws","node_modules"].includes(p.toLowerCase())))throw Error("PROTECTED_PATH");
  total+=f.bytes.length;
  if(seen.has(f.path)||f.bytes.length>4194304||total>67108864||hash(f.bytes)!==f.sha256||typeof f.executable!=="boolean")throw Error("SNAPSHOT_INVALID");
  seen.add(f.path);
 }
 const manifest=files.map(({path,sha256,executable})=>({path,sha256,executable}));
 if(hash(JSON.stringify(manifest))!==snapshot.workspaceDigest||files.find(f=>f.path==="pnpm-lock.yaml")?.sha256!==snapshot.lockDigest||!seen.has("pnpm-lock.yaml"))throw Error("SNAPSHOT_DIGEST_MISMATCH");
 const root=join(parent,"snapshot-"+randomUUID());
 await mkdir(root,{mode:0o700});
 try{
  for(const f of files){
   const parts=f.path.split("/");let dir=root;
   for(const part of parts.slice(0,-1)){dir=join(dir,part);await mkdir(dir,{mode:0o700,recursive:true});}
   const target=join(dir,parts[parts.length-1]);
   const fd=await open(target,"wx",f.executable?0o700:0o600);
   try{await fd.writeFile(f.bytes);await fd.sync();}finally{await fd.close();}
   if(hash(await readFile(target))!==f.sha256)throw Error("STAGING_DIGEST_MISMATCH");
  }
  if(Date.parse(s.expiresAt)<=Date.now())throw Error("EXPIRED");
  return {root,workspaceDigest:snapshot.workspaceDigest,dispose:()=>rm(root,{recursive:true,force:true})};
 }catch(error){await rm(root,{recursive:true,force:true});throw error;}
}
