# C02 handoff — development candidate, NO_GO production

Base: b2f6d8c0. Branch: campaign/code-c02. Parent integration deferred.
All new tests are authored, not executed. No Docker or GitHub publication certified.

## Reproduce
Node 22, pnpm 10.11.0, Linux Git. Generate and review pnpm-lock.yaml in a trusted environment; commit it before frozen installation. Run pnpm install --frozen-lockfile, pnpm typecheck, pnpm test, pnpm build. Record exact SHA, versions and logs. No lockfile claimed here.

## Acceptance gates
1. Compile all exports and test fixtures; fix contract mismatches.
2. Run local checkout/edit/diff/commit/publication and coordinator replay tests.
3. Validate private filesystem assumptions, exclusive writer and path containment.
4. Docker: verify exact tmpfs options, image identity, workspace transfer, cleanup and orphan reconciliation on dedicated worker. No host socket in container.
5. Connect read and test operations; preserve typed outcomes without truncated JSON ambiguity.
6. Durable session and receipt persistence, checkpoint authenticity, restore and retention.
7. GitHub broker: short-lived scoped credentials, repository binding, leased session ref only, no main merge.
8. Parent kernel authorizes exact operation; runtime owns dispatch and durable receipts. No second authority.

LocalProvider is a trusted development fixture, not an untrusted execution boundary. Docker and checkpoint adapters are not wired into it. No deployment, merge or production authorization.
