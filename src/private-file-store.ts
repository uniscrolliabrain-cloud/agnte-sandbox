import { mkdir,open,rename,unlink,lstat,realpath } from "node:fs/promises";
import { constants } from "node:fs";
import { join,isAbsolute } from "node:path";
import { randomUUID } from "node:crypto";
import { fileDigest,MAX_FILE_BYTES,type AtomicWorkspaceFiles } from "./file-cas.js";
import { operationSchema } from "./contracts.js";
const id="71726c0e-14aa-4be9-9cd9-8b252d8e75cb";
// Trusted private directory, exclusively owned by one adapter instance.
// NOT safe for a checkout concurrently writable by untrusted processes.
// Logical paths are mapped to flat hashed filenames, never traversed.
export class PrivateFileStore implements AtomicWorkspaceFiles {
 private tail:Promise<unknown>=Promise.resolve();
 private constructor(private readonly root:string){}
 static async create(root:string):Promise<PrivateFileStore>{
  if(!isAbsolute(root))throw Error("INVALID_ROOT");
  await mkdir(root,{mode:0o700});
  const stat=await lstat(root);
  if(!stat.isDirectory()||stat.isSymbolicLink()||(stat.mode&0o077)!==0)throw Error("INVALID_ROOT");
  return new PrivateFileStore(await realpath(root));
 }
 private target(path:string):string{
  operationSchema.parse({kind:"read",sessionId:id,operationId:id,path});
  return join(this.root,fileDigest(Buffer.from(path)));
 }
 private serial<T>(fn:()=>Promise<T>):Promise<T>{
  const next=this.tail.then(fn);
  this.tail=next.catch(()=>{});
  return next;
 }
 private async read(path:string,max:number):Promise<Buffer>{
  if(!Number.isSafeInteger(max)||max<1||max>MAX_FILE_BYTES)throw Error("FILE_LIMIT");
  const f=await open(this.target(path),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
   const stat=await f.stat();
   if(!stat.isFile()||stat.nlink!==1||stat.size>max)throw Error("INVALID_FILE");
   const bytes=Buffer.alloc(max+1);
   let offset=0;
   while(offset<bytes.length){
    const {bytesRead}=await f.read(bytes,offset,bytes.length-offset,null);
    if(!bytesRead)break;
    offset+=bytesRead;
   }
   if(offset>max)throw Error("FILE_LIMIT");
   return bytes.subarray(0,offset);
  }finally{await f.close();}
 }
 async seed(path:string,bytes:Uint8Array):Promise<void>{
  if(bytes.byteLength>MAX_FILE_BYTES)throw Error("FILE_LIMIT");
  const copy=Buffer.from(bytes);
  return this.serial(async()=>{
   const f=await open(this.target(path),"wx",0o600);
   try{await f.writeFile(copy);await f.sync();}finally{await f.close();}
  });
 }
 readRegular(path:string,maxBytes:number):Promise<Uint8Array>{
  return this.serial(()=>this.read(path,maxBytes));
 }
 async compareAndReplace(path:string,expectedSha256:string,bytes:Uint8Array):Promise<"replaced"|"conflict">{
  if(!/^[a-f0-9]{64}$/.test(expectedSha256)||bytes.byteLength>MAX_FILE_BYTES)throw Error("INVALID_REPLACEMENT");
  const copy=Buffer.from(bytes);
  return this.serial(async()=>{
   const prior=await this.read(path,MAX_FILE_BYTES);
   if(fileDigest(prior)!==expectedSha256)return "conflict";
   const temp=join(this.root,"tmp-"+randomUUID());
   const f=await open(temp,"wx",0o600);
   try{
    try{await f.writeFile(copy);await f.sync();}finally{await f.close();}
    await rename(temp,this.target(path));
    return "replaced";
   }finally{await unlink(temp).catch(()=>{});}
  });
 }
}
