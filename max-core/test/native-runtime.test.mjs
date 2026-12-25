import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { buildNativeCommand, isRetryableModuleFailure } from "../src/native-runtime.mjs";

const ROOT = path.resolve(process.cwd());

test("Aurotrone command uses the incorporated source entrypoint and preserves the prompt as one argument", () => {
  const prompt = 'Inspect this source; do not execute shell syntax: $(echo "hello")';
  const spec = buildNativeCommand({
    engine: "aurotrone",
    task: { prompt },
    route: { provider: "openrouter", model: "openrouter/example-model" },
    config: { runtime: { workspaceRoot: "." } },
  });

  assert.equal(spec.command, process.execPath);
  assert.equal(spec.args[0], path.join(ROOT, "modules", "aurotrone", "aurotrone.mjs"));
  assert.equal(spec.args[1], "agent");
  assert.equal(spec.args[2], "exec");
  assert.equal(spec.args[3], prompt);
  assert.equal(spec.args.at(-1), "--json");
  assert.equal(spec.cwd, ROOT);
});

test("Kunomax command uses uv and its absolute in-repository Python entrypoint", () => {
  const prompt = "Summarize the local repository";
  const spec = buildNativeCommand({
    engine: "kunomax",
    task: { prompt },
    route: { provider: "openrouter", model: "openrouter/example-model" },
    config: { runtime: { workspaceRoot: "." }, modules: { kunomax: { useUv: true } } },
  });

  assert.equal(spec.command, "uv");
  assert.deepEqual(spec.args.slice(0, 5), [
    "run",
    "--project",
    path.join(ROOT, "modules", "kunomax"),
    "--frozen",
    "python",
  ]);
  assert.equal(spec.args[5], path.join(ROOT, "modules", "kunomax", "run_agent.py"));
  assert.equal(spec.args[7], prompt);
  assert.equal(spec.cwd, ROOT);
});

test("Kunomax supports a configured direct Python executable", () => {
  const spec = buildNativeCommand({
    engine: "kunomax",
    task: { prompt: "Hello" },
    route: { provider: "openai", model: "gpt-test" },
    config: {
      modules: { kunomax: { useUv: false, pythonCommand: "python3.14" } },
      runtime: { workspaceRoot: "." },
    },
  });

  assert.equal(spec.command, "python3.14");
  assert.equal(spec.args[0], path.join(ROOT, "modules", "kunomax", "run_agent.py"));
  assert.equal(spec.args[1], "--query");
});

test("native command builder rejects unknown modules and missing models", () => {
  assert.throws(() => buildNativeCommand({
    engine: "other",
    task: { prompt: "Hello" },
    route: { provider: "openai", model: "x" },
  }), /Unknown MAX module/);

  assert.throws(() => buildNativeCommand({
    engine: "aurotrone",
    task: { prompt: "Hello" },
    route: { provider: "openai" },
  }), /No model is configured/);
});


test("module fallback classification retries transient failures but not permanent errors", () => {
  assert.equal(isRetryableModuleFailure("HTTP 429 rate limit exceeded"), true);
  assert.equal(isRetryableModuleFailure("ECONNRESET while connecting"), true);
  assert.equal(isRetryableModuleFailure("temporary upstream 503"), true);
  assert.equal(isRetryableModuleFailure("invalid API key"), false);
  assert.equal(isRetryableModuleFailure("permission denied"), false);
});
