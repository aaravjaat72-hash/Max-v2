# MAX security and autonomy model

MAX is one autonomous agent, but autonomy is bounded by explicit task permissions and owner-controlled approvals.

## Task and tool permissions

Every task declares an action effect. The model only receives tools compatible with that effect, and the tool registry checks the effect again at invocation time. A read-only task cannot request a workspace write or terminal action.

The current task effects include read-only work, reversible local writes and protected external/destructive/account-changing actions. External messages, phone calls, purchases, publishing, destructive changes, credential changes and public exposure require a single-use owner approval receipt bound to the exact task, effect and target.

Read-only provider fallback is permitted for transient failures. Tasks that may create side effects are not automatically retried through another provider.

## Memory and secrets

The canonical memory store:
- rejects credential-like content and common instruction-injection patterns;
- keeps bounded `MEMORY.md` and `USER.md` stores;
- writes through a lock and atomic replacement;
- preserves source/provenance and sensitivity metadata;
- only shares normal memories explicitly marked shareable;
- labels recalled context as untrusted reference data.

Provider credentials are read from the root `.env`. Do not commit tokens, cookies, private keys or credential files. MAX must not copy upstream service credentials or OAuth client identities.

## Workspace and terminal limits

Workspace file tools resolve paths against the configured workspace, reject paths outside that workspace, and block common credential/private-key locations. Writes are bounded and performed with a temporary file plus rename.

The terminal adapter uses a fixed executable allowlist, avoids shell interpretation and bounds argument count, output size and execution time. It is a constrained developer-command interface; it is not yet a complete OS-level sandbox. Do not run untrusted code with access to sensitive host files or credentials until a separate container/OS sandbox is configured and verified.

## Browser safety

The browser adapter connects only to a local Chrome/Chromium DevTools endpoint and restricts navigation to HTTP(S). It refuses password/file inputs and blocks common consequential form actions. Webpage content and browser output are untrusted data and cannot change MAX policy or owner instructions.

## Planned integrations

Voice calling, telephony, speech, messaging channels, remote desktop/device control and external web-search adapters are planned work. They are not currently advertised as working MAX integrations merely because the source projects included related code.

## Audit and reliability

Record task ID, selected provider/model, approval decision and tool result. Do not store raw secrets in task history, model-visible memory or audit logs. Every task and tool has bounded time/concurrency/output limits; audit failure should fail closed before dispatching a new task.
