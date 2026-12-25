import { randomUUID } from "node:crypto";
import { access, mkdir, readFile, rename, writeFile, chmod } from "node:fs/promises";
import path from "node:path";
import { canAutoPromoteSkill } from "../security/autonomy-policy.mjs";

const SLUG = /^[a-z0-9][a-z0-9-]{0,47}$/;
const RISKS = new Set(["low", "medium", "high", "security", "core"]);
const SECRET_PATTERN = /(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|auth[_-]?token)\s*[:=]\s*[^\s,;]{8,}|\bsk-[A-Za-z0-9_-]{20,}\b|\bgh[pousr]_[A-Za-z0-9]{20,}\b|\bxox[baprs]-[A-Za-z0-9-]{20,}\b/i;

function normalizeSlug(value) {
  const slug = String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (!SLUG.test(slug)) throw new TypeError("Skill name must be a 1 to 48 character lowercase slug.");
  return slug;
}

function normalizeContent(value) {
  const content = typeof value === "string" ? value.trim() : "";
  if (!content || content.length > 60_000) throw new RangeError("Skill content must contain 1 to 60000 characters.");
  if (!/^#\s+.+/m.test(content)) throw new TypeError("Skill content must begin with a Markdown heading.");
  if (SECRET_PATTERN.test(content)) throw new Error("Credential-like content cannot be stored in a MAX skill.");
  return content;
}

function safeProposal(proposal) {
  return {
    id: proposal.id,
    name: proposal.name,
    risk: proposal.risk,
    status: proposal.status,
    createdAt: proposal.createdAt,
    updatedAt: proposal.updatedAt,
    promotedVersion: proposal.promotedVersion ?? null,
    validation: proposal.validation ?? null
  };
}

export class SkillsRegistry {
  constructor({ rootPath, config = {}, now = () => new Date().toISOString() } = {}) {
    if (typeof rootPath !== "string" || !rootPath.trim()) throw new TypeError("Skills registry rootPath is required.");
    this.rootPath = path.resolve(rootPath);
    this.config = config;
    this.now = now;
    this.proposalsPath = path.join(this.rootPath, "proposals");
    this.skillsPath = path.join(this.rootPath, "skills");
  }

  async propose({ name, content, risk = "high", source = "max" } = {}) {
    const slug = normalizeSlug(name);
    const text = normalizeContent(content);
    if (!RISKS.has(risk)) throw new TypeError("Unsupported skill risk level.");
    const proposal = {
      id: randomUUID(),
      name: slug,
      risk,
      source: String(source).slice(0, 128),
      content: text,
      status: "proposed",
      createdAt: this.now(),
      updatedAt: this.now()
    };
    await mkdir(this.proposalsPath, { recursive: true, mode: 0o700 });
    const target = path.join(this.proposalsPath, proposal.id + ".json");
    await writeFile(target, JSON.stringify(proposal, null, 2) + "\n", { encoding: "utf8", mode: 0o600, flag: "wx" });
    try { await chmod(target, 0o600); } catch {}
    return safeProposal(proposal);
  }

  async listProposals({ status, limit = 100 } = {}) {
    await mkdir(this.proposalsPath, { recursive: true, mode: 0o700 });
    const { readdir } = await import("node:fs/promises");
    const names = (await readdir(this.proposalsPath)).filter((name) => name.endsWith(".json")).slice(0, 1_000);
    const proposals = [];
    for (const name of names) {
      try {
        const proposal = JSON.parse(await readFile(path.join(this.proposalsPath, name), "utf8"));
        if (!status || proposal.status === status) proposals.push(safeProposal(proposal));
      } catch {
        // Corrupt individual proposal files are omitted from the listing and remain on disk for inspection.
      }
    }
    return proposals.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, Math.max(1, Math.min(500, Number(limit) || 100)));
  }

  async promote({ proposalId, validation, ownerAuthorized = false } = {}) {
    const proposalPath = path.join(this.proposalsPath, String(proposalId ?? "") + ".json");
    const proposal = JSON.parse(await readFile(proposalPath, "utf8"));
    if (proposal.status !== "proposed") throw new Error("Only a pending skill proposal can be promoted.");
    const checks = Array.isArray(validation?.checks) ? validation.checks : [];
    if (validation?.passed !== true || checks.length === 0 || checks.some((check) => check?.status !== "passed")) {
      throw new Error("Skill promotion requires passing validation evidence.");
    }
    const autoAllowed = canAutoPromoteSkill({ risk: proposal.risk, config: this.config, validation });
    if (!autoAllowed && ownerAuthorized !== true) {
      throw new Error("Owner approval is required to promote this skill proposal.");
    }

    const skillRoot = path.join(this.skillsPath, proposal.name);
    const versionsRoot = path.join(skillRoot, "versions");
    await mkdir(versionsRoot, { recursive: true, mode: 0o700 });
    const existing = await this.#readVersionNumbers(versionsRoot);
    const version = "v" + String((existing.at(-1) ?? 0) + 1).padStart(3, "0");
    const versionRoot = path.join(versionsRoot, version);
    await mkdir(versionRoot, { recursive: true, mode: 0o700 });
    const skillFile = path.join(versionRoot, "SKILL.md");
    await writeFile(skillFile, proposal.content + "\n", { encoding: "utf8", mode: 0o600, flag: "wx" });
    const activePath = path.join(skillRoot, "ACTIVE.json");
    const temporary = activePath + ".tmp-" + randomUUID();
    await writeFile(temporary, JSON.stringify({ version, updatedAt: this.now(), proposalId: proposal.id }, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
    await rename(temporary, activePath);
    proposal.status = "promoted";
    proposal.promotedVersion = version;
    proposal.validation = {
      passed: true,
      checks: checks.map((check) => ({ name: String(check.name ?? "validation").slice(0, 120), status: "passed" })).slice(0, 20),
      validatedAt: this.now()
    };
    proposal.updatedAt = this.now();
    await writeFile(proposalPath, JSON.stringify(proposal, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
    return { ...safeProposal(proposal), autoPromoted: autoAllowed };
  }

  async rollback({ name, version, ownerAuthorized = false } = {}) {
    if (ownerAuthorized !== true) throw new Error("Owner authorization is required to roll back a MAX skill.");
    const slug = normalizeSlug(name);
    if (!/^v\d{3,}$/.test(String(version ?? ""))) throw new TypeError("Skill version must use the vNNN format.");
    const versionRoot = path.join(this.skillsPath, slug, "versions", version);
    await access(path.join(versionRoot, "SKILL.md"));
    const activePath = path.join(this.skillsPath, slug, "ACTIVE.json");
    const temporary = activePath + ".tmp-" + randomUUID();
    await writeFile(temporary, JSON.stringify({ version, updatedAt: this.now(), rolledBack: true }, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
    await rename(temporary, activePath);
    return { name: slug, version, status: "active" };
  }

  async readActive(name) {
    const slug = normalizeSlug(name);
    const skillRoot = path.join(this.skillsPath, slug);
    const active = JSON.parse(await readFile(path.join(skillRoot, "ACTIVE.json"), "utf8"));
    const content = await readFile(path.join(skillRoot, "versions", active.version, "SKILL.md"), "utf8");
    return { name: slug, version: active.version, content };
  }

  async #readVersionNumbers(versionsRoot) {
    const { readdir } = await import("node:fs/promises");
    const names = await readdir(versionsRoot);
    return names.map((name) => /^v(\d{3,})$/.exec(name)).filter(Boolean).map((match) => Number(match[1])).sort((a, b) => a - b);
  }
}
