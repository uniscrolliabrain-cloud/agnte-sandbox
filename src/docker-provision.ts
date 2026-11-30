import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { dockerLaunchArgs,dockerLimitsSchema } from "./docker-spec.js";
import { sessionSchema } from "./contracts.js";
const exec=promisify(execFile);
const env={PATH:"/usr/bin:/bin",HOME:"/nonexistent",DOCKER_HOST:"unix:///var/run/docker.sock"};
async function docker(args:string[]){
 return (await exec("/usr/bin/docker",args,{env,timeout:60000,maxBuffer:262144})).stdout.trim();
}
export function verifyContainer(raw:unknown,id:string,sessionId:string,imageId:string,rawLimits:unknown):void{
 const limits=dockerLimitsSchema.parse(rawLimits);
 const c=raw as any,h=c?.HostConfig;
 if(c?.Id!==id||c?.Image!==imageId||c?.State?.Running!==true||
 c?.Config?.Labels?.["agnte.sandbox"]!==sessionId||c?.Config?.User!=="10001:10001"||
 h?.NetworkMode!=="none"||h?.ReadonlyRootfs!==true||h?.Privileged!==false||
 !Array.isArray(h?.CapDrop)||!h.CapDrop.includes("ALL")||(h.CapAdd?.length??0)!==0||
 !Array.isArray(h?.SecurityOpt)||!h.SecurityOpt.includes("no-new-privileges:true")||
 (h.Binds?.length??0)!==0||(h.Devices?.length??0)!==0||(h.DeviceRequests?.length??0)!==0||
 h.PidMode==="host"||h.IpcMode==="host"||h.UTSMode==="host"||
 h.Memory!==limits.memoryMiB*1048576||h.MemorySwap!==h.Memory||
 h.NanoCpus!==limits.cpus*1e9||h.PidsLimit!==limits.pids||
 !h.Tmpfs?.["/workspace"]||!h.Tmpfs?.["/tmp"]||
 !Array.isArray(c.Mounts)||c.Mounts.some((m:any)=>m.Type!=="tmpfs"))
 throw Error("DOCKER_POLICY_MISMATCH");
}
export async function provisionDocker(rawSession:unknown,image:string,limits:unknown){
 const s=sessionSchema.parse(rawSession);
 if(Date.parse(s.expiresAt)<=Date.now())throw Error("EXPIRED");
 const args=dockerLaunchArgs(s.id,image,limits);
 // Resolve only a preinstalled image; no implicit network pull.
 const imageId=await docker(["image","inspect","--format","{{.Id}}",image]);
 if(!/^sha256:[a-f0-9]{64}$/.test(imageId))throw Error("INVALID_IMAGE");
 let id:string|undefined;
 try{
  const result=await docker([args[0],"--pull","never",...args.slice(1)]);
  if(!/^[a-f0-9]{64}$/.test(result))throw Error("INVALID_CONTAINER");
  id=result;
  const inspected=JSON.parse(await docker(["inspect","--type","container",id]));
  verifyContainer(inspected[0],id,s.id,imageId,limits);
  if(Date.parse(s.expiresAt)<=Date.now())throw Error("EXPIRED");
  return id;
 }catch(error){
  if(id)await docker(["rm","--force",id]).catch(()=>{});
  // Ambiguous run or cleanup requires dedicated worker reconciliation.
  throw error;
 }
}
