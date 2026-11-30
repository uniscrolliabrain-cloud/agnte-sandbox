import { z } from "zod";
import { createHash } from "node:crypto";
import { sessionSchema, principalSchema, uuid } from "./contracts.js";
const sha=z.string().regex(/^[a-f0-9]{40}$/);
const digest=z.string().regex(/^[a-f0-9]{64}$/);
export const MAX_CHECKPOINT_BYTES=8*1024*1024;
const hash=(bytes:Uint8Array)=>createHash("sha256").update(bytes).digest("hex");
export const checkpointSchema=z.object({
 version:z.literal(1), checkpointId:uuid, session:sessionSchema,
 head:sha, diffSha256:digest, artifactSha256:digest,
 artifactBytes:z.number().int().min(1).max(MAX_CHECKPOINT_BYTES),
 createdAt:z.iso.datetime()
}).strict();
export type Checkpoint=z.infer<typeof checkpointSchema>;
// The host must persist and authenticate this manifest and artifact together.
// Digests establish integrity, not authority or authenticity.
export function describeCheckpoint(raw:unknown,diff:Uint8Array,artifact:Uint8Array):Checkpoint {
 if(!(diff instanceof Uint8Array)||!(artifact instanceof Uint8Array)||
 diff.byteLength>MAX_CHECKPOINT_BYTES||artifact.byteLength>MAX_CHECKPOINT_BYTES||artifact.byteLength===0)
 throw Error("CHECKPOINT_LIMIT");
 const fields=z.object({checkpointId:uuid,session:sessionSchema,head:sha,createdAt:z.iso.datetime()}).strict().parse(raw);
 return checkpointSchema.parse({...fields,version:1,diffSha256:hash(diff),artifactSha256:hash(artifact),artifactBytes:artifact.byteLength});
}
export function verifyCheckpoint(raw:unknown,expectedSession:unknown,rawPrincipal:unknown,diff:Uint8Array,artifact:Uint8Array):Checkpoint {
 const c=checkpointSchema.parse(raw),s=sessionSchema.parse(expectedSession),p=principalSchema.parse(rawPrincipal);
 if(c.session.id!==s.id||c.session.repository!==s.repository||c.session.baseSha!==s.baseSha||
 c.session.branch!==s.branch||c.session.expiresAt!==s.expiresAt||
 c.session.principal.tenantId!==p.tenantId||c.session.principal.ownerId!==p.ownerId||c.session.principal.actorId!==p.actorId||
 s.principal.tenantId!==p.tenantId||s.principal.ownerId!==p.ownerId||s.principal.actorId!==p.actorId)throw Error("SCOPE_DENIED");
 if(!(diff instanceof Uint8Array)||!(artifact instanceof Uint8Array)||diff.byteLength>MAX_CHECKPOINT_BYTES||
 artifact.byteLength!==c.artifactBytes||hash(diff)!==c.diffSha256||hash(artifact)!==c.artifactSha256)throw Error("CHECKPOINT_INTEGRITY");
 return c;
}
