import test from "node:test";
import assert from "node:assert/strict";
import { listBrowserTabs } from "../../src/tools/browser/cdp.mjs";

test("browser tab discovery filters out non-page DevTools targets", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    assert.equal(String(url), "http://127.0.0.1:9222/json/list");
    return new Response(JSON.stringify([
      { id: "page-1", type: "page", title: "Example", url: "https://example.com" },
      { id: "worker-1", type: "service_worker", title: "Worker", url: "" }
    ]), { status: 200 });
  };
  try {
    const tabs = await listBrowserTabs("http://127.0.0.1:9222");
    assert.deepEqual(tabs, [{
      id: "page-1", title: "Example", url: "https://example.com", type: "page"
    }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("browser discovery rejects remote DevTools endpoints", async () => {
  await assert.rejects(
    () => listBrowserTabs("https://example.com:9222"),
    /local CDP endpoint/
  );
});
