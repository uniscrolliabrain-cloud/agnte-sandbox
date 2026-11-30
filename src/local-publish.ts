import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { isAbsolute } from "node:path";
import { realpath } from "node:fs/promises";
import { sessionSchema,operationSchema } from "./contracts.js";
import type { GitOutcome } from "./git-boundary.js";
const exec=promisify(execFile);
// Development broker: administrator-bound local bare repository only.
// Exclusive trusted checkout; no credentials or arbitrary remote URLs.
export async function publishLocal(rawSession:unknown,rawOperation:unknown,binding:Readonly<{repository:string;work:string;home:string;remote:string}>):Promise<GitOutcome>{
 const s=sessionSchema.parse(rawSession),op=operationSchema.parse(rawOperation);
 if(op.kind!=="push"||op.sessionId!==s.id||binding.repository!==s.repository)throw Error("SCOPE_DENIED");
 if(Date.parse(s.expiresAt)<=Date.now())throw Error("EXPIRED");
 if(![binding.work,binding.home,binding.remote].every(isAbsolute))throw Error("INVALID_PATH");
 const remote=await realpath(binding.remote);
 const git=async(args:string[],cwd=binding.work)=>(await exec("/usr/bin/git",["-c","core.hooksPath=/dev/null",...args],{cwd,env:{PATH:"/usr/bin:/bin",HOME:binding.home,GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",GIT_ALLOW_PROTOCOL:"file",GIT_TERMINAL_PROMPT:"0"},timeout:60000,maxBuffer:131072})).stdout.trim();
 const ref="refs/heads/"+s.branch;
 try{
  if(await git(["rev-parse","--is-bare-repository"],remote)!=="true")throw Error("INVALID_REMOTE");
  if(await git(["symbolic-ref","HEAD"])!==ref||await git(["rev-parse","HEAD"])!==op.expectedHead)return {state:"conflict"};
  const before=await git(["ls-remote","--refs","--",remote,ref]);
  if(before!== (op.expectedRemoteHead===null?"":op.expectedRemoteHead+"\t"+ref))return {state:"conflict"};
  if(Date.parse(s.expiresAt)<=Date.now())throw Error("EXPIRED");
  await git(["push","--porcelain","--no-verify","--force-with-lease="+ref+":"+(op.expectedRemoteHead??""),"--",remote,op.expectedHead+":"+ref]);
  const after=await git(["ls-remote","--refs","--",remote,ref]);
  return after===op.expectedHead+"\t"+ref?{state:"confirmed",head:op.expectedHead}:{state:"outcome_unknown"};
 }catch{return {state:"outcome_unknown"};}
}
