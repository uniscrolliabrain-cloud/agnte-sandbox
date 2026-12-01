import { lstat,realpath,readFile,writeFile,rename,unlink } from "node:fs/promises";
import { join,isAbsolute } from "node:path";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { sessionSchema,operationSchema } from "./contracts.js";
import { fileDigest,MAX_FILE_BYTES } from "./file-cas.js";
const exec=promisify(execFile);
// Development only: exclusive trusted checkout, no concurrent external writers.
// A failed staging step after replacement is uncertain, not a clean rejection.
export class LocalEdit {
 private tail:Promise<unknown>=Promise.resolve();
 constructor(private readonly work:string,private readonly home:string){
  if(!isAbsolute(work)||!isAbsolute(home))throw Error("INVALID_PATH");
 }
 readRevision(rawSession:unknown,rawOperation:unknown){
  const s=sessionSchema.parse(rawSession),op=operationSchema.parse(rawOperation);
  if(op.kind!=="read"||op.sessionId!==s.id)throw Error("INVALID_READ");
  const next=this.tail.then(async()=>{
   if(Date.parse(s.expiresAt)<=Date.now())throw Error("EXPIRED");
   const root=await realpath(this.work);
   const git=async(args:string[])=>(await exec("/usr/bin/git",["--literal-pathspecs","-c","core.hooksPath=/dev/null",...args],{cwd:root,env:{PATH:"/usr/bin:/bin",HOME:this.home,GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",GIT_ALLOW_PROTOCOL:"",GIT_TERMINAL_PROMPT:"0"},timeout:60000,maxBuffer:131072})).stdout.trim();
   if(await git(["symbolic-ref","--short","HEAD"])!==s.branch)throw Error("SCOPE_DENIED");
   let target=root;
   for(const part of op.path.split("/")){
    target=join(target,part);
    if((await lstat(target)).isSymbolicLink())throw Error("SYMLINK_DENIED");
   }
   const st=await lstat(target);
   if(!st.isFile()||st.nlink!==1||st.size>65536)throw Error("INVALID_FILE");
   await git(["ls-files","--error-unmatch","--",op.path]);
   const bytes=await readFile(target);
   if(bytes.length>65536)throw Error("FILE_LIMIT");
   const text=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes);
   const result={state:"read",text,sha256:fileDigest(bytes)};
   if(Buffer.byteLength(JSON.stringify(result))>131072)throw Error("OUTPUT_LIMIT");
   if(Date.parse(s.expiresAt)<=Date.now())throw Error("EXPIRED");
   return result;
  });
  this.tail=next.catch(()=>{});return next;
 }
 editAndStage(rawSession:unknown,rawOperation:unknown){
  const s=sessionSchema.parse(rawSession),op=operationSchema.parse(rawOperation);
  if(op.kind!=="replace"||op.sessionId!==s.id)throw Error("INVALID_EDIT");
  const next=this.tail.then(async()=>{
   if(Date.parse(s.expiresAt)<=Date.now())throw Error("EXPIRED");
   const bytes=Buffer.from(op.text,"utf8");
   if(bytes.length>MAX_FILE_BYTES||bytes.toString("utf8")!==op.text)throw Error("INVALID_TEXT");
   const root=await realpath(this.work);
   const git=async(args:string[])=>(await exec("/usr/bin/git",["--literal-pathspecs","-c","core.hooksPath=/dev/null",...args],{cwd:root,env:{PATH:"/usr/bin:/bin",HOME:this.home,GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",GIT_ALLOW_PROTOCOL:"",GIT_TERMINAL_PROMPT:"0"},timeout:60000,maxBuffer:131072})).stdout.trim();
   if(await git(["symbolic-ref","--short","HEAD"])!==s.branch)throw Error("SCOPE_DENIED");
   let target=root;
   for(const part of op.path.split("/")){
    target=join(target,part);
    const st=await lstat(target);
    if(st.isSymbolicLink())throw Error("SYMLINK_DENIED");
   }
   const st=await lstat(target);
   if(!st.isFile()||st.nlink!==1||st.size>MAX_FILE_BYTES)throw Error("INVALID_FILE");
   await git(["ls-files","--error-unmatch","--",op.path]);
   const old=await readFile(target);
   if(fileDigest(old)!==op.expectedSha256)return {state:"conflict"} as const;
   if(Date.parse(s.expiresAt)<=Date.now())throw Error("EXPIRED");
   const temp=target+".agnte-"+randomUUID();
   try{
    await writeFile(temp,bytes,{flag:"wx",mode:st.mode&0o777});
    await rename(temp,target);
    await git(["add","--",op.path]);
    return {state:"staged",sha256:fileDigest(bytes)} as const;
   }catch{return {state:"outcome_unknown"} as const;}
   finally{await unlink(temp).catch(()=>{});}
  });
  this.tail=next.catch(()=>{});return next;
 }
}
