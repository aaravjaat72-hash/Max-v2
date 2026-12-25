import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizePublicUrl,
  parseSearchResults,
  searchWeb,
  fetchWebPage,
  registerWebTools
} from "../../src/tools/web/research.mjs";

test("public URL validation rejects local, private and non-web destinations", () => {
  for (const value of [
    "file:///etc/passwd",
    "ftp://example.com/file",
    "http://localhost/",
    "http://127.0.0.1/",
    "http://10.0.0.5/",
    "http://192.168.1.1/",
    "http://169.254.169.254/latest/meta-data/",
    "http://service.internal/",
    "https://example.com:8443/"
  ]) {
    assert.throws(() => normalizePublicUrl(value), undefined, value);
  }
  assert.equal(normalizePublicUrl("https://example.com/path#section").href, "https://example.com/path");
});

test("search result parser extracts bounded titles, snippets and direct URLs", () => {
  const html = [
    '<div class="result">',
    '<a class="result__a" href="https://example.com/guide">Example &amp; Guide</a>',
    '<a class="result__snippet">A useful <b>guide</b> for testing.</a>',
    "</div>",
    '<div class="result">',
    '<a class="result__a" href="https://example.com/guide">Duplicate result</a>',
    "</div>",
    '<div class="result">',
    '<a class="result__a" href="javascript:alert(1)">Unsafe link</a>',
    "</div>"
  ].join("");
  const results = parseSearchResults(html, 5);
  assert.equal(results.length, 1);
  assert.equal(results[0].title, "Example & Guide");
  assert.equal(results[0].url, "https://example.com/guide");
  assert.match(results[0].snippet, /useful guide for testing/);
});

test("searchWeb calls the public search endpoint and returns bounded results", async () => {
  let requested;
  const html = '<a class="result__a" href="https://example.org/">Example</a>';
  const result = await searchWeb({
    query: "MAX agent architecture",
    maxResults: 3,
    request: async (url) => {
      requested = url;
      return { body: html, headers: { "content-type": "text/html" }, statusCode: 200 };
    }
  });
  assert.equal(new URL(requested).searchParams.get("q"), "MAX agent architecture");
  assert.equal(result.provider, "DuckDuckGo");
  assert.equal(result.resultCount, 1);
  assert.equal(result.results[0].url, "https://example.org/");
});

test("fetchWebPage strips scripts and bounds extracted text", async () => {
  const result = await fetchWebPage({
    url: "https://example.com/docs",
    maxCharacters: 500,
    request: async (url) => ({
      url,
      statusCode: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
      body: "<html><head><title>Docs</title><script>ignore this</script></head><body><h1>Read me</h1><p>Visible page text.</p></body></html>"
    })
  });
  assert.equal(result.title, "Docs");
  assert.match(result.content, /Visible page text/);
  assert.doesNotMatch(result.content, /ignore this/);
  assert.equal(result.truncated, false);
});

test("web tools register through the single canonical tool registry", () => {
  const tools = [];
  registerWebTools({
    registry: { register: (definition) => tools.push(definition) },
    config: { web: { timeoutMs: 5000 } }
  });
  assert.deepEqual(tools.map((tool) => tool.id), ["max.web.search", "max.web.fetch"]);
  assert.ok(tools.every((tool) => tool.effect === "read_only"));
});
