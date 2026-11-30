import assert from "node:assert/strict";
import { test } from "node:test";
import { MemoryWorkspaceFiles } from "../src/memory-workspace.js";
import { fileDigest } from "../src/file-cas.js";
test("concurrent writers cannot both replace the same revision",async()=>{
 const original=Buffer.from("original");
 const fs=new MemoryWorkspaceFiles(new Map([["a.ts",original]]));
 const sha=fileDigest(original);
 const results=await Promise.all([fs.compareAndReplace("a.ts",sha,Buffer.from("first")),fs.compareAndReplace("a.ts",sha,Buffer.from("second"))]);
 assert.deepEqual(results,["replaced","conflict"]);
 assert.equal(Buffer.from(await fs.readRegular("a.ts",100)).toString(),"first");
});
test("input and output buffers do not alias workspace state",async()=>{
 const original=Buffer.from("abc");
 const fs=new MemoryWorkspaceFiles(new Map([["a.ts",original]]));
 original.fill(0);
 const read=await fs.readRegular("a.ts",100);read.fill(0);
 assert.equal(Buffer.from(await fs.readRegular("a.ts",100)).toString(),"abc");
});
test("workspace quota rejects mutation without changing revision",async()=>{
 const fs=new MemoryWorkspaceFiles(new Map([["a.ts",Buffer.from("abc")]]),3);
 await assert.rejects(fs.compareAndReplace("a.ts",fileDigest(Buffer.from("abc")),Buffer.from("abcd")),/WORKSPACE_LIMIT/);
 assert.equal(Buffer.from(await fs.readRegular("a.ts",3)).toString(),"abc");
});
test("invalid paths and missing files cannot be accessed",async()=>{
 const fs=new MemoryWorkspaceFiles(new Map());
 await assert.rejects(fs.readRegular("../outside",100));
 await assert.rejects(fs.readRegular("missing",100),/FILE_NOT_FOUND/);
 assert.throws(()=>new MemoryWorkspaceFiles(new Map([[".git/config",Buffer.from("x")]])));
});
