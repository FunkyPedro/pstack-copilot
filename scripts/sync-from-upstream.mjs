#!/usr/bin/env node
// Regenerates the pstack copy under .github/ from upstream cursor/plugins (pstack/).
// Usage: node scripts/sync-from-upstream.mjs [--upstream <path-to-cursor/plugins-clone>] [--ref <git ref>]
// With no --upstream it clones https://github.com/cursor/plugins into a temp dir.
// Hand-written files (docs/harness/copilot.md, .github/copilot-instructions.md,
// .github/agents/pstack-readonly.agent.md, README.md) are never touched, except that
// docs/harness/copilot.md is the SOURCE of the generated pstack-copilot-adapter skill.

import { execFileSync } from "node:child_process";
import {
  chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync,
  readFileSync, rmSync, statSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_SKILLS = join(ROOT, ".github", "skills");
const OUT_AGENTS = join(ROOT, ".github", "agents");
const MANIFEST = join(ROOT, ".github", ".pstack-sync.json");
const ADAPTER_DOC = join(ROOT, "docs", "harness", "copilot.md");
const ADAPTER_SKILL = "pstack-copilot-adapter";
const GITHUB = "https://github.com/cursor/plugins";
// Frontmatter keys Copilot's skill schema documents (VS Code + GitHub docs). Others are dropped.
const SKILL_KEYS = new Set(["name", "description", "argument-hint", "user-invocable", "disable-model-invocation", "context", "license", "allowed-tools"]);

const args = process.argv.slice(2);
const opt = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);

function resolveUpstream() {
  const given = opt("--upstream") ?? process.env.PSTACK_UPSTREAM;
  if (given) return given;
  const dir = mkdtempSync(join(tmpdir(), "pstack-upstream-"));
  const ref = opt("--ref");
  execFileSync("git", ["clone", "--depth", "1", ...(ref ? ["--branch", ref] : []), `${GITHUB}.git`, dir], { stdio: "inherit" });
  return dir;
}

const UPSTREAM_ROOT = resolveUpstream();
const PSTACK = join(UPSTREAM_ROOT, "pstack");
const SKILLS = join(PSTACK, "skills");
if (!existsSync(SKILLS)) throw new Error(`no pstack/skills under ${UPSTREAM_ROOT}`);

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    if (name === ".DS_Store" || name === "node_modules") return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

// --- which skills use Cursor names (and so get the adapter line) -----------------------------
const TERMS = [
  /`Task`|\bTask (tool|subagent|call)/, /AskQuestion/, /\btodo ?list\b/i, /generalPurpose/,
  /poteto-agent/, /comment-sicko/, /readonly: (true|false)|readonly\/Ask/,
  /environment: "(cloud|local)"/, /cloud_base_branch/, /run_in_background/, /`resume`/,
  /file_attachments/, /\bclaude-[a-z]+-\d/, /\bgrok-\d/, /\bgpt-\d/, /inherit-parent/,
  /pstack-models\.mdc/, /\.cursor\/skills/, /\.cursor\/plugins|\.cursor-plugin/,
  /\.cursor\/rules|always-applied rule/, /agent-transcripts|\.cursor\/projects/,
  /Bugbot|Cursor [Aa]utomation|cursor\.(sh|com)\/automations|[Cc]loud [Aa]gent|built-in PR tool/,
];
const skillNames = readdirSync(SKILLS).filter((n) => existsSync(join(SKILLS, n, "SKILL.md"))).sort();

function usesCursorNames(skill) {
  const dir = join(SKILLS, skill);
  const others = skillNames.filter((n) => n !== skill).join("|");
  const route = new RegExp(`the \\*\\*(?<bold>${others})\\*\\* skill|\`/(?<command>${others})\``, "g");
  const links = (line, name) => line.includes(`(../${name}/`);
  for (const path of walk(dir).filter((p) => p.endsWith(".md"))) {
    const text = readFileSync(path, "utf8");
    if (TERMS.some((re) => re.test(text))) return true;
    for (const line of text.split("\n"))
      if ([...line.matchAll(route)].some(({ groups }) => !links(line, groups.bold ?? groups.command))) return true;
  }
  return false;
}

