export type Ecosystem = 'npm' | 'python'
export interface ArtifactIdentity {
  ecosystem: Ecosystem
  package: string
}
export interface ModuleManifest {
  schemaVersion: 1
  moduleId: string
  domain: string
  version: string
  kind: 'service' | 'declaration' | 'synthetic-lab'
  state: 'DECLARED'
  enabled: false
  artifacts: Array<ArtifactIdentity & { sourceDirectory: string }>
  sopReferences: string[]
  capabilitySources: string[]
  capabilities: Array<{ id: string; state: 'DECLARED'; enabled: false }>
  connectors: Array<{ category: string; state: 'DECLARED'; enabled: false }>
}
export function getModuleManifest(): ModuleManifest
export function prepareModule(input: {
  sourceCommit: string
  artifacts?: Array<ArtifactIdentity & { file: string }>
}): Promise<ModuleManifest & {
  sourceCommit: string
  files: Array<ArtifactIdentity & { sha256: string }>
}>
