import { operationSchema } from "./contracts.js";
import { fileDigest,MAX_FILE_BYTES,type AtomicWorkspaceFiles } from "./file-cas.js";
const id="71726c0e-14aa-4be9-9cd9-8b252d8e75cb";
function validatePath(path:string):void {
 operationSchema.parse({kind:"read",sessionId:id,operationId:id,path});
}
// Simulation adapter only: no host filesystem, symlinks, or external writers.
// One instance per session. Synchronous map mutation provides process-local CAS.
export class MemoryWorkspaceFiles implements AtomicWorkspaceFiles {
 private readonly files=new Map<string,Buffer>();
 constructor(initial:ReadonlyMap<string,Uint8Array>,private readonly maxTotalBytes=8*1024*1024){
  if(!Number.isSafeInteger(maxTotalBytes)||maxTotalBytes<1||maxTotalBytes>8*1024*1024)throw Error("INVALID_WORKSPACE_LIMIT");
  let total=0;
  for(const [path,bytes] of initial){
   validatePath(path);
   if(bytes.byteLength>MAX_FILE_BYTES)throw Error("FILE_LIMIT");
   total+=bytes.byteLength;
   if(total>maxTotalBytes||this.files.size>=4096)throw Error("WORKSPACE_LIMIT");
   this.files.set(path,Buffer.from(bytes));
  }
 }
 async readRegular(path:string,maxBytes:number):Promise<Uint8Array>{
  validatePath(path);
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>MAX_FILE_BYTES)throw Error("FILE_LIMIT");
  const bytes=this.files.get(path);
  if(!bytes)throw Error("FILE_NOT_FOUND");
  if(bytes.length>maxBytes)throw Error("FILE_LIMIT");
  return Buffer.from(bytes);
 }
 async compareAndReplace(path:string,expectedSha256:string,bytes:Uint8Array):Promise<"replaced"|"conflict">{
  validatePath(path);
  if(!/^[a-f0-9]{64}$/.test(expectedSha256)||bytes.byteLength>MAX_FILE_BYTES)throw Error("INVALID_REPLACEMENT");
  const prior=this.files.get(path);
  if(!prior||fileDigest(prior)!==expectedSha256)return "conflict";
  let total=bytes.byteLength-prior.length;
  for(const value of this.files.values())total+=value.length;
  if(total>this.maxTotalBytes)throw Error("WORKSPACE_LIMIT");
  this.files.set(path,Buffer.from(bytes));
  return "replaced";
 }
}
