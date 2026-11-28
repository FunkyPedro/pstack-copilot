#!/usr/bin/env node
// Checks every skill and agent in .github/ against the Agent Skills / Copilot rules.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SKILLS = join(ROOT, ".github", "skills");
const AGENTS = join(ROOT, ".github", "agents");
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SKILL_KEYS = new Set(["name", "description", "argument-hint", "user-invocable", "disable-model-invocation", "context", "license", "allowed-tools"]);
const AGENT_KEYS = new Set(["name", "description", "tools", "agents", "model", "model-policy", "reasoning-effort", "skills", "user-invocable", "disable-model-invocation", "target", "mcp-servers", "metadata", "include-custom-instructions", "strict-tools-list", "hooks"]);
const problems = [];
const fail = (m) => problems.push(m);

const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });

function frontmatter(path) {
  const text = readFileSync(path, "utf8");
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) { fail(`${path}: no frontmatter`); return null; }
  const blocks = [];
  for (const line of m[1].split("\n")) {
    if (/^[A-Za-z][A-Za-z0-9_-]*:/.test(line)) blocks.push({ key: line.slice(0, line.indexOf(":")), raw: line.slice(line.indexOf(":") + 1) });
    else if (blocks.length) blocks.at(-1).raw += " " + line.trim();
  }
  const value = (k) => {
    const b = blocks.find((x) => x.key === k);
    if (!b) return undefined;
    let v = b.raw.trim();
    if (/^[>|]-?\s/.test(v + " ")) v = v.replace(/^[>|]-?\s*/, "");
    return v.replace(/^(["'])([\s\S]*)\1$/, "$2").trim();
  };
  return { keys: blocks.map((b) => b.key), value, body: text.slice(m[0].length) };
}

let skillCount = 0;
for (const dir of readdirSync(SKILLS).sort()) {
  const skillDir = join(SKILLS, dir);
  if (!statSync(skillDir).isDirectory()) continue;
  const file = join(skillDir, "SKILL.md");
  if (!existsSync(file)) { fail(`${dir}: no SKILL.md`); continue; }
  skillCount++;
  const fm = frontmatter(file);
  if (!fm) continue;
  const name = fm.value("name"), description = fm.value("description");
  if (name !== dir) fail(`${dir}: name ${JSON.stringify(name)} does not match folder`);
  if (!NAME.test(dir) || dir.length > 64) fail(`${dir}: folder name must be lowercase words joined by hyphens, at most 64 characters`);
  if (!description) fail(`${dir}: empty description`);
  else if (description.length > 1024) fail(`${dir}: description is ${description.length} characters, limit 1024`);
  for (const k of fm.keys) if (!SKILL_KEYS.has(k)) fail(`${dir}: undocumented frontmatter key ${k}`);
  for (const k of ["user-invocable", "disable-model-invocation"]) {
    const v = fm.value(k);
    if (v !== undefined && v !== "true" && v !== "false") fail(`${dir}: ${k} must be true or false`);
  }
  // relative markdown links must resolve inside .github/
  for (const path of walk(skillDir).filter((p) => p.endsWith(".md"))) {
    const text = readFileSync(path, "utf8").replace(/```[\s\S]*?```/g, "");
    for (const [, href] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = href.replace(/[#?].*/, "");
      if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target) || href.startsWith("#")) continue;
      if (!existsSync(join(dirname(path), target))) fail(`${path.slice(ROOT.length + 1)}: broken link ${href}`);
    }
  }
}

let agentCount = 0;
for (const f of readdirSync(AGENTS).filter((n) => n.endsWith(".agent.md")).sort()) {
  agentCount++;
  const fm = frontmatter(join(AGENTS, f));
  if (!fm) continue;
  if (!fm.value("description")) fail(`agent ${f}: description is required`);
  for (const k of fm.keys) if (!AGENT_KEYS.has(k)) fail(`agent ${f}: frontmatter key ${k} is not in the Copilot agent schema`);
  if (fm.keys.includes("handoffs") || fm.keys.includes("agents")) fail(`agent ${f}: handoffs/agents are Local-only`);
  if (fm.body.length > 30000) fail(`agent ${f}: body over 30,000 characters`);
  if (fm.value("model")?.match(/^claude-.*-\d/)) fail(`agent ${f}: model looks like a Cursor slug`);
}

if (problems.length) { for (const p of problems) console.log(`FAIL ${p}`); process.exit(1); }
console.log(`OK: ${skillCount} skills and ${agentCount} agents pass frontmatter and link checks.`);
