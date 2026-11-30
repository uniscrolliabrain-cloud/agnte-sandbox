import { executionDeadline } from "./execution-budget.js";

export type ProcessExit = { exitCode:number; output:string; truncated:boolean };
export interface IsolatedProcess {
  // Must settle only after the isolated process tree has stopped.
  completion: Promise<ProcessExit>;
  // Must confirm termination of the entire process tree, not merely signal delivery.
  terminate(): Promise<boolean>;
}
export type ProcessOutcome =
  | { state:"exited"; result:ProcessExit }
  | { state:"terminated"; reason:"timeout"|"cancelled" }
  | { state:"outcome_unknown" };

export async function superviseProcess(process:IsolatedProcess, timeoutMs:number, terminationMs:number, parent?:AbortSignal):Promise<ProcessOutcome> {
  if (!Number.isSafeInteger(terminationMs)||terminationMs<1||terminationMs>60000) throw Error("INVALID_TERMINATION_LIMIT");
  const deadline=executionDeadline(timeoutMs,parent);
  let onAbort:()=>void=()=>{};
  const completion=Promise.resolve(process.completion).then<ProcessOutcome,ProcessOutcome>(
    result=>{
      if (!result || !Number.isInteger(result.exitCode)||result.exitCode<0||result.exitCode>255||
          typeof result.output!=="string"||Buffer.byteLength(result.output)>131072||typeof result.truncated!=="boolean")
        return {state:"outcome_unknown"};
      return {state:"exited",result:{exitCode:result.exitCode,output:result.output,truncated:result.truncated}};
    },()=>({state:"outcome_unknown"}));
  const interrupted=new Promise<"interrupted">(resolve=>{
    onAbort=()=>resolve("interrupted");
    if(deadline.signal.aborted) onAbort();
    else deadline.signal.addEventListener("abort",onAbort,{once:true});
  });
  try {
    const first=await Promise.race([interrupted,completion]);
    if(first!=="interrupted" && first.state==="exited") return first;
    const reason=String(deadline.signal.reason).includes("EXECUTION_TIMEOUT")?"timeout":"cancelled";
    let timer:ReturnType<typeof setTimeout>|undefined;
    try {
      const confirmed=await Promise.race([
        Promise.resolve().then(()=>process.terminate()).then(v=>v===true,()=>false),
        new Promise<boolean>(resolve=>{timer=setTimeout(()=>resolve(false),terminationMs);})
      ]);
      if(first==="interrupted" && confirmed) return {state:"terminated",reason};
      return {state:"outcome_unknown"};
    } finally {if(timer!==undefined)clearTimeout(timer);}
  } finally {
    deadline.signal.removeEventListener("abort",onAbort);
    deadline.dispose();
  }
}
