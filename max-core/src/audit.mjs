import { appendFile, chmod, mkdir } from "node:fs/promises";
import path from "node:path";

export function createAuditLogger(filePath) {
  const absolutePath = path.resolve(filePath);

  return async function writeAuditEvent(event) {
    const directory = path.dirname(absolutePath);
    await mkdir(directory, { recursive: true, mode: 0o700 });

    const safeEvent = {
      timestamp: new Date().toISOString(),
      event: String(event.event ?? "unknown"),
      taskId: event.taskId ?? null,
      module: event.module ?? null,
      provider: event.provider ?? null,
      model: event.model ?? null,
      effect: event.effect ?? null,
      status: event.status ?? null,
      durationMs: Number.isFinite(event.durationMs) ? event.durationMs : null,
      attempt: Number.isInteger(event.attempt) ? event.attempt : null,
      // Prompts, secrets, cookies, tokens and raw module payloads are never logged.
    };

    await appendFile(absolutePath, `${JSON.stringify(safeEvent)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
    await chmod(absolutePath, 0o600);
  };
}
