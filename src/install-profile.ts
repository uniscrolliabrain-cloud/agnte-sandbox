import {z} from "zod";
const root=z.string().max(1024).refine(p=>p==="."||(!p.includes("\\")&&!p.includes(":")&&!/[\x00-\x1f]/.test(p)&&!p.split("/").some(s=>!s||s==="."||s==="..")));
export const installUnitSchema=z.strictObject({root,toolchain:z.enum(["pnpm","npm","python"]),lockDigest:z.string().regex(/^[a-f0-9]{64}$/)});
export function installProfile(raw:unknown){
 const u=installUnitSchema.parse(raw);
 const profiles={pnpm:{lock:"pnpm-lock.yaml",argv:["pnpm","install","--offline","--frozen-lockfile","--ignore-scripts","--store-dir","/opt/pnpm-store"]},npm:{lock:"package-lock.json",argv:["npm","ci","--offline","--ignore-scripts","--no-audit","--no-fund"]},python:{lock:"uv.lock",argv:["uv","sync","--offline","--frozen","--no-build","--no-install-project"]}} as const;
 const p=profiles[u.toolchain],cwd=u.root==="."?"/workspace":"/workspace/"+u.root;
 return {cwd,lockPath:cwd+"/"+p.lock,argv:[...p.argv],lockDigest:u.lockDigest};
}
