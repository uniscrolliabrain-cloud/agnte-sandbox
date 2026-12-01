import {captureWorkspace} from "./workspace-snapshot.js";
import {transferWorkspace} from "./docker-workspace-transfer.js";
import {provisionDocker} from "./docker-provision.js";
import {DockerTestLauncher} from "./docker-test-launcher.js";
import {testSnapshotSchema,type TestWorkspaceBroker} from "./isolated-test-job.js";
import {terminateDockerContainer} from "./docker-termination.js";
// Dedicated worker, exclusive checkout and preinstalled pinned image.
// Dependency provisioning remains an explicit prerequisite.
export function dockerTestBroker(work:string,home:string,image:string,limits:unknown):TestWorkspaceBroker{
 return {async prepare(session,expected,signal){
  const snapshot=await captureWorkspace(session,work,home);
  const observed=testSnapshotSchema.parse({sessionId:snapshot.sessionId,head:snapshot.head,workspaceDigest:snapshot.workspaceDigest,lockDigest:snapshot.lockDigest,image});
  if(JSON.stringify(observed)!==JSON.stringify(expected)||signal?.aborted)throw Error("SNAPSHOT_MISMATCH");
  const id=await provisionDocker(session,image,limits);
  let cleanup:Promise<boolean>|undefined;
  const dispose=()=>cleanup??=terminateDockerContainer(id);
  try{
   if(signal?.aborted)throw Error("CANCELLED");
   await transferWorkspace(session,id,snapshot);
   if(signal?.aborted)throw Error("CANCELLED");
   return {observed,launcher:new DockerTestLauncher(session,id),dispose};
  }catch(error){if(!await dispose())throw Error("CONTAINER_RECONCILIATION_REQUIRED");throw error;}
 }};
}
