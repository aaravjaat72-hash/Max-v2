const ROUTABLE_KINDS = new Set([
  "general",
  "reasoning",
  "coding",
  "research",
  "vision",
  "voice",
  "automation",
]);
const NATIVE_MODULES = new Set(["aurotrone", "kunomax"]);

function normalizeRoute(route) {
  if (!route || typeof route !== "object") return null;
  const module = route.module ?? route.engine;
  if (
    !NATIVE_MODULES.has(module) ||
    typeof route.provider !== "string" || !route.provider.trim() ||
    typeof route.model !== "string" || !route.model.trim()
  ) return null;
  const normalized = { ...route, module };
  delete normalized.engine;
  return normalized;
}

function routeKey(route) {
  return [route.module, route.provider, route.model, route.baseUrl ?? ""].join("\u0000");
}

export function resolveModelRoutes(kind, modelRouting = {}) {
  if (!ROUTABLE_KINDS.has(kind)) return [];
  const routes = modelRouting.routes ?? {};
  const configured = [
    ...(Array.isArray(routes[kind]) ? routes[kind] : []),
    ...(Array.isArray(routes.fallback) ? routes.fallback : []),
  ];
  const candidates = configured.map(normalizeRoute).filter(Boolean);

  const defaultRoute = normalizeRoute({
    module: modelRouting.defaultModule ?? modelRouting.defaultEngine,
    provider: modelRouting.defaultProvider,
    model: modelRouting.defaultModel,
  });
  if (!candidates.length && defaultRoute) candidates.push(defaultRoute);

  const seen = new Set();
  const unique = [];
  for (const route of candidates) {
    const key = routeKey(route);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(Object.freeze({ ...route, selectedFor: kind }));
  }
  return unique;
}

export function resolveModelRoute(kind, modelRouting = {}) {
  return resolveModelRoutes(kind, modelRouting)[0] ?? null;
}
