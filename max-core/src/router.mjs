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

function validRoute(route) {
  return Boolean(
    route &&
    typeof route === "object" &&
    NATIVE_MODULES.has(route.engine) &&
    typeof route.provider === "string" && route.provider.trim() &&
    typeof route.model === "string" && route.model.trim()
  );
}

function routeKey(route) {
  return [route.engine, route.provider, route.model, route.baseUrl ?? ""].join("\u0000");
}

export function resolveModelRoutes(kind, modelRouting = {}) {
  if (!ROUTABLE_KINDS.has(kind)) return [];

  const routes = modelRouting.routes ?? {};
  const configured = [
    ...(Array.isArray(routes[kind]) ? routes[kind] : []),
    ...(Array.isArray(routes.fallback) ? routes.fallback : []),
  ];
  const candidates = configured.filter(validRoute);

  if (!candidates.length && validRoute({
    engine: modelRouting.defaultEngine,
    provider: modelRouting.defaultProvider,
    model: modelRouting.defaultModel,
  })) {
    candidates.push({
      engine: modelRouting.defaultEngine,
      provider: modelRouting.defaultProvider,
      model: modelRouting.defaultModel,
    });
  }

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
