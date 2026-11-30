import { mkdir,open,rename,rm,lstat,readFile } from "node:fs/promises";
import { join,isAbsolute } from "node:path";
import { randomUUID } from "node:crypto";
import { checkpointSchema,verifyCheckpoint,MAX_CHECKPOINT_BYTES } from "./checkpoint.js";
import { sessionSchema,principalSchema,uuid } from "./contracts.js";
// Trusted private root, single writer, no untrusted filesystem access.
// Host must authenticate manifests and enforce retention and authorization.
export class CheckpointStore {
 constructor(private readonly root:string){
  if(!isAbsolute(root))throw Error("INVALID_ROOT");
 }
 private async rootCheck(){
  const s=await lstat(this.root);
  if(!s.isDirectory()||s.isSymbolicLink()||(s.mode&0o077)!==0)throw Error("INVALID_ROOT");
 }
 async save(raw:unknown,session:unknown,principal:unknown,diff:Uint8Array,artifact:Uint8Array){
  const d=Buffer.from(diff),a=Buffer.from(artifact);
  const c=verifyCheckpoint(raw,session,principal,d,a);
  await this.rootCheck();
  const target=join(this.root,c.checkpointId),temp=join(this.root,"tmp-"+randomUUID());
  await mkdir(temp,{mode:0o700});
  try{
   for(const [name,bytes] of [["manifest.json",Buffer.from(JSON.stringify(c))],["diff",d],["artifact",a]] as const){
    const f=await open(join(temp,name),"wx",0o600);
    try{await f.writeFile(bytes);await f.sync();}finally{await f.close();}
   }
   const dir=await open(temp,"r");try{await dir.sync();}finally{await dir.close();}
   await rename(temp,target);
   const parent=await open(this.root,"r");try{await parent.sync();}finally{await parent.close();}
   return c;
  }finally{await rm(temp,{recursive:true,force:true});}
 }
 async load(id:string,rawSession:unknown,rawPrincipal:unknown){
  const s=sessionSchema.parse(rawSession),p=principalSchema.parse(rawPrincipal);
  await this.rootCheck();
  const dir=join(this.root,uuid.parse(id));
  const st=await lstat(dir);if(!st.isDirectory()||st.isSymbolicLink())throw Error("INVALID_CHECKPOINT");
  const read=async(name:string,max:number)=>{
   const path=join(dir,name),stat=await lstat(path);
   if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>max)throw Error("CHECKPOINT_LIMIT");
   return readFile(path);
  };
  const c=checkpointSchema.parse(JSON.parse((await read("manifest.json",16384)).toString("utf8")));
  if(c.checkpointId!==id)throw Error("CHECKPOINT_ID_MISMATCH");
  const diff=await read("diff",MAX_CHECKPOINT_BYTES),artifact=await read("artifact",MAX_CHECKPOINT_BYTES);
  return {checkpoint:verifyCheckpoint(c,s,p,diff,artifact),diff,artifact};
 }
}
