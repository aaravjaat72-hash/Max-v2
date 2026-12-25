const ROUTABLE_KINDS = new Set([
  "general",
  "reasoning",
  "coding",
  "research",
  "vision",
  "voice",
  "automation",
]);

function validRoute(route) {
  return Boolean(
    route &&
    typeof route === "object" &&
    typeof route.engine === "string" &&
    typeof route.provider === "string" &&
    typeof route.model === "string"
  );
}

export function resolveModelRoute(kind, modelRouting = {}) {
  if (!ROUTABLE_KINDS.has(kind)) return null;

  const routes = modelRouting.routes ?? {};
  const candidates = [
    ...(Array.isArray(routes[kind]) ? routes[kind] : []),
    ...(Array.isArray(routes.fallback) ? routes.fallback : []),
  ];

  const route = candidates.find(validRoute);
  if (route) return Object.freeze({ ...route, selectedFor: kind });

  if (
    typeof modelRouting.defaultEngine === "string" &&
    typeof modelRouting.defaultProvider === "string" &&
    typeof modelRouting.defaultModel === "string"
  ) {
    return Object.freeze({
      engine: modelRouting.defaultEngine,
      provider: modelRouting.defaultProvider,
      model: modelRouting.defaultModel,
      selectedFor: kind,
    });
  }

  return null;
}
