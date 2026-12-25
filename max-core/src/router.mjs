const ROUTABLE_KINDS = new Set([
  "general", "reasoning", "coding", "research", "vision", "voice", "automation"
]);
const NATIVE_MODULES = new Set(["aurotrone", "kunomax"]);
const EXECUTION_MODES = new Set(["auto", "hybrid", "aurotrone", "kunomax"]);

function normalizeNativeRoute(route) {
  if (!route || typeof route !== "object" || Array.isArray(route)) return null;
  const module = route.module ?? route.engine;
  if (!NATIVE_MODULES.has(module) ||
      typeof route.provider !== "string" || !route.provider.trim() ||
      typeof route.model !== "string" || !route.model.trim()) return null;
  const normalized = { ...route, module, provider: route.provider.trim(), model: route.model.trim() };
  delete normalized.engine;
  return normalized;
}

function normalizeRoute(route) {
  if (!route || typeof route !== "object" || Array.isArray(route)) return null;
  const module = route.module ?? route.engine;
  if (NATIVE_MODULES.has(module)) return normalizeNativeRoute(route);
  if (module !== "hybrid" || !Array.isArray(route.engines) || route.engines.length !== 2) return null;

  const engines = route.engines.map(normalizeNativeRoute);
  if (engines.some((engine) => !engine)) return null;
  const names = new Set(engines.map((engine) => engine.module));
  if (names.size !== 2 || !NATIVE_MODULES.has([...names][0]) || !NATIVE_MODULES.has([...names][1])) return null;
  const synthesis = normalizeNativeRoute(route.synthesis);
  if (!synthesis) return null;

  const orderedEngines = ["aurotrone", "kunomax"].map((name) => engines.find((engine) => engine.module === name));
  return { ...route, module: "hybrid", engines: orderedEngines, synthesis };
}

function routeKey(route) {
  if (route.module === "hybrid") {
    return JSON.stringify({
      module: route.module,
      engines: route.engines.map((item) => [item.module, item.provider, item.model, item.baseUrl ?? ""]),
      synthesis: [route.synthesis.module, route.synthesis.provider, route.synthesis.model, route.synthesis.baseUrl ?? ""]
    });
  }
  return [route.module, route.provider, route.model, route.baseUrl ?? ""].join("\u0000");
}

export function resolveModelRoutes(kind, modelRouting = {}, executionMode = "auto") {
  if (!ROUTABLE_KINDS.has(kind)) return [];
  const mode = EXECUTION_MODES.has(executionMode) ? executionMode : "auto";
  const routes = modelRouting.routes ?? {};
  const configured = [
    ...(Array.isArray(routes[kind]) ? routes[kind] : []),
    ...(Array.isArray(routes.fallback) ? routes.fallback : [])
  ];
  const candidates = configured
    .map(normalizeRoute)
    .filter(Boolean)
    .filter((route) => mode === "auto" || route.module === mode);

  const defaultRoute = normalizeNativeRoute({
    module: modelRouting.defaultModule ?? modelRouting.defaultEngine,
    provider: modelRouting.defaultProvider,
    model: modelRouting.defaultModel
  });
  if (!candidates.length && mode !== "hybrid" && defaultRoute) candidates.push(defaultRoute);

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

export function resolveModelRoute(kind, modelRouting = {}, executionMode = "auto") {
  return resolveModelRoutes(kind, modelRouting, executionMode)[0] ?? null;
}
