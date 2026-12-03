import { createHash } from 'node:crypto'
import { createReadStream, readFileSync } from 'node:fs'

const manifest = JSON.parse(readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'))

/** Return a fresh declaration. The host owns the lifecycle and authorization. */
export function getModuleManifest() {
  return structuredClone(manifest)
}

/**
 * Describe a set of already built artifacts, without loading or installing them.
 * The caller must verify provenance and authorize each capability in the host.
 */
export async function prepareModule({ sourceCommit, artifacts = [] } = {}) {
  if (typeof sourceCommit !== 'string' || !/^[a-f0-9]{40}$/.test(sourceCommit)) {
    throw new TypeError('An exact source commit SHA is required')
  }
  if (!Array.isArray(artifacts) || artifacts.length !== manifest.artifacts.length) {
    throw new TypeError('Supply exactly the artifacts listed in the module manifest')
  }

  const remaining = new Map(
    manifest.artifacts.map((artifact) => [artifact.ecosystem + ':' + artifact.package, artifact])
  )
  const files = []
  for (const { ecosystem, package: packageName, file } of artifacts) {
    const key = ecosystem + ':' + packageName
    if (!remaining.delete(key)) {
      throw new TypeError('Unknown or duplicate artifact: ' + key)
    }
    if (typeof file !== 'string' || file.length === 0) {
      throw new TypeError('An artifact file path is required for ' + key)
    }
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(file)) {
      hash.update(chunk)
    }
    files.push({ ecosystem, package: packageName, sha256: hash.digest('hex') })
  }
  files.sort((a, b) => {
    const left = a.ecosystem + ':' + a.package
    const right = b.ecosystem + ':' + b.package
    return left < right ? -1 : left > right ? 1 : 0
  })

  return { ...getModuleManifest(), sourceCommit, files }
}
