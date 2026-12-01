import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {lstat,realpath,readFile} from "node:fs/promises";
import {join,isAbsolute} from "node:path";
import {createHash} from "node:crypto";
import {sessionSchema,operationSchema} from "./contracts.js";
const exec=promisify(execFile);
const hash=(b:Uint8Array|string)=>createHash("sha256").update(b).digest("hex");
// Trusted exclusive checkout only; no external writers or concurrent edits.
export async function captureWorkspace(raw:unknown,work:string,home:string){
 const s=sessionSchema.parse(raw);
 if(!isAbsolute(work)||!isAbsolute(home)||Date.parse(s.expiresAt)<=Date.now())throw Error("SNAPSHOT_DENIED");
 const root=await realpath(work);
 const git=async(args:string[])=>(await exec("/usr/bin/git",["--literal-pathspecs","-c","core.hooksPath=/dev/null",...args],{cwd:root,env:{PATH:"/usr/bin:/bin",HOME:home,GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",GIT_ALLOW_PROTOCOL:"",GIT_TERMINAL_PROMPT:"0"},timeout:30000,maxBuffer:1048576})).stdout;
 if((await git(["symbolic-ref","--short","HEAD"])).trim()!==s.branch)throw Error("SCOPE_DENIED");
 const head=(await git(["rev-parse","HEAD"])).trim();
 const paths=(await git(["ls-files","-z"])).split("\0").filter(Boolean).sort();
 if(paths.length>10000||new Set(paths).size!==paths.length)throw Error("SNAPSHOT_LIMIT");
 const files:{path:string;bytes:Buffer;sha256:string;executable:boolean}[]=[];
 let total=0;
 for(const path of paths){
  operationSchema.parse({kind:"read",sessionId:s.id,operationId:s.id,path});
  if(path.split("/").some(p=>[".npmrc",".netrc",".ssh",".aws","node_modules"].includes(p.toLowerCase())))throw Error("SNAPSHOT_PROTECTED_PATH");
  let target=root;
  for(const part of path.split("/")){target=join(target,part);if((await lstat(target)).isSymbolicLink())throw Error("SYMLINK_DENIED");}
  const st=await lstat(target);
  if(!st.isFile()||st.nlink!==1||st.size>4194304||total+st.size>67108864)throw Error("SNAPSHOT_LIMIT");
  const bytes=await readFile(target);total+=bytes.length;
  if(bytes.length!==st.size||total>67108864)throw Error("SNAPSHOT_CHANGED");
  files.push({path,bytes,sha256:hash(bytes),executable:Boolean(st.mode&0o111)});
 }
 if((await git(["rev-parse","HEAD"])).trim()!==head||Date.parse(s.expiresAt)<=Date.now())throw Error("SNAPSHOT_CHANGED");
 const lock=files.find(f=>f.path==="pnpm-lock.yaml");if(!lock)throw Error("LOCKFILE_REQUIRED");
 return {sessionId:s.id,head,workspaceDigest:hash(JSON.stringify(files.map(({path,sha256,executable})=>({path,sha256,executable})))),lockDigest:lock.sha256,files};
}
