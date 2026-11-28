# pstack-copilot

[pstack](https://github.com/cursor/plugins/tree/main/pstack) for GitHub Copilot.

pstack is [poteto](https://x.com/poteto)'s (Lauren Tan's) set of agent skills for rigorous engineering: `poteto-mode`, the `principle-*` skills, `correct`, `tdd`, `arena`, `swarm`, and about fifty more. It is written for Cursor, with a Claude Code port upstream. This repository adds the missing Copilot port: the skills in Copilot's skill folders, the two pstack agents as Copilot custom agents, and an adapter that maps each Cursor tool, subagent field, model, and path to its Copilot equivalent.

All credit for the skills goes to poteto and the upstream project. This repository only converts them. See [NOTICE](NOTICE) and [LICENSE](LICENSE) (MIT, Copyright (c) 2026 Lauren Tan). Upstream: <https://github.com/cursor/plugins/tree/main/pstack>.

Built from pstack 0.15.48 (upstream commit `b7b93c36be`). The exact version is in [`.github/.pstack-sync.json`](.github/.pstack-sync.json).

## What is in here

| Path | What |
| --- | --- |
| `.github/skills/<name>/` | All 59 pstack skills, with their playbooks and scripts, plus `pstack-copilot-adapter` |
| `.github/agents/` | `poteto-agent` and `comment-sicko` (converted), and `pstack-readonly` (new, a read-and-search-only helper) |
| `.github/copilot-instructions.md` | Tells Copilot to read the adapter once per session |
| `docs/harness/copilot.md` | The adapter: Cursor name to Copilot name, in tables |
| `scripts/sync-from-upstream.mjs` | Regenerates the copied files from upstream |
| `scripts/validate.mjs` | Checks every skill and agent file |

## Install

Copilot reads skills from `.github/skills/` (project) and `~/.copilot/skills/` (user). It also reads `.claude/skills/` and `.agents/skills/`. Skills follow the [Agent Skills](https://agentskills.io) layout, and Copilot reads them in VS Code agent mode and in Copilot CLI.

**In one repository:**

```bash
git clone https://github.com/FunkyPedro/pstack-copilot /tmp/pstack-copilot
cp -R /tmp/pstack-copilot/.github/skills /tmp/pstack-copilot/.github/agents your-repo/.github/
cp /tmp/pstack-copilot/.github/copilot-instructions.md your-repo/.github/   # or merge it into yours
cp -R /tmp/pstack-copilot/docs your-repo/                                    # optional: the adapter also ships as a skill
```

**For all your repositories:**

```bash
mkdir -p ~/.copilot/skills ~/.copilot/agents
cp -R /tmp/pstack-copilot/.github/skills/* ~/.copilot/skills/
cp /tmp/pstack-copilot/.github/agents/*.agent.md ~/.copilot/agents/
```

The skills link to each other and to `pstack-copilot-adapter` by relative path, so keep the skill folders together. Then start a new chat, type `/` and pick `/poteto-mode` before your task, and run `/setup-pstack` once. In VS Code, run **Chat: Open Customizations** to check that Copilot sees the skills and agents. In the CLI, `/skills list` and `/agent` show them.

pstack skills set `disable-model-invocation: true`, so Copilot never starts one by itself. You start each with `/<name>`.

## What works, and what is reduced

| Works as upstream | Reduced in Copilot |
| --- | --- |
| The `principle-*` skills, `correct`, `tdd`, `unslop`, `no-comments`, `blast-radius`, `bro`, `sharpen`, `reframe`, `teach`, `technical-writing`, `why`, `how`, `statechart`, `architect`, the verification-skill generators. These are instructions, and need only the tool names mapped. | **`arena`, `swarm`, `interrogate`, and the multi-model panels in `poteto-mode`.** Copilot cannot choose a model and effort for each subagent the way Cursor does, so a panel of three models becomes the session model run three times. They still run, with less cross-model value. `swarm` has no cloud workers, so it uses git worktrees. |
| `poteto-mode` and its playbooks, with the session model and one level of delegation. | **`setup-pstack`.** It writes `~/.copilot/instructions/pstack-models.instructions.md`, which is advisory, because Copilot cannot enforce the per-role models. It can copy one role's model into `poteto-agent`'s agent file. |
| | **`recall`, `reflect`, `automate-me`, `show-me-your-work`** need chat transcripts, and Copilot has no documented transcript folder. They skip that step and ask you to paste what they need. |
| | **`make-bot-ui`** and anything built on Cursor Automations, Bugbot, or Cursor cloud agents are skipped with a one-line note. |
| | `typescript-best-practices` loses its `paths` auto-activation, which Copilot skills do not document. Start it with `/typescript-best-practices`, or add a `.github/instructions/*.instructions.md` file with `applyTo` that points to it. |

The adapter marks every Copilot fact it could not confirm in the official docs as **Unverified**. The main ones are whether a subagent honors a custom agent's `model` in every build, a per-call `model` on the CLI `task` tool, the CLI's session-state format, and whether user-level instruction files load on every request.

## Update from upstream

```bash
git clone --depth 1 https://github.com/cursor/plugins /tmp/cp
node scripts/sync-from-upstream.mjs --upstream /tmp/cp    # omit --upstream to clone into a temp dir
git diff --stat && git commit -am "Sync pstack from upstream"
```

Needs Node 18 or later. The script deletes and regenerates what it generated before (tracked in `.github/.pstack-sync.json`), converts the files, rewrites relative links that point outside the skills folder to upstream GitHub URLs, writes the adapter skill from `docs/harness/copilot.md`, and then runs `scripts/validate.mjs`. A new Cursor term upstream may need a new row in `docs/harness/copilot.md`; edit that file by hand, then sync again.

## Checks

`node scripts/validate.mjs` checks, for every skill: `name` is lowercase hyphen words, at most 64 characters, and equals the folder name; `description` exists and is at most 1024 characters; only documented frontmatter keys are present; and every relative link resolves. It also checks the agent files against the Copilot agent schema. The reference validator from agentskills.io (`skills-ref validate`) reports only that `disable-model-invocation` and `user-invocable` are not in the base spec. VS Code documents both for Copilot skills, so they are kept.

## License

MIT. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
