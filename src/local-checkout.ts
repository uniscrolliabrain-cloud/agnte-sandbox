import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, realpath, rm } from "node:fs/promises";
import { join,isAbsolute } from "node:path";
import { sessionSchema } from "./contracts.js";
const exec=promisify(execFile);
// Development only: trusted, administrator-selected local mirror and private
// parent directory. Never expose this adapter to untrusted mirror paths.
export async function prepareLocalCheckout(rawSession:unknown,mirror:string,parent:string){
 const session=sessionSchema.parse(rawSession);
 if(Date.parse(session.expiresAt)<=Date.now())throw Error("EXPIRED");
 if(!isAbsolute(mirror)||!isAbsolute(parent))throw Error("INVALID_LOCAL_PATH");
 const source=await realpath(mirror);
 const root=await mkdtemp(join(await realpath(parent),"checkout-"));
 const home=join(root,"home"),work=join(root,"work");
 try{
  await mkdir(home,{mode:0o700});
  const env={PATH:"/usr/bin:/bin",HOME:home,XDG_CONFIG_HOME:home,GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",GIT_TERMINAL_PROMPT:"0",GIT_ALLOW_PROTOCOL:"file",GIT_LFS_SKIP_SMUDGE:"1"};
  const git=async(args:string[],cwd=root)=>(await exec("/usr/bin/git",["-c","core.hooksPath=/dev/null","-c","protocol.file.allow=always",...args],{cwd,env,timeout:60000,maxBuffer:131072})).stdout.trim();
  await git(["clone","--no-local","--no-checkout","--no-tags","--",source,work]);
  await git(["remote","remove","origin"],work);
  const resolved=await git(["rev-parse","--verify",session.baseSha+"^{commit}"],work);
  if(resolved!==session.baseSha)throw Error("BASE_MISMATCH");
  await git(["checkout","--no-recurse-submodules","-b",session.branch,session.baseSha],work);
  if(await git(["rev-parse","HEAD"],work)!==session.baseSha)throw Error("HEAD_MISMATCH");
  return {root,work,head:session.baseSha,branch:session.branch};
 }catch(error){await rm(root,{recursive:true,force:true});throw error;}
}
