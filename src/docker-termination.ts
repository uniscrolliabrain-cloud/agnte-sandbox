import {execFile} from "node:child_process";
import {promisify} from "node:util";
const exec=promisify(execFile);
const env={PATH:"/usr/bin:/bin",HOME:"/nonexistent",DOCKER_HOST:"unix:///var/run/docker.sock"};
// Only for a container ID already resolved by the trusted provisioning broker.
export async function terminateDockerContainer(id:string):Promise<boolean>{
 if(!/^[a-f0-9]{64}$/.test(id))throw Error("INVALID_CONTAINER");
 try{await exec("/usr/bin/docker",["rm","--force",id],{env,timeout:8000,maxBuffer:16384});}catch{/* absence must be independently checked */}
 try{
  const result=await exec("/usr/bin/docker",["ps","-aq","--no-trunc","--filter","id="+id],{env,timeout:8000,maxBuffer:16384});
  return result.stdout.trim()==="";
 }catch{return false;}
}
