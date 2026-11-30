import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyContainer } from "../src/docker-provision.js";
const id="a".repeat(64),image="sha256:"+"b".repeat(64),session="71726c0e-14aa-4be9-9cd9-8b252d8e75cb";
const limits={memoryMiB:256,cpus:1,pids:64,workspaceMiB:128};
function fixture(){return {Id:id,Image:image,State:{Running:true},Config:{Labels:{"agnte.sandbox":session},User:"10001:10001"},HostConfig:{NetworkMode:"none",ReadonlyRootfs:true,Privileged:false,CapDrop:["ALL"],CapAdd:[],SecurityOpt:["no-new-privileges:true"],Binds:[],Devices:[],DeviceRequests:[],PidMode:"",IpcMode:"private",UTSMode:"",Memory:268435456,MemorySwap:268435456,NanoCpus:1e9,PidsLimit:64,Tmpfs:{"/workspace":"rw","/tmp":"rw"}},Mounts:[]};}
test("matching container inspection is accepted",()=>verifyContainer(fixture(),id,session,image,limits));
test("network, privileges, host mounts and wrong image are rejected",()=>{
 for(const patch of [{NetworkMode:"host"},{Privileged:true},{Binds:["/host:/host"]},{CapAdd:["SYS_ADMIN"]},{PidMode:"host"},{Memory:0}]){
  const c=fixture();Object.assign(c.HostConfig,patch);
  assert.throws(()=>verifyContainer(c,id,session,image,limits),/DOCKER_POLICY_MISMATCH/);
 }
 assert.throws(()=>verifyContainer(fixture(),id,session,"sha256:"+"c".repeat(64),limits));
});
