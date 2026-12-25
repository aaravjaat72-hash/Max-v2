const ROUTABLE_KINDS = new Set([
  "general", "reasoning", "coding", "research", "vision", "voice", "automation"
]);

function normalizeRoute(route) {
  if (!route || typeof route !== "object" || Array.isArray(route)) return null;
  const provider = typeof route.provider === "string" ? route.provider.trim().toLowerCase() : "";
  const model = typeof route.model === "string" ? route.model.trim() : "";
  if (!provider || !model) return null;
  return Object.freeze({
    ...route, provider, model,
    baseUrl: typeof route.baseUrl === "string" && route.baseUrl.trim() ? route.baseUrl.trim() : undefined
  });
}

function routeKey(route) {
  return [route.provider, route.model, route.baseUrl ?? "", route.apiKeyEnv ?? ""].join("\u0000");
}

export function resolveModelRoutes(kind, modelRouting = {}, routeOverride = null) {
  if (!ROUTABLE_KINDS.has(kind)) return [];
  const routes = modelRouting.routes ?? {};
  const direct = normalizeRoute(routeOverride);
  const configured = [
    ...(Array.isArray(routes[kind]) ? routes[kind] : []),
    ...(Array.isArray(routes.fallback) ? routes.fallback : [])
  ];
  const candidates = [...(direct ? [direct] : []), ...configured.map(normalizeRoute).filter(Boolean)];

  if (!candidates.length) {
    const fallback = normalizeRoute({
      provider: modelRouting.defaultProvider,
      model: modelRouting.defaultModel,
      baseUrl: modelRouting.defaultBaseUrl,
      apiKeyEnv: modelRouting.defaultApiKeyEnv
    });
    if (fallback) candidates.push(fallback);
  }

  const unique = [];
  const seen = new Set();
  for (const route of candidates) {
    const key = routeKey(route);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(Object.freeze({ ...route, selectedFor: kind }));
  }
  return unique;
}

export function resolveModelRoute(kind, modelRouting = {}, routeOverride = null) {
  return resolveModelRoutes(kind, modelRouting, routeOverride)[0] ?? null;
}
