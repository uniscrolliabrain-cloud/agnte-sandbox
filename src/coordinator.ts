import { createHash } from "node:crypto";
import { operationSchema, principalSchema, sessionSchema, type Principal, type Session, type SandboxProvider, type ProviderResult } from "./contracts.js";

type Receipt = { state:"completed"; result:ProviderResult } | { state:"outcome_unknown" };
type Entry = { session:Session; providerId?:string; state:"preparing"|"ready"|"busy"|"unknown"|"closed" };
const same = (a:Principal,b:Principal) => a.tenantId===b.tenantId && a.ownerId===b.ownerId && a.actorId===b.actorId;
const expired = (session:Session, now:number) => !Number.isFinite(now) || Date.parse(session.expiresAt)<=now;
const hash = (value:unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

// Development only: process-local exclusion and receipts, NOT durable recovery.
// Authorization is supplied by the host, checked again at dispatch. No implicit grants.
// Unknown outcomes quarantine the session; never automatically replay a provider call.
export class DevelopmentCoordinator {
  private sessions = new Map<string,Entry>();
  private receipts = new Map<string,{ digest:string; receipt:Receipt }>();
  constructor(private readonly provider:SandboxProvider,
    private readonly authorize:(principal:Principal, session:Session, action:string)=>Promise<boolean>,
    private readonly now:()=>number=Date.now) {}

  async open(raw:unknown, rawPrincipal:unknown):Promise<void> {
    const session=sessionSchema.parse(raw), principal=principalSchema.parse(rawPrincipal);
    if (!same(session.principal,principal)) throw Error("SCOPE_DENIED");
    if (expired(session,this.now())) throw Error("EXPIRED");
    if (!await this.authorize(principal,structuredClone(session),"open")) throw Error("DENIED");
    if (expired(session,this.now())) throw Error("EXPIRED");
    if (this.sessions.has(session.id)) throw Error("SESSION_EXISTS");
    const entry:Entry={session,state:"preparing"};
    this.sessions.set(session.id,entry);
    try {
      entry.providerId=await this.provider.prepare(structuredClone(session));
      if (typeof entry.providerId !== "string" || !entry.providerId.trim() || entry.providerId.length > 256) {
        entry.providerId=undefined;
        throw Error("INVALID_PROVIDER_ID");
      }
      entry.state="ready";
    } catch { entry.state="unknown"; throw Error("PREPARE_OUTCOME_UNKNOWN"); }
    if (expired(session,this.now())) throw Error("EXPIRED");
  }

  async run(rawPrincipal:unknown,raw:unknown):Promise<Receipt> {
    const principal=principalSchema.parse(rawPrincipal), operation=operationSchema.parse(raw);
    const entry=this.sessions.get(operation.sessionId);
    if (!entry || !same(entry.session.principal,principal)) throw Error("SCOPE_DENIED");
    if (expired(entry.session,this.now())) throw Error("EXPIRED");
    if (!await this.authorize(principal,structuredClone(entry.session),operation.kind)) throw Error("DENIED");
    if (expired(entry.session,this.now())) throw Error("EXPIRED");
    const key=entry.session.id+":"+operation.operationId, binding=hash(operation);
    const prior=this.receipts.get(key);
    if (prior) {
      if (prior.digest!==binding) throw Error("OPERATION_CONFLICT");
      return structuredClone(prior.receipt);
    }
    if (entry.state!=="ready" || !entry.providerId) throw Error("SESSION_UNAVAILABLE");
    entry.state="busy";
    try {
      const result=await this.provider.execute(entry.providerId,structuredClone(entry.session),structuredClone(operation));
      if (!result || typeof result !== "object" || !Number.isInteger(result.exitCode) || result.exitCode < 0 || result.exitCode > 255 || typeof result.output!=="string" || typeof result.truncated!=="boolean" ||
        Buffer.byteLength(result.output)>131072) throw Error("INVALID_PROVIDER_RESULT");
      const receipt:Receipt={state:"completed",result:{exitCode:result.exitCode,output:result.output,truncated:result.truncated}};
      this.receipts.set(key,{digest:binding,receipt});
      entry.state="ready";
      return structuredClone(receipt);
    } catch {
      const receipt:Receipt={state:"outcome_unknown"};
      this.receipts.set(key,{digest:binding,receipt});
      entry.state="unknown";
      return receipt;
    }
  }

  async close(rawPrincipal:unknown,id:string):Promise<void> {
    const principal=principalSchema.parse(rawPrincipal),entry=this.sessions.get(id);
    if (!entry || !same(entry.session.principal,principal)) throw Error("SCOPE_DENIED");
    if (!await this.authorize(principal,structuredClone(entry.session),"close")) throw Error("DENIED");
    if (entry.state==="closed") return;
    if (entry.state==="busy" || entry.state==="preparing" || !entry.providerId) throw Error("SESSION_UNAVAILABLE");
    entry.state="busy";
    try { await this.provider.destroy(entry.providerId); entry.state="closed"; }
    catch { entry.state="unknown"; throw Error("DESTROY_OUTCOME_UNKNOWN"); }
  }
}
