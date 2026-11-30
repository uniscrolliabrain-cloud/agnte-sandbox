import { createHash } from "node:crypto";
import { operationSchema, type Operation } from "./contracts.js";

export const fileDigest = (bytes:Uint8Array):string => createHash("sha256").update(bytes).digest("hex");
export const MAX_FILE_BYTES=262144;
export type FileRevision={text:string;sha256:string};
export type ReplaceOutcome={state:"replaced";sha256:string}|{state:"conflict"}|{state:"outcome_unknown"};

// Implement inside an isolated workspace. The adapter MUST enforce containment,
// reject symlinks and non-regular files, and compare+replace atomically against
// concurrent writers. A read followed by a write is NOT a valid CAS implementation.
export interface AtomicWorkspaceFiles {
  readRegular(path:string,maxBytes:number):Promise<Uint8Array>;
  compareAndReplace(path:string,expectedSha256:string,bytes:Uint8Array):Promise<"replaced"|"conflict">;
}
function decode(bytes:Uint8Array):FileRevision {
  if (!(bytes instanceof Uint8Array)||bytes.byteLength>MAX_FILE_BYTES) throw Error("FILE_LIMIT");
  const copy=Buffer.from(bytes);
  const text=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(copy);
  return {text,sha256:fileDigest(copy)};
}
export async function readRevision(port:AtomicWorkspaceFiles,raw:unknown):Promise<FileRevision>{
  const op=operationSchema.parse(raw);
  if(op.kind!=="read")throw Error("INVALID_FILE_OPERATION");
  return decode(await port.readRegular(op.path,MAX_FILE_BYTES));
}
export async function replaceRevision(port:AtomicWorkspaceFiles,raw:unknown):Promise<ReplaceOutcome>{
  const op:Operation=operationSchema.parse(raw);
  if(op.kind!=="replace")throw Error("INVALID_FILE_OPERATION");
  const bytes=Buffer.from(op.text,"utf8");
  if(bytes.byteLength>MAX_FILE_BYTES)throw Error("FILE_LIMIT");
  if(new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes)!==op.text)throw Error("INVALID_TEXT");
  const sha256=fileDigest(bytes);
  try{
    const result=await port.compareAndReplace(op.path,op.expectedSha256,bytes);
    if(result==="replaced")return {state:"replaced",sha256};
    if(result==="conflict")return {state:"conflict"};
    return {state:"outcome_unknown"};
  }catch{return {state:"outcome_unknown"};}
}