// --- frontmatter helpers ----------------------------------------------------------------------
function splitFrontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) throw new Error("missing frontmatter");
  return { fm: m[1], body: text.slice(m[0].length) };
}
// Top-level `key:` blocks (a block runs until the next top-level key), values kept verbatim.
function fmBlocks(fm) {
  const blocks = [];
  for (const line of fm.split("\n")) {
    if (/^[A-Za-z][A-Za-z0-9_-]*:/.test(line)) blocks.push({ key: line.slice(0, line.indexOf(":")), lines: [line] });
    else blocks.at(-1)?.lines.push(line);
  }
  return blocks;
}
const scalar = (block) => {
  const raw = block.lines.join(" ").slice(block.key.length + 1).replace(/\s+/g, " ").trim();
  if (/^>-?$|^\|-?$/.test(raw.split(" ")[0])) return raw.replace(/^[>|]-?\s*/, "");
  return raw.replace(/^(["'])([\s\S]*)\1$/, "$2");
};

const dropped = [];
const ADAPTER_LINE =
  `In GitHub Copilot, read [the Copilot adapter](../${ADAPTER_SKILL}/SKILL.md) once per session before you follow this skill. ` +
  "It maps the Cursor names in pstack skills to Copilot.";

function rewriteLinks(upstreamPath, text) {
  // upstreamPath is relative to PSTACK, e.g. skills/foo/SKILL.md
  return text.replace(/\]\(([^)\s]+)\)/g, (link, href) => {
    const target = href.replace(/[#?].*/, "");
    if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#")) return link;
    const resolved = posix.join(posix.dirname(upstreamPath), target).replace(/\/$/, "");
    if (resolved.startsWith("skills/")) return link; // same tree layout under .github/skills (links between skills keep working)
    if (!existsSync(join(PSTACK, resolved))) return link;
    const kind = statSync(join(PSTACK, resolved)).isDirectory() ? "tree" : "blob";
    return `](${GITHUB}/${kind}/main/pstack/${resolved}${href.slice(href.search(/[#?]|$/))})`;
  });
}

function convertSkill(skill) {
  const dest = join(OUT_SKILLS, skill);
  rmSync(dest, { recursive: true, force: true });
  for (const src of walk(join(SKILLS, skill))) {
    const rel = relative(SKILLS, src);
    const out = join(OUT_SKILLS, rel);
    mkdirSync(dirname(out), { recursive: true });
    if (!src.endsWith(".md")) {
      cpSync(src, out);
      chmodSync(out, statSync(src).mode & 0o777);
      continue;
    }
    let text = readFileSync(src, "utf8");
    if (rel === join(skill, "SKILL.md")) {
      const { fm, body } = splitFrontmatter(text);
      const kept = [];
      for (const block of fmBlocks(fm)) {
        if (SKILL_KEYS.has(block.key)) kept.push(...block.lines);
        else dropped.push(`${skill}: ${block.key}`);
      }
      let newBody = body;
      if (usesCursorNames(skill) && /^# /m.test(body))
        newBody = body.replace(/^(# .*)\n+/m, `$1\n\n${ADAPTER_LINE}\n\n`);
      text = `---\n${kept.join("\n")}\n---\n${newBody}`;
    }
    writeFileSync(out, rewriteLinks(join("skills", rel).split("\\").join("/"), text));
    chmodSync(out, statSync(src).mode & 0o777);
  }
}

// --- agents -----------------------------------------------------------------------------------
const AGENT_NOTES = {
  "poteto-agent":
    "In GitHub Copilot, read [the Copilot adapter](../skills/" + ADAPTER_SKILL + "/SKILL.md) first. " +
    "Find `poteto-mode` at the absolute path your parent gave you. With no path, look for `poteto-mode/SKILL.md` in `.github/skills/`, `.claude/skills/`, or `.agents/skills/` in the workspace, then in `~/.copilot/skills/` and `~/.agents/skills/`, in place of the `~/.cursor/plugins/` search below. " +
    "This file sets no `model`, so you run on the session model. Report that to your parent only if the brief asked for a specific model.",
  "comment-sicko":
    "In GitHub Copilot, read [the Copilot adapter](../skills/" + ADAPTER_SKILL + "/SKILL.md) first. " +
    "Where the text below says to run `/why` from the **why** skill, read `why/SKILL.md` in the pstack skills folder and follow it.",
};

function convertAgent(path) {
  const { fm, body } = splitFrontmatter(readFileSync(path, "utf8"));
  const blocks = fmBlocks(fm);
  const get = (k) => blocks.find((b) => b.key === k);
  const name = scalar(get("name"));
  const description = scalar(get("description"));
  for (const b of blocks) if (!["name", "description"].includes(b.key)) dropped.push(`agent ${name}: ${b.key}`);
  const note = AGENT_NOTES[name];
  if (!note) throw new Error(`no Copilot note for agent ${name}; add one to AGENT_NOTES`);
  const text =
    `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\nuser-invocable: false\ninclude-custom-instructions: true\n---\n` +
    body.replace(/^(# .*)\n+/m, `$1\n\n${note}\n\n`);
  const out = join(OUT_AGENTS, `${name}.agent.md`);
  mkdirSync(OUT_AGENTS, { recursive: true });
  writeFileSync(out, rewriteLinks(`agents/${name}.md`, text));
  return out;
}

// --- adapter skill (generated from docs/harness/copilot.md) ----------------------------------
function writeAdapterSkill() {
  const dir = join(OUT_SKILLS, ADAPTER_SKILL);
  mkdirSync(dir, { recursive: true });
  const doc = readFileSync(ADAPTER_DOC, "utf8").replace(/^# .*\n+/, "");
  const description =
    "Maps the Cursor tool, subagent, model, path, and rule names used in pstack skills to GitHub Copilot (VS Code agent mode and Copilot CLI). " +
    "Read once per session before following any pstack skill that mentions Task, AskQuestion, todolists, model slugs, or .cursor paths.";
  writeFileSync(
    join(dir, "SKILL.md"),
    `---\nname: ${ADAPTER_SKILL}\ndescription: ${JSON.stringify(description)}\nuser-invocable: false\n---\n# pstack in GitHub Copilot\n\n` +
      `<!-- Generated from docs/harness/copilot.md by scripts/sync-from-upstream.mjs. Edit that file instead. -->\n\n${doc}`,
  );
  cpSync(join(PSTACK, "LICENSE"), join(dir, "LICENSE"));
}

// --- run --------------------------------------------------------------------------------------
const previous = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8")) : { generated: [] };
for (const p of previous.generated) rmSync(join(ROOT, p), { recursive: true, force: true });

mkdirSync(OUT_SKILLS, { recursive: true });
for (const skill of skillNames) convertSkill(skill);
const agentFiles = readdirSync(join(PSTACK, "agents")).filter((f) => f.endsWith(".md")).map((f) => convertAgent(join(PSTACK, "agents", f)));
writeAdapterSkill();

const commit = (() => {
  try { return execFileSync("git", ["-C", UPSTREAM_ROOT, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(); } catch { return "unknown"; }
})();
const version = JSON.parse(readFileSync(join(PSTACK, "plugin.json"), "utf8")).version;
const generated = [
  ...skillNames.map((s) => `.github/skills/${s}`),
  `.github/skills/${ADAPTER_SKILL}`,
  ...agentFiles.map((f) => relative(ROOT, f).split("\\").join("/")),
];
writeFileSync(
  MANIFEST,
  JSON.stringify({ upstream: `${GITHUB}/tree/main/pstack`, commit, pstackVersion: version, generated }, null, 2) + "\n",
);
cpSync(join(PSTACK, "LICENSE"), join(ROOT, "LICENSE"));

console.log(`Synced pstack ${version} (${commit.slice(0, 10)}): ${skillNames.length} skills, ${agentFiles.length} agents.`);
if (dropped.length) console.log(`Dropped frontmatter keys Copilot does not document:\n  ${[...new Set(dropped)].join("\n  ")}`);
execFileSync(process.execPath, [join(ROOT, "scripts", "validate.mjs")], { stdio: "inherit" });
