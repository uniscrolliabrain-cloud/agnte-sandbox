import { z } from "zod";

export const uuid = z.uuid();
const sha = z.string().regex(/^[a-f0-9]{40}$/);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const name = z.string().min(1).max(128);
export const principalSchema = z.object({ tenantId: name, ownerId: name, actorId: name }).strict();
export type Principal = z.infer<typeof principalSchema>;
export const repositorySchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,99}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/);
export const branchFor = (id: string) => "sandbox/" + uuid.parse(id);
export const sessionSchema = z.object({
  id: uuid, principal: principalSchema, repository: repositorySchema,
  baseSha: sha, branch: z.string(), expiresAt: z.iso.datetime(),
}).strict().refine(s => s.branch === branchFor(s.id), "Branch not owned by session");
export type Session = z.infer<typeof sessionSchema>;

const path = z.string().min(1).max(512).refine(p =>
  !/[\\:\u0000-\u001f\u007f]/.test(p) &&
  p.split("/").every(x => x !== "" && x !== "." && x !== ".." &&
    x.toLowerCase() !== ".git" && x.toLowerCase() !== ".env" &&
    !x.toLowerCase().startsWith(".env.")), "Unsafe relative path");
const common = { sessionId: uuid, operationId: uuid };
export const operationSchema = z.discriminatedUnion("kind", [
  z.object({...common, kind:z.literal("status")}).strict(),
  z.object({...common, kind:z.literal("read"), path}).strict(),
  z.object({...common, kind:z.literal("replace"), path, expectedSha256:digest, text:z.string().max(262144)}).strict(),
  z.object({...common, kind:z.literal("diff")}).strict(),
  z.object({...common, kind:z.literal("test"), profile:z.enum(["typecheck","unit","build"])}).strict(),
  z.object({...common, kind:z.literal("commit"), message:z.string().trim().min(1).max(500), expectedHead:sha, expectedDiffSha256:digest}).strict(),
  z.object({...common, kind:z.literal("push"), expectedHead:sha, expectedRemoteHead:sha.nullable()}).strict(),
]);
export type Operation = z.infer<typeof operationSchema>;

export interface ProviderResult {
  exitCode: number;
  output: string;
  truncated: boolean;
}
export interface SandboxProvider {
  prepare(session: Readonly<Session>): Promise<string>;
  execute(providerId:string, session:Readonly<Session>, operation:Readonly<Operation>): Promise<ProviderResult>;
  destroy(providerId:string): Promise<void>;
}
