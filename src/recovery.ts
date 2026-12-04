import { z } from "zod";
import { principalSchema, uuid } from "./contracts.js";

const binding = z.object({ principal: principalSchema, sessionId: uuid, operationId: uuid, digest: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
export const recoveryRecordSchema = z.discriminatedUnion("state", [
  binding.extend({state:z.literal("intent")}),
  binding.extend({state:z.literal("outcome_unknown")}),
  binding.extend({state:z.literal("completed"), receiptRef:z.string().trim().min(1).max(128)})
]);
export type RecoveryRecord = z.infer<typeof recoveryRecordSchema>;
export type RecoveryBinding = z.infer<typeof binding>;

// Host must implement atomic durable reservation and compare-and-set.
// No provider dispatch is performed by this module.
export interface RecoveryStore {
  reserve(binding: RecoveryBinding): Promise<{created:boolean; record:RecoveryRecord}>;
  markUnknown(binding: RecoveryBinding): Promise<void>;
  complete(binding: RecoveryBinding, receiptRef:string): Promise<void>;
}
export function recoveryDecision(rawBinding:unknown, rawRecord:unknown): "reconcile" | "return_receipt" {
  const b=binding.parse(rawBinding), r=recoveryRecordSchema.parse(rawRecord);
  if (b.sessionId!==r.sessionId || b.operationId!==r.operationId ||
      b.principal.tenantId!==r.principal.tenantId || b.principal.ownerId!==r.principal.ownerId ||
      b.principal.actorId!==r.principal.actorId) throw Error("SCOPE_DENIED");
  if(b.digest!==r.digest) throw Error("OPERATION_CONFLICT");
  return r.state==="completed" ? "return_receipt" : "reconcile";
}
