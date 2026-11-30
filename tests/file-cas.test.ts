import assert from "node:assert/strict";
import { test } from "node:test";
import { fileDigest, readRevision, replaceRevision, type AtomicWorkspaceFiles } from "../src/file-cas.js";
const id="71726c0e-14aa-4be9-9cd9-8b252d8e75cb";
const op={sessionId:id,operationId:id,path:"src/a.ts"};
function fixture(){
 let bytes=Buffer.from("original"),calls=0;
 const port:AtomicWorkspaceFiles={
  readRegular:async()=>Buffer.from(bytes),
  compareAndReplace:async(_path,expected,next)=>{
   calls++;
   if(fileDigest(bytes)!==expected)return "conflict";
   bytes=Buffer.from(next);return "replaced";
  }
 };
 return {port,calls:()=>calls};
}
test("read and replace bind exact bytes; stale revision conflicts",async()=>{
 const {port}=fixture();
 const revision=await readRevision(port,{...op,kind:"read"});
 assert.equal(revision.sha256,fileDigest(Buffer.from("original")));
 assert.deepEqual(await replaceRevision(port,{...op,kind:"replace",expectedSha256:revision.sha256,text:"new"}),{state:"replaced",sha256:fileDigest(Buffer.from("new"))});
 assert.deepEqual(await replaceRevision(port,{...op,kind:"replace",expectedSha256:revision.sha256,text:"stale"}),{state:"conflict"});
 assert.equal((await readRevision(port,{...op,kind:"read"})).text,"new");
});
test("unsafe paths and excessive UTF-8 bytes never dispatch",async()=>{
 const {port,calls}=fixture();
 const replace={...op,kind:"replace",expectedSha256:"a".repeat(64),text:"ok"};
 await assert.rejects(replaceRevision(port,{...replace,path:"../outside"}));
 await assert.rejects(replaceRevision(port,{...replace,text:"é".repeat(131073)}),/FILE_LIMIT/);
 await assert.rejects(replaceRevision(port,{...replace,text:String.fromCharCode(0xd800)}),/INVALID_TEXT/);
 assert.equal(calls(),0);
});
test("invalid UTF-8 and oversized reads fail closed",async()=>{
 const {port}=fixture();
 port.readRegular=async()=>Uint8Array.of(255);
 await assert.rejects(readRevision(port,{...op,kind:"read"}));
 port.readRegular=async()=>new Uint8Array(262145);
 await assert.rejects(readRevision(port,{...op,kind:"read"}),/FILE_LIMIT/);
});
test("ambiguous replacement is never reported as success",async()=>{
 const {port}=fixture();
 port.compareAndReplace=async()=>{throw Error("transport lost")};
 assert.deepEqual(await replaceRevision(port,{...op,kind:"replace",expectedSha256:"a".repeat(64),text:"new"}),{state:"outcome_unknown"});
});
