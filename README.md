# agnte-sandbox

Independent engineering execution middleware. TypeScript / Node / pnpm. The host owns identity, policy, planning, approvals and audit. This repository supplies bounded execution primitives, not an autonomous agent or another business runtime.

## C01 — foundations
Typed session and operation contracts, scope binding, a provider port, a fail-closed in-memory development coordinator and a deterministic Docker launch specification. Tests use a fake provider; Docker isolation is NOT certified. No API, provider credentials, shell execution, GitHub access or remote push is enabled.

```sh
corepack enable
pnpm install --no-frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
```

The lockfile is not yet committed; the initial CI intentionally resolves exact direct dependencies and checks the resulting build. Freeze the resolved lockfile before release.

## Boundaries
Public source: generic contracts, SDK and tests only. No private repository snapshots, deployment credentials, customer data or host-specific configuration. Code under test must never execute on the host API, nor receive its environment or Docker socket. Docker launch arguments alone do not prove containment.

The next milestones are a dedicated provider worker with bounded output and termination, credential-free checkout, filesystem/Git CAS operations, test execution, isolated integration tests, and a versioned package with consumer smoke and rollback documentation. Host integration follows separately after approval. See [architecture](docs/architecture.md).
