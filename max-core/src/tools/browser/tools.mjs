import { listBrowserTabs, browserSnapshot, browserNavigate, browserClick, browserType } from "./cdp.mjs";

export function registerBrowserTools({ registry, config } = {}) {
  if (!registry) throw new TypeError("Browser tools require MAX's tool registry.");
  const cdpUrl = config.browser?.cdpUrl ?? "http://127.0.0.1:9222";

  registry.register({
    id: "max.browser.tabs",
    description: "List open local Chrome/Chromium pages through the DevTools Protocol.",
    effect: "read_only",
    parameters: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => listBrowserTabs(cdpUrl)
  });
  registry.register({
    id: "max.browser.snapshot",
    description: "Read a bounded text and controls snapshot of an open local browser tab.",
    effect: "read_only",
    parameters: { type: "object", properties: { tabId: { type: "string" } }, required: ["tabId"], additionalProperties: false },
    handler: async ({ tabId }) => browserSnapshot({ cdpUrl, tabId })
  });
  registry.register({
    id: "max.browser.navigate",
    description: "Navigate a local Chrome/Chromium tab to an HTTP or HTTPS URL.",
    effect: "read_only",
    parameters: { type: "object", properties: { tabId: { type: "string" }, url: { type: "string", format: "uri" } }, required: ["tabId", "url"], additionalProperties: false },
    handler: async ({ tabId, url }) => browserNavigate({ cdpUrl, tabId, url })
  });
  registry.register({
    id: "max.browser.click",
    description: "Click a non-submitting and non-consequential element by CSS selector. Purchase, delete, send, submit and similar form actions are blocked.",
    effect: "reversible_local_write",
    parameters: { type: "object", properties: { tabId: { type: "string" }, selector: { type: "string", maxLength: 500 } }, required: ["tabId", "selector"], additionalProperties: false },
    handler: async ({ tabId, selector }) => browserClick({ cdpUrl, tabId, selector })
  });
  registry.register({
    id: "max.browser.type",
    description: "Type ordinary text into a visible non-password and non-file input or editable element in a local browser tab.",
    effect: "reversible_local_write",
    parameters: { type: "object", properties: { tabId: { type: "string" }, selector: { type: "string", maxLength: 500 }, text: { type: "string", maxLength: 8000 } }, required: ["tabId", "selector", "text"], additionalProperties: false },
    handler: async ({ tabId, selector, text }) => browserType({ cdpUrl, tabId, selector, text })
  });
}
