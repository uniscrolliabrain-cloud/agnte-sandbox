import { spawn,execFile } from "node:child_process";
import { promisify } from "node:util";
import { dockerLaunchArgs } from "./docker-spec.js";
import { OutputBudget } from "./execution-budget.js";
import { sessionSchema,type Session } from "./contracts.js";
import { testInvocation,type TestInvocation,type IsolatedTestLauncher } from "./test-execution.js";
import type { IsolatedProcess,ProcessExit } from "./process-boundary.js";
const exec=promisify(execFile);
// Dedicated Linux worker only. Container must be freshly provisioned and populated
// by a trusted broker before start. Never mount the Docker socket inside it.
export class DockerTestLauncher implements IsolatedTestLauncher {
 private used=false;
 constructor(private readonly bound:Session,private readonly containerId:string){
  sessionSchema.parse(bound);
  if(!/^[a-f0-9]{64}$/.test(containerId))throw Error("INVALID_CONTAINER");
 }
 static launchArgs(session:Session,image:string,limits:unknown){
  return dockerLaunchArgs(sessionSchema.parse(session).id,image,limits);
 }
 async start(raw:Readonly<Session>,invocation:Readonly<TestInvocation>,signal?:AbortSignal):Promise<IsolatedProcess>{
  const s=sessionSchema.parse(raw);
  if(JSON.stringify(s)!==JSON.stringify(sessionSchema.parse(this.bound))||Date.parse(s.expiresAt)<=Date.now())throw Error("SCOPE_DENIED");
  if(this.used||signal?.aborted)throw Error("DISPATCH_DENIED");
  const valid=(["unit","typecheck","build"] as const).some(p=>JSON.stringify(testInvocation(p))===JSON.stringify(invocation));
  if(!valid)throw Error("INVALID_PROFILE");
  this.used=true;
  const env={PATH:"/usr/bin:/bin",HOME:"/nonexistent",DOCKER_HOST:"unix:///var/run/docker.sock"};
  const budget=new OutputBudget();
  const child=spawn("/usr/bin/docker",["exec","--user","10001:10001","--workdir","/workspace",this.containerId,"pnpm",...invocation.args],{env,stdio:["ignore","pipe","pipe"]});
  child.stdout.on("data",chunk=>budget.append(chunk));
  child.stderr.on("data",chunk=>budget.append(chunk));
  let cleanup:Promise<boolean>|undefined;
  const terminate=()=>cleanup??=(async()=>{
   try{
    await exec("/usr/bin/docker",["rm","--force",this.containerId],{env,timeout:8000,maxBuffer:16384});
    return true;
   }catch{return false;}
  })();
  const completion=new Promise<ProcessExit>((resolve,reject)=>{
   child.once("error",reject);
   child.once("close",async(code)=>{
    // Even a successful docker exec may leave background descendants.
    if(!await terminate()||code===null||code===125||code===126||code===127){reject(Error("DOCKER_OUTCOME_UNKNOWN"));return;}
    resolve({exitCode:code,...budget.snapshot()});
   });
  });
  return {completion,terminate};
 }
}
