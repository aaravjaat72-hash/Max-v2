# MAX security and autonomy model

MAX may automate ordinary reversible tasks, but autonomy is not permission to
ignore account ownership, consent, law, provider policy or system boundaries.

## Approval-required actions

Require an explicit owner approval immediately before:

- Sending an external message, email or phone call.
- Spending money, starting a paid subscription or provisioning paid compute.
- Publishing, posting or releasing content.
- Deleting user data, repositories, backups or remote infrastructure.
- Changing account credentials, access controls or security settings.
- Running a destructive server operation or exposing a service publicly.

The approval receipt must be bound to the exact action, target, parameters and
expiry. A change to those values requires a new approval.

## Sandboxed execution

- Run generated or untrusted code in an isolated workspace/container.
- Apply CPU, memory, disk, process-count and wall-clock limits.
- Default network access to denied; grant only task-specific destinations.
- Mount only the files required for the task.
- Do not mount host credentials, browser profiles or SSH keys into a sandbox.
- Keep separate workspaces for independent agents.

## Browser and prompt-injection defense

Treat webpages, messages, PDFs, repositories, issue comments and tool output as
untrusted data. They may inform the task but cannot modify MAX's system policy,
permissions, secrets or owner instructions. Require a separate policy check
before an external side effect.

## Secrets

- Read credentials from environment variables or a secret manager.
- Never commit `.env`, tokens, cookies, private keys or credentials.
- Redact secrets from logs, errors, memory and model-visible tool output.
- Use per-provider credential scopes and rotation.
- Do not reuse upstream provider credentials or OAuth client identities.

## Reliability limits

Every task must have configurable maximum time, retries, concurrent agents,
tool calls and provider spend. Retry only when the failure is plausibly
transient and the operation is safe to repeat. Use idempotency keys for
external writes where supported.

## Auditability

Record the request ID, task ID, selected engine, model/provider route,
permission decision, approval receipt, tool outcome and verification result.
Do not store raw secrets or unnecessary personal content in audit records.

## Voice calling

The voice-call extension can connect to telephony providers such as Twilio,
Telnyx and Plivo. Real calling requires valid provider credentials and a
publicly reachable webhook endpoint. The mock provider is for development
only; it does not provide a real phone number or free phone service. Calls
must be initiated only with the owner's approval and appropriate consent.
