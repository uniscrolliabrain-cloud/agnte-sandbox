import assert from "node:assert/strict";
import { test } from "node:test";
import { superviseProcess, type IsolatedProcess, type ProcessExit } from "../src/process-boundary.js";
const valid={exitCode:0,output:"ok",truncated:false};
const pending=()=>new Promise<ProcessExit>(()=>{});
test("confirmed exit preserves bounded result",async()=>{
 const p:IsolatedProcess={completion:Promise.resolve(valid),terminate:async()=>{throw Error("unexpected")}};
 assert.deepEqual(await superviseProcess(p,1000,100),{state:"exited",result:valid});
});
test("cancelled process requires termination confirmation",async()=>{
 const parent=new AbortController();parent.abort();
 for(const confirmed of [true,false]){
  const p:IsolatedProcess={completion:pending(),terminate:async()=>confirmed};
  assert.deepEqual(await superviseProcess(p,1000,100,parent.signal),confirmed?{state:"terminated",reason:"cancelled"}:{state:"outcome_unknown"});
 }
});
test("termination timeout remains unknown",async()=>{
 const parent=new AbortController();parent.abort();
 const p:IsolatedProcess={completion:pending(),terminate:()=>new Promise<boolean>(()=>{})};
 assert.deepEqual(await superviseProcess(p,1000,5,parent.signal),{state:"outcome_unknown"});
});
test("rejected completion remains unknown even after cleanup",async()=>{
 let cleaned=0;
 const p:IsolatedProcess={completion:Promise.reject(Error("transport lost")),terminate:async()=>{cleaned++;return true}};
 assert.deepEqual(await superviseProcess(p,1000,100),{state:"outcome_unknown"});
 assert.equal(cleaned,1);
});
test("deadline requests confirmed termination",async()=>{
 const keepAlive=setTimeout(()=>{},1000);
 try{
  const p:IsolatedProcess={completion:pending(),terminate:async()=>true};
  assert.deepEqual(await superviseProcess(p,5,100),{state:"terminated",reason:"timeout"});
 }finally{clearTimeout(keepAlive);}
});
