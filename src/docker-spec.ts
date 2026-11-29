import { z } from "zod";
import { uuid } from "./contracts.js";

const imageSchema=z.string().regex(/^[a-z0-9][a-z0-9._:/-]*@sha256:[a-f0-9]{64}$/);
export const dockerLimitsSchema=z.object({
  memoryMiB:z.number().int().min(128).max(8192),
  cpus:z.number().min(0.25).max(4),
  pids:z.number().int().min(16).max(512),
  workspaceMiB:z.number().int().min(64).max(4096),
}).strict();

// Pure argv builder. Never invokes Docker, accepts no host paths or user options.
// Run only on a dedicated worker, not the business API. Network is disabled.
export function dockerLaunchArgs(id:string, image:string, rawLimits:unknown):string[] {
  const session=uuid.parse(id), pinned=imageSchema.parse(image), limits=dockerLimitsSchema.parse(rawLimits);
  return ["run","--detach","--init","--name","agnte-"+session,
    "--label","agnte.sandbox="+session,"--network","none","--read-only",
    "--cap-drop","ALL","--security-opt","no-new-privileges:true",
    "--user","10001:10001","--memory",limits.memoryMiB+"m","--memory-swap",limits.memoryMiB+"m",
    "--cpus",String(limits.cpus),"--pids-limit",String(limits.pids),
    "--tmpfs","/workspace:rw,nosuid,nodev,size="+limits.workspaceMiB+"m,uid=10001,gid=10001,mode=0700",
    "--tmpfs","/tmp:rw,nosuid,nodev,noexec,size=64m,mode=1777",
    "--workdir","/workspace","--env","HOME=/workspace","--entrypoint","/bin/sleep",pinned,"infinity"];
}
