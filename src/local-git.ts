import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { isAbsolute } from "node:path";
import { sessionSchema,operationSchema } from "./contracts.js";
import type { GitOutcome } from "./git-boundary.js";
const exec=promisify(execFile);
// Development adapter: exclusive trusted checkout, no concurrent external writers.
// Only staged changes are included. No staging, remote publication or hooks.
export class LocalGit {
 private tail:Promise<unknown>=Promise.resolve();
 constructor(private readonly work:string,private readonly home:string){
  if(!isAbsolute(work)||!isAbsolute(home))throw Error("INVALID_PATH");
 }
 private serial<T>(fn:()=>Promise<T>):Promise<T>{
  const next=this.tail.then(fn);this.tail=next.catch(()=>{});return next;
 }
 private async git(args:string[]):Promise<Buffer>{
  const {stdout}=await exec("/usr/bin/git",["-c","core.hooksPath=/dev/null","-c","commit.gpgsign=false","-c","user.name=Agntia Sandbox","-c","user.email=sandbox@example.invalid",...args],{
   cwd:this.work,env:{PATH:"/usr/bin:/bin",HOME:this.home,XDG_CONFIG_HOME:this.home,GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",GIT_TERMINAL_PROMPT:"0",GIT_ALLOW_PROTOCOL:""},encoding:"buffer",timeout:60000,maxBuffer:8*1024*1024
  });
  return stdout;
 }
 private async revision(){return (await this.git(["rev-parse","HEAD"])).toString().trim();}
 private async branch(){return (await this.git(["symbolic-ref","--short","HEAD"])).toString().trim();}
 private async diff(){return this.git(["diff","--cached","--binary","--full-index","--no-ext-diff","--no-textconv","--no-color","--"]);}
 inspect(rawSession:unknown){
  const s=sessionSchema.parse(rawSession);
  return this.serial(async()=>{
   if(Date.parse(s.expiresAt)<=Date.now()||await this.branch()!==s.branch)throw Error("SCOPE_DENIED");
   const head=await this.revision(),diff=await this.diff();
   return {head,diff,diffSha256:createHash("sha256").update(diff).digest("hex")};
  });
 }
 commit(rawSession:unknown,rawOperation:unknown):Promise<GitOutcome>{
  const s=sessionSchema.parse(rawSession),op=operationSchema.parse(rawOperation);
  if(op.kind!=="commit"||op.sessionId!==s.id)throw Error("INVALID_COMMIT");
  return this.serial(async()=>{
   if(Date.parse(s.expiresAt)<=Date.now())throw Error("EXPIRED");
   try{
    if(await this.branch()!==s.branch||await this.revision()!==op.expectedHead)return {state:"conflict"};
    const diff=await this.diff();
    if(!diff.length||createHash("sha256").update(diff).digest("hex")!==op.expectedDiffSha256)return {state:"conflict"};
    if(Date.parse(s.expiresAt)<=Date.now())throw Error("EXPIRED");
    await this.git(["commit","--no-verify","-m",op.message]);
    const head=await this.revision();
    const parent=(await this.git(["rev-parse","HEAD^"])).toString().trim();
    if(parent!==op.expectedHead||await this.branch()!==s.branch)return {state:"outcome_unknown"};
    return {state:"confirmed",head};
   }catch{return {state:"outcome_unknown"};}
  });
 }
}
