import { randomUUID } from "node:crypto";

export class ApprovalRegistry {
  #receipts = new Map();

  constructor({ ttlMs = 300_000, now = Date.now } = {}) {
    if (!Number.isInteger(ttlMs) || ttlMs < 1_000 || ttlMs > 3_600_000) {
      throw new RangeError("Approval TTL must be between 1 second and 1 hour.");
    }
    this.ttlMs = ttlMs;
    this.now = now;
  }

  create({ taskId, effect, target = "" }) {
    if (typeof taskId !== "string" || !taskId.trim()) {
      throw new TypeError("An approval must be bound to a taskId.");
    }
    if (typeof effect !== "string" || !effect.trim()) {
      throw new TypeError("An approval must be bound to an effect.");
    }
    if (typeof target !== "string") throw new TypeError("target must be a string.");

    this.#purgeExpired();
    const id = randomUUID();
    const expiresAt = this.now() + this.ttlMs;
    this.#receipts.set(id, {
      taskId,
      effect,
      target,
      expiresAt,
    });
    return { approvalId: id, taskId, effect, target, expiresAt };
  }

  consume(approvalId, task) {
    if (typeof approvalId !== "string") return false;
    this.#purgeExpired();

    const receipt = this.#receipts.get(approvalId);
    if (!receipt) return false;

    const matches =
      receipt.taskId === task.taskId &&
      receipt.effect === task.effect &&
      receipt.target === (task.target ?? "");

    if (!matches) return false;

    // Approval receipts are one-use and bound to the exact action.
    this.#receipts.delete(approvalId);
    return true;
  }

  #purgeExpired() {
    const now = this.now();
    for (const [id, receipt] of this.#receipts) {
      if (receipt.expiresAt <= now) this.#receipts.delete(id);
    }
  }
}
