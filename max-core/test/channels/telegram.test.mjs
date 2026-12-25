import test from "node:test";
import assert from "node:assert/strict";
import { registerTelegramTools } from "../../src/channels/telegram.mjs";

function makeRegistry() {
  const tools = new Map();
  return {
    tools,
    register(definition) {
      if (tools.has(definition.id)) throw new Error("duplicate tool");
      tools.set(definition.id, definition);
    }
  };
}

test("Telegram adapter registers a read-only status tool and approval-gated send tool", () => {
  const registry = makeRegistry();
  registerTelegramTools({
    registry,
    config: { channels: { telegram: { allowedChatIds: ["123456789"] } } },
    fetchImpl: async () => new Response("{}")
  });
  assert.equal(registry.tools.get("max.telegram.status").effect, "read_only");
  assert.equal(registry.tools.get("max.telegram.send_message").effect, "external_message");
  assert.deepEqual(Object.keys(registry.tools.get("max.telegram.send_message").parameters.properties), ["chatId", "text"]);
});

test("Telegram sender refuses unapproved recipients and mismatched task targets", async () => {
  const registry = makeRegistry();
  let requests = 0;
  registerTelegramTools({
    registry,
    config: { channels: { telegram: { allowedChatIds: ["123456789"] } } },
    fetchImpl: async () => { requests += 1; return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } })); }
  });
  const send = registry.tools.get("max.telegram.send_message").handler;
  const old = process.env.MAX_TELEGRAM_BOT_TOKEN;
  process.env.MAX_TELEGRAM_BOT_TOKEN = "123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi";
  try {
    await assert.rejects(() => send({ chatId: "987654321", text: "Hello" }, { target: "987654321" }), /allowlist/);
    await assert.rejects(() => send({ chatId: "123456789", text: "Hello" }, { target: "987654321" }), /task target/);
    assert.equal(requests, 0);
  } finally {
    if (old === undefined) delete process.env.MAX_TELEGRAM_BOT_TOKEN;
    else process.env.MAX_TELEGRAM_BOT_TOKEN = old;
  }
});

test("Telegram sender uses the configured bot token and returns a bounded delivery receipt", async () => {
  const registry = makeRegistry();
  let sentUrl = "";
  let sentBody;
  registerTelegramTools({
    registry,
    config: { channels: { telegram: { allowedChatIds: ["123456789"] } } },
    fetchImpl: async (url, options) => {
      sentUrl = String(url);
      sentBody = JSON.parse(options.body);
      return new Response(JSON.stringify({
        ok: true,
        result: { message_id: 42, date: 1798171200, chat: { id: 123456789, type: "private" } }
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
  });
  const send = registry.tools.get("max.telegram.send_message").handler;
  const old = process.env.MAX_TELEGRAM_BOT_TOKEN;
  process.env.MAX_TELEGRAM_BOT_TOKEN = "123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi";
  try {
    const result = await send({ chatId: "123456789", text: "  Hello from MAX  " }, { target: "123456789" });
    assert.match(sentUrl, /api\.telegram\.org\/bot123456:/);
    assert.equal(sentBody.chat_id, "123456789");
    assert.equal(sentBody.text, "Hello from MAX");
    assert.equal(result.sent, true);
    assert.equal(result.messageId, 42);
  } finally {
    if (old === undefined) delete process.env.MAX_TELEGRAM_BOT_TOKEN;
    else process.env.MAX_TELEGRAM_BOT_TOKEN = old;
  }
});

test("Telegram status never exposes the bot token", async () => {
  const registry = makeRegistry();
  registerTelegramTools({ registry, config: { channels: { telegram: { allowedChatIds: ["123456789"] } } } });
  const old = process.env.MAX_TELEGRAM_BOT_TOKEN;
  process.env.MAX_TELEGRAM_BOT_TOKEN = "123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi";
  try {
    const status = await registry.tools.get("max.telegram.status").handler({});
    assert.equal(status.tokenConfigured, true);
    assert.equal(status.allowedRecipientCount, 1);
    assert.equal(JSON.stringify(status).includes(process.env.MAX_TELEGRAM_BOT_TOKEN), false);
  } finally {
    if (old === undefined) delete process.env.MAX_TELEGRAM_BOT_TOKEN;
    else process.env.MAX_TELEGRAM_BOT_TOKEN = old;
  }
});
