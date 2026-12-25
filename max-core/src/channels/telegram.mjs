const TELEGRAM_API = "https://api.telegram.org";
const BOT_TOKEN_PATTERN = /^\d{5,15}:[A-Za-z0-9_-]{20,}$/;
const CHAT_ID_PATTERN = /^-?\d{1,20}$/;

function readAllowedChatIds(config) {
  const values = config.channels?.telegram?.allowedChatIds;
  if (!Array.isArray(values)) return new Set();
  return new Set(values.map((value) => String(value).trim()).filter((value) => CHAT_ID_PATTERN.test(value)));
}

function readBotToken() {
  const token = process.env.MAX_TELEGRAM_BOT_TOKEN;
  if (typeof token !== "string" || !BOT_TOKEN_PATTERN.test(token)) return null;
  return token;
}

export function registerTelegramTools({ registry, config = {}, fetchImpl = globalThis.fetch } = {}) {
  if (!registry || typeof registry.register !== "function") {
    throw new TypeError("Telegram adapter requires MAX's canonical tool registry.");
  }
  if (typeof fetchImpl !== "function") throw new TypeError("Telegram adapter requires fetch support.");
  const allowedChatIds = readAllowedChatIds(config);

  registry.register({
    id: "max.telegram.status",
    description: "Check whether MAX Telegram outbound messaging is configured without exposing bot credentials.",
    effect: "read_only",
    parameters: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => ({
      provider: "Telegram Bot API",
      tokenConfigured: Boolean(readBotToken()),
      allowlistConfigured: allowedChatIds.size > 0,
      allowedRecipientCount: allowedChatIds.size,
      sendingRequiresOwnerApproval: true
    })
  });

  registry.register({
    id: "max.telegram.send_message",
    description: "Send one plain-text Telegram message to a pre-approved chat. The chat ID must match the task target and be on MAX's configured allowlist. MAX owner approval is required.",
    effect: "external_message",
    parameters: {
      type: "object",
      properties: {
        chatId: { type: "string", minLength: 1, maxLength: 20 },
        text: { type: "string", minLength: 1, maxLength: 4096 }
      },
      required: ["chatId", "text"],
      additionalProperties: false
    },
    handler: async ({ chatId, text }, context = {}) => {
      const token = readBotToken();
      if (!token) throw new Error("Telegram is not configured. Set a valid MAX_TELEGRAM_BOT_TOKEN in the local environment.");
      if (allowedChatIds.size === 0) throw new Error("Telegram sending is disabled until channels.telegram.allowedChatIds contains an approved recipient.");
      const destination = String(chatId).trim();
      if (!CHAT_ID_PATTERN.test(destination) || !allowedChatIds.has(destination)) {
        throw new Error("Telegram recipient is not in MAX's configured allowlist.");
      }
      if (String(context.target ?? "") !== destination) {
        throw new Error("Telegram chat ID must exactly match the owner-approved task target.");
      }
      if (typeof text !== "string" || !text.trim() || text.length > 4096) {
        throw new TypeError("Telegram message must contain 1 to 4096 characters.");
      }
      const response = await fetchImpl(TELEGRAM_API + "/bot" + token + "/sendMessage", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          chat_id: destination,
          text: text.trim(),
          disable_web_page_preview: true
        }),
        signal: context.signal
      });
      if (!response?.ok) {
        const error = new Error("Telegram API request failed with HTTP " + (response?.status ?? "unknown") + ".");
        error.retryable = response?.status === 408 || response?.status === 429 || Number(response?.status) >= 500;
        throw error;
      }
      let result;
      try { result = await response.json(); }
      catch { throw new Error("Telegram returned an invalid response."); }
      if (result?.ok !== true || !result.result) throw new Error("Telegram rejected the message request.");
      return {
        sent: true,
        chatId: String(result.result.chat?.id ?? destination),
        messageId: result.result.message_id ?? null,
        sentAt: result.result.date ? new Date(result.result.date * 1000).toISOString() : null
      };
    }
  });
}
