# Execution boundaries

The caller authenticates the principal, authorizes operations and owns durable tasks, approvals and business events. The middleware manages a scoped execution resource. A development coordinator is not a production authority or a durable claim store.

A future dedicated provider must enforce tenant/session ownership, atomic filesystem changes, actual path containment and no symlink traversal, process and descendant cancellation, output caps, expiry/reconciliation and isolated credentials. A safe clone must use an immutable revision from a separately authorized broker; Git credentials and service secrets never enter code-execution environments. Untrusted repository scripts cannot run on the host.

Docker launch specification: pinned image, non-root UID, read-only root, resource limits, no network, no host mounts or Docker socket, temporary workspace. It is a starting configuration, not proof of strong tenant isolation. A dedicated machine and stronger isolation (microVM or equivalent) must be evaluated before arbitrary untrusted execution.

Commit requires expected HEAD and reviewed diff digest; push is limited to the session-derived branch with expected remote state and independent authorization. The current contracts declare these requirements; there is no Git provider implementation yet.

Package installation into any host will be versioned and explicit: compile JS and declarations, pack allowed files, record SHA256 and source commit, test installation in a clean consumer, then stage the package in a host branch. No automatic host edits, deployment or secrets.
