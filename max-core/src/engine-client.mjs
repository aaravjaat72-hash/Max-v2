export class EngineBridgeError extends Error {
  constructor(message, { status = 502, retryable = false } = {}) {
    super(message);
    this.name = "EngineBridgeError";
    this.status = status;
    this.retryable = retryable;
  }
}

export class HttpEngineClient {
  constructor({
    name,
    baseUrl,
    token,
    healthPath = "/health",
    executePath = "/v1/tasks/execute",
    timeoutMs = 120_000,
    fetchImpl = fetch,
  }) {
    if (!name || !baseUrl) throw new TypeError("Engine name and baseUrl are required.");
    const url = new URL(baseUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new TypeError("Engine bridge URL must use HTTP or HTTPS.");
    }
    this.name = name;
    this.baseUrl = url.toString().replace(/\/$/, "");
    this.token = token;
    this.healthPath = healthPath;
    this.executePath = executePath;
    this.timeoutMs = timeoutMs;
    this.fetchImpl = fetchImpl;
  }

  async health() {
    try {
      const response = await this.#request(this.healthPath, { method: "GET" });
      return { name: this.name, configured: true, healthy: response.ok };
    } catch {
      return { name: this.name, configured: true, healthy: false };
    }
  }

  async execute(task, route, { timeoutMs = this.timeoutMs } = {}) {
    const response = await this.#request(this.executePath, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        protocol: "max-engine-bridge/v1",
        task,
        route,
      }),
    }, timeoutMs);

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const retryable = response.status === 429 || response.status >= 500;
      throw new EngineBridgeError(
        payload?.error?.message || `Engine ${this.name} returned HTTP ${response.status}.`,
        { status: response.status, retryable },
      );
    }
    if (!payload || typeof payload !== "object") {
      throw new EngineBridgeError("Engine returned an invalid JSON response.");
    }
    return payload;
  }

  async #request(path, options, timeoutMs = this.timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers = new Headers(options.headers ?? {});
      if (this.token) headers.set("authorization", `Bearer ${this.token}`);
      const response = await this.fetchImpl(new URL(path, this.baseUrl), {
        ...options,
        headers,
        signal: controller.signal,
      });
      return response;
    } catch (error) {
      const aborted = error?.name === "AbortError";
      throw new EngineBridgeError(
        aborted ? `Engine ${this.name} timed out.` : `Engine ${this.name} is unavailable.`,
        { status: 503, retryable: true },
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
