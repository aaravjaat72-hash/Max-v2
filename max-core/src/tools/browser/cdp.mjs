const PAGE_SNAPSHOT = `() => ({
  title: document.title,
  url: location.href,
  text: (document.body?.innerText || "").slice(0, 24000),
  links: [...document.querySelectorAll("a[href]")].slice(0, 60).map(a => ({
    text: (a.innerText || a.getAttribute("aria-label") || "").trim().slice(0, 180),
    href: a.href
  })),
  controls: [...document.querySelectorAll("button,input,textarea,select,[role=button]")].slice(0, 60).map(el => ({
    tag: el.tagName.toLowerCase(),
    type: el.getAttribute("type") || "",
    name: el.getAttribute("name") || "",
    label: (el.innerText || el.getAttribute("aria-label") || el.getAttribute("placeholder") || "").trim().slice(0, 120),
    disabled: Boolean(el.disabled)
  }))
})()`;

function normalizeCdpBase(value = "http://127.0.0.1:9222") {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol)) throw new TypeError("Browser CDP URL must use HTTP or HTTPS.");
  const host = url.hostname.toLowerCase();
  if (!["127.0.0.1", "::1", "localhost"].includes(host)) {
    throw new Error("MAX browser automation only connects to a local CDP endpoint.");
  }
  return url.origin;
}
async function fetchJson(url, timeoutMs = 5000) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error("Browser debug endpoint returned HTTP " + response.status + ".");
  return response.json();
}
function openSocket(url, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const timer = setTimeout(() => {
      try { socket.close(); } catch {}
      reject(new Error("Timed out connecting to the local browser tab."));
    }, timeoutMs);
    timer.unref?.();
    socket.addEventListener("open", () => { clearTimeout(timer); resolve(socket); }, { once: true });
    socket.addEventListener("error", () => {
      clearTimeout(timer);
      reject(new Error("Could not connect to the browser tab's CDP WebSocket."));
    }, { once: true });
  });
}
async function withCdp(tab, callback, timeoutMs = 10_000) {
  if (!tab?.webSocketDebuggerUrl) throw new Error("The selected browser tab has no CDP WebSocket URL.");
  const socket = await openSocket(tab.webSocketDebuggerUrl);
  const pending = new Map();
  let nextId = 0;
  let closed = false;
  socket.addEventListener("message", (event) => {
    let message;
    try { message = JSON.parse(String(event.data)); } catch { return; }
    if (!message.id || !pending.has(message.id)) return;
    const entry = pending.get(message.id);
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(new Error(message.error.message || "CDP command failed."));
    else entry.resolve(message.result ?? {});
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    if (closed || socket.readyState !== WebSocket.OPEN) return reject(new Error("Browser CDP connection is closed."));
    const id = ++nextId;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error("Browser command timed out: " + method));
    }, timeoutMs);
    timer.unref?.();
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
  try { return await callback(send); }
  finally {
    closed = true;
    for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(new Error("CDP connection closed.")); }
    pending.clear();
    try { socket.close(); } catch {}
  }
}
async function getTab(base, tabId) {
  const tabs = await fetchJson(base + "/json/list");
  const tab = tabs.find((entry) => entry.type === "page" && entry.id === tabId);
  if (!tab) throw new Error("Browser tab was not found. Call browser.tabs first.");
  return tab;
}
function safeWebUrl(value) {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Browser navigation is limited to HTTP and HTTPS URLs.");
  return url.href;
}
export async function listBrowserTabs(cdpUrl) {
  const base = normalizeCdpBase(cdpUrl);
  const tabs = await fetchJson(base + "/json/list");
  return tabs.filter((tab) => tab.type === "page").map((tab) => ({
    id: tab.id, title: tab.title ?? "", url: tab.url ?? "", type: tab.type
  }));
}
export async function browserSnapshot({ cdpUrl, tabId } = {}) {
  const base = normalizeCdpBase(cdpUrl);
  const tab = await getTab(base, tabId);
  return withCdp(tab, async (send) => {
    await send("Runtime.enable");
    const result = await send("Runtime.evaluate", {
      expression: PAGE_SNAPSHOT,
      returnByValue: true,
      awaitPromise: true
    });
    if (result.exceptionDetails) throw new Error("Could not read the current browser page.");
    return result.result?.value ?? {};
  });
}
export async function browserNavigate({ cdpUrl, tabId, url } = {}) {
  const base = normalizeCdpBase(cdpUrl);
  const tab = await getTab(base, tabId);
  const target = safeWebUrl(url);
  return withCdp(tab, async (send) => {
    await send("Page.enable");
    const result = await send("Page.navigate", { url: target });
    return { tabId, requestedUrl: target, frameId: result.frameId };
  });
}
export async function browserClick({ cdpUrl, tabId, selector } = {}) {
  const base = normalizeCdpBase(cdpUrl);
  const tab = await getTab(base, tabId);
  if (typeof selector !== "string" || !selector.trim() || selector.length > 500) throw new TypeError("A CSS selector of at most 500 characters is required.");
  return withCdp(tab, async (send) => {
    const expression = `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return { ok:false, reason:"No element matched the selector." };
      const label = (el.innerText || el.getAttribute("aria-label") || el.getAttribute("title") || "").trim().slice(0,160);
      const type = (el.getAttribute("type") || "").toLowerCase();
      const sensitive = /\\b(pay|purchase|buy|delete|remove|send|submit|confirm|transfer|checkout|place order)\\b/i.test(label);
      if (sensitive || type === "submit" || el.closest("form")) return { ok:false, reason:"Potentially consequential form or button actions require an explicit owner-approved workflow." };
      el.click();
      return { ok:true, label };
    })()`;
    const result = await send("Runtime.evaluate", { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error("Browser click failed.");
    return result.result?.value ?? { ok: false };
  });
}
export async function browserType({ cdpUrl, tabId, selector, text } = {}) {
  const base = normalizeCdpBase(cdpUrl);
  const tab = await getTab(base, tabId);
  if (typeof selector !== "string" || !selector.trim() || selector.length > 500) throw new TypeError("A CSS selector of at most 500 characters is required.");
  if (typeof text !== "string" || text.length > 8000) throw new TypeError("Typed text must be a string of at most 8000 characters.");
  return withCdp(tab, async (send) => {
    const expression = `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return { ok:false, reason:"No element matched the selector." };
      const tag = el.tagName.toLowerCase();
      const type = (el.getAttribute("type") || "").toLowerCase();
      if (!(tag === "textarea" || tag === "input" || el.isContentEditable) || ["password","hidden","file"].includes(type)) {
        return { ok:false, reason:"Target is not an allowed text input." };
      }
      el.focus();
      if (el.isContentEditable) el.textContent = ${JSON.stringify(text)};
      else {
        const setter = Object.getOwnPropertyDescriptor(tag === "textarea" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value")?.set;
        if (!setter) return { ok:false, reason:"Input value setter unavailable." };
        setter.call(el, ${JSON.stringify(text)});
      }
      el.dispatchEvent(new Event("input", { bubbles:true }));
      el.dispatchEvent(new Event("change", { bubbles:true }));
      return { ok:true, length:${JSON.stringify(text)}.length };
    })()`;
    const result = await send("Runtime.evaluate", { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error("Browser typing failed.");
    return result.result?.value ?? { ok: false };
  });
}
