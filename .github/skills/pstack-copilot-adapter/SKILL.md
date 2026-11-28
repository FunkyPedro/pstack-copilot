---
name: pstack-copilot-adapter
description: "Maps the Cursor tool, subagent, model, path, and rule names used in pstack skills to GitHub Copilot (VS Code agent mode and Copilot CLI). Read once per session before following any pstack skill that mentions Task, AskQuestion, todolists, model slugs, or .cursor paths."
user-invocable: false
---
# pstack in GitHub Copilot

<!-- Generated from docs/harness/copilot.md by scripts/sync-from-upstream.mjs. Edit that file instead. -->

pstack skills use Cursor names. In GitHub Copilot (VS Code agent mode, Copilot CLI, and the Copilot app), read this file once per session, then map each Cursor name in a skill with the tables below. `<pstack>` means the folder that holds the pstack skill folders: `.github/skills/` in a repository, or `~/.copilot/skills/` for a user install (Copilot also reads `.claude/skills/` and `.agents/skills/`). If a Cursor field has no row, drop it and say so. Never pass a field or value the tool schema rejects.

This adapter follows the shape of pstack's [Claude Code adapter](https://github.com/cursor/plugins/blob/main/pstack/docs/harness/claude-code.md). Every Copilot fact below was checked against the GitHub and VS Code docs listed under [Sources](#sources). Rows marked **Unverified** come from third-party write-ups or from inference, and need a test in your own build before you rely on them.

Copilot's customization docs are split by harness. VS Code can run the **Copilot** harness or the deprecated **Local** harness, and Copilot CLI and the Copilot app have their own runtime. This file says "VS Code" for the Copilot harness in VS Code, and "CLI" for Copilot CLI. Where the Local harness differs, the note says so. A tool or field that one surface lacks is dropped, as the first paragraph says.

## Tools

| Cursor | GitHub Copilot |
| --- | --- |
| `Task` | Delegate to a subagent. **VS Code:** ask for a subagent in plain words, such as "Use a subagent to ...", or name a custom agent. The Copilot harness uses a native `task` tool; the Local harness uses `agent/runSubagent`, which is not portable. Give a custom agent the `agent` tool alias if it must delegate. **CLI:** the `task` tool runs subagents, with `list_agents`, `read_agent`, and `write_agent` to follow them. Subagents get only the brief you write, never the chat history, so put everything they need in it. |
| `AskQuestion` | **VS Code:** `vscode/askQuestions` (1-4 questions with single-select, multi-select, or free text). It is gated behind the `chat.askQuestions.enabled` setting, so it can be absent. List `vscode/askQuestions` in a custom agent's `tools` to use it there. **CLI:** `ask_user`, which is absent under `--no-ask-user` (and may be unusable in non-interactive runs; **Unverified**). When the tool is absent, ask in plain text and wait for the answer. |
| Open a todolist, or copy steps into the todolist tool | **VS Code:** the `todo` tool alias (`#todos` in chat). Use it if the session offers it. **CLI:** I found no documented todo tool in the CLI's tool list. Keep the list in your reply and update it at each phase. |
| Run another pstack skill (`/name` or "the **name** skill") | `Read` `<pstack>/<name>/SKILL.md` and follow it. pstack sets `disable-model-invocation: true` on almost every skill, so the agent cannot auto-load it; a user types `/<name>` instead. Do not rely on the CLI `skill` tool or on auto-loading to start one. When you tell the user to type it, write `/<name>`. |
| `Grep`, `Glob` | **VS Code:** the `search` tool alias (`search/textSearch`, `search/fileSearch`, `search/codebase`). **CLI:** `grep` and `glob`. If the session has neither, use the shell with `rg`. |
| `WebSearch`, `WebFetch` | The `web` tool alias (VS Code) or `web_fetch` (CLI). |
| `Shell`, `Read`, `StrReplace`, `Write` | The `execute`, `read`, and `edit` tool aliases. |

## Subagent fields

Copilot's `task` delegation takes a plain-language brief plus, optionally, a named custom agent. The VS Code docs do not list per-call fields like Cursor's `Task`, so most Cursor fields have no equivalent and are dropped.

| Cursor | GitHub Copilot |
| --- | --- |
| `subagent_type: generalPurpose` | The default agent: delegate with no agent name. **CLI:** the built-in `general-purpose` agent. |
| `poteto-agent`, `comment-sicko` | The custom agents `poteto-agent` and `comment-sicko` in `.github/agents/` (or `~/.copilot/agents/`). Name them in the brief: "Use the poteto-agent subagent to ...". |
| The `model:` line in `poteto-agent`'s file | Cursor slug, so the Copilot copy of the file leaves `model` out and runs on the session model. See Models. |
| `is_background: true` in an agent file | Drop it. The Copilot agent schema has no such field. |
| `readonly: true` | The custom agent `pstack-readonly` (`tools: ['read', 'search']`). Tool limits, not the brief, enforce read-only, and the brief also says "do not edit files". Check `git status` afterward. **CLI:** the built-in `explore` agent is also a read-only research helper. |
| `readonly: false` | The default agent (`general-purpose` in the CLI). It keeps the session's MCP servers. |
| `environment: "cloud"` | Copilot has no per-call cloud switch. Use a separate git worktree per worker and name the branch or commit it starts from. VS Code can start a nested session with its own worktree. Delegating to the Copilot cloud agent is a different product and is **not** a drop-in. |
| `environment: "local"` | Omit. |
| `cloud_base_branch: <b>` | Tell the worker to check out `<b>` first. |
| `run_in_background: true` | Omit in VS Code, where the main agent delegates and waits for the result, and parallel subagents run when you ask for them in one message. **CLI:** `read_agent` checks a background agent. **Unverified:** a `mode: background` argument on the `task` tool, which comes from a third-party analysis of the CLI. |
| `resume` | Spawn a new subagent and paste the earlier result into its brief. **CLI:** `write_agent` can message an agent that is still running. VS Code subagents are stateless, so follow-up work needs a new invocation. |
| `file_attachments` | List the paths in the brief. |
| Nested subagents (a subagent spawning subagents) | Off by default in the Local harness (`chat.subagents.allowInvocationsFromSubagents`, depth cap 5). In the CLI the depth cap is `COPILOT_SUBAGENT_MAX_DEPTH` (documented default 4). Keep the fan-out one level deep unless the session allows more. |
| Repository instructions inside the subagent | **CLI:** a custom subagent does not get repository custom instructions by default. The pstack agents set `include-custom-instructions: true` so they do. VS Code drops that field when it converts an agent for the Copilot runtime, so say "read `.github/copilot-instructions.md` and `AGENTS.md`" in the brief if it matters. |

## Models

Cursor skills name models with Cursor slugs such as `claude-opus-5-5-xhigh-fast`. Copilot cannot take a model and effort on each delegation the way Cursor's `Task` does. What it can do:

| Where | How a subagent gets a model |
| --- | --- |
| VS Code, Copilot harness | A custom agent's `model` (a name or an ordered list) and `reasoning-effort` frontmatter. Selecting the agent applies the first available model. `model-policy: required` blocks other choices for an agent you select, but VS Code does not forward `model-policy` when it converts an agent for the Copilot runtime. **Unverified:** whether a subagent run of that agent honors its `model` in every build, because the docs describe the picker case and only say "use the `model` field" for subagents. |
| VS Code, Local harness | A model you name in the delegation prompt wins over the agent's `model`. The request is checked against the main model's cost tier. The Local harness is deprecated. |
| CLI | Order, highest first: a per-call value, the `subagents` override in `~/.copilot/settings.json` (set it with `/subagents` or `/agents`), the agent file's `model`, then the session model. `--model` sets the session model, and an explicit `--model` beats an agent's `model` unless the agent sets `model-policy: required`. The `/subagents` picker documents "Inherit session model" and `modelPolicy`. **Unverified:** a `model` argument on each `task` call, which comes from a third-party analysis. Auto model selection overrides all of it. |

So, in practice:

| Cursor | GitHub Copilot |
| --- | --- |
| `claude-<family>-<version>-<effort>[-fast]`, such as `claude-opus-5-5-xhigh` | Do not pass the slug. The Copilot model names and IDs differ, and an unknown value is ignored or rejected. Drop `-fast`. Run the role on the session model, and tell the user once: "Copilot cannot pick a model per subagent here, so this role runs on the session model." If the user wants a specific model, they put it in the `model` line of the role's agent file, as the next rows say. |
| A `gemini-*` or other non-Claude slug | Same: run on the session model and say so. Multi-model panels (see `arena`, `swarm`, `interrogate`) collapse to one model unless the user has set up several agent files, each with its own `model`. |
| `auto` or `inherit-parent` | Omit `model`. This is Copilot's default. |
| Effort (`xhigh`, `high`, and so on) | VS Code: `reasoning-effort` in the agent file, if the model supports it, and the user can change it in the model picker. CLI: `--effort` (`low`, `medium`, `high`, `xhigh`, `max`) sets the session value, and sub-agents may inherit it. Never write a level above `xhigh`. |
| The `pstack-models.mdc` rule, `~/.cursor/rules/pstack-models.mdc` | `~/.copilot/instructions/pstack-models.instructions.md`. Copilot reads `~/.copilot/instructions/**/*.instructions.md` at user level. Read the file at the start of the session if its role lines are not already in context, and **Unverified:** that the VS Code Copilot harness includes it on every request. If the file or a role's line is missing, run the role on the session model. |
| A role value `<model> <effort>`, such as `opus high` | Treat the role line as the user's intent. Apply it by editing the `model` and `reasoning-effort` lines of the agent file for that role (`poteto-agent` for the code roles), or by asking the user to select that model. Never invent a model name. |

## setup-pstack

Follow `setup-pstack` with these changes. Copilot has no per-delegation model argument, so the rule it writes is advisory, and the skill must say what happened.

- Detect. List the models the session offers: the VS Code model picker, or `/model` in the CLI. Copilot has no tool that lists them to the agent, so ask the user to paste the names if you cannot see them. Never write a model you have not confirmed. `inherit-parent` and `auto` are always valid. An effort is one of `low`, `medium`, `high`, `xhigh`. The effort is the last token, so the budget step works as written.
- Defaults. Map each default slug with the Models table: every Claude or Gemini default becomes `inherit-parent` unless the user names a Copilot model for it.
- Write. Write `~/.copilot/instructions/pstack-models.instructions.md` with this frontmatter, then the comment lines, the `# budget` line, and one line per role from step 5. Overwrite the whole file. Never put the role lines in `copilot-instructions.md` or `AGENTS.md`.

```
---
description: pstack per-role model choices (advisory in Copilot)
applyTo: '**'
---
```

- Apply. After the write, offer once to copy the `feature, refactoring` role's model and effort into the `model` and `reasoning-effort` lines of `poteto-agent`'s agent file, and to leave the other roles on the session model. Do this only when the user says yes.
- Confirm. Tell the user the rule was written, that it applies to new sessions, and which roles Copilot cannot enforce.

## Paths

| Cursor | GitHub Copilot |
| --- | --- |
| `.cursor/skills/`, `~/.cursor/skills/` | `.github/skills/`, `~/.copilot/skills/`. Copilot also reads `.claude/skills/` and `.agents/skills/` (and `~/.agents/skills/`). |
| Cursor agents in the plugin's `agents/` folder | `.github/agents/*.agent.md`, `~/.copilot/agents/*.agent.md`. VS Code also reads `.claude/agents/*.md` in Claude's format. |
| `~/.cursor/plugins/`, `.cursor-plugin/plugin.json` | No equivalent for this repository. Search `.github/skills/`, `~/.copilot/skills/`, `.claude/skills/`, and `.agents/skills/` for the skill instead. |
| `.cursor/rules/*.mdc`, always-applied rules | `.github/copilot-instructions.md` or `AGENTS.md` for project-wide rules, and `.github/instructions/*.instructions.md` with `applyTo` for rules scoped to files. Copilot never reads `.mdc` files. The model rule is the exception: see Models. |
| `https://github.com/cursor/plugins/blob/main/pstack/<path>` | `<pstack>/<path>` when that file exists. The skills read `<name>/SKILL.md`, its playbooks, and its scripts locally. The guide and README are not copied, so give the user the URL when they need one. |
| Transcripts in `~/.cursor/projects/<slug>/agent-transcripts/` | **CLI:** session history lives under `~/.copilot/session-state/` (plus a `session-store.db` SQLite file), and the file format is **Unverified** here. **VS Code:** I found no documented transcript folder. When a skill needs the transcript (`recall`, `reflect`, `automate-me`, `show-me-your-work`), say `Skipped in Copilot: transcript read. Copilot does not expose chat transcripts at a documented path.` and ask the user to paste or export the part you need. Read only the current workspace's session, never the other sessions. |
| `<pstack>/skills/<name>/` in a skill's own text | `<pstack>/<name>/`. |

## Custom agents

pstack's two agents are `poteto-agent` and `comment-sicko`. This repository converts them to `.github/agents/*.agent.md`. The conversion keeps `name`, `description`, and the body, drops `is_background` and the Cursor `model` slug, and adds `user-invocable: false` (they are subagents), `include-custom-instructions: true`, and a short note on locating `poteto-mode`. `pstack-readonly` is new in this repository. The Copilot agent schema accepts `name`, `description`, `tools`, `model`, `model-policy`, `reasoning-effort` (VS Code), `user-invocable`, `disable-model-invocation`, `target`, `mcp-servers`, and `metadata`. The editor flags `handoffs`, `agents`, `argument-hint` and `advancedOptions` as unsupported for the Copilot target, so none of them is used.

## Cursor-only features

Copilot has no Cursor Automations, Bugbot, Cursor cloud agents, or Cursor built-in PR tool. When a step needs one, put one line in your reply, `Skipped in Copilot: <step>. <reason>.`, then go on to the next step. Do not stop, ask, or retry. When a later step needs what the skipped step made, such as a URL or a key, leave a placeholder and name it in the line.

| Cursor | GitHub Copilot |
| --- | --- |
| Cursor Automations: routines, `update_state` routine calls, `api2.cursor.sh/automations` webhooks, routine wakes, and `SendToUser` secret requests | Skip with the line. `make-bot-ui` is built on these webhooks and is not usable in Copilot. |
| Bugbot | Bugbot comments on a GitHub PR are ordinary review threads, so triage them with the forge command that the step gives. Skip a step that starts, waits for, or configures Bugbot when the PR has no Bugbot check or comment. Copilot's own PR review is a separate product that these steps do not drive. |
| Cursor cloud agents | `environment: "cloud"` maps to a worktree, as in Subagent fields. Skip a step that needs the cloud agent itself, such as its dashboard status or its own machine. |
| A built-in PR tool | Use the forge command that the step gives, such as `gh pr create`. That is not a skip, so write no line. |
| `/setup-pstack` auto-detecting models | Not available. See setup-pstack. |

## What still works in full

The principle skills (`principle-*`), `correct`, `tdd`, `unslop`, `no-comments`, `blast-radius`, `bro`, `sharpen`, `reframe`, `teach`, `technical-writing`, `typescript-best-practices`, `statechart`, and the verification-skill generators need no mapping beyond the Tools table. `poteto-mode` works with one model and one-level delegation. `arena`, `swarm`, `interrogate`, and the other multi-model panels run, but the panel is the session model repeated, so it loses the cross-model diversity that is the reason they exist.

## Sources

Checked on 2026-11-28.

- VS Code: [custom agent file reference](https://code.visualstudio.com/docs/agents/reference/custom-agent-file-reference), [subagents](https://code.visualstudio.com/docs/agents/run/subagents), [agent skills](https://code.visualstudio.com/docs/agent-customization/agent-skills), [custom instructions](https://code.visualstudio.com/docs/agent-customization/custom-instructions) and [reference](https://code.visualstudio.com/docs/agents/reference/custom-instructions-reference), [tools reference](https://code.visualstudio.com/docs/agents/reference/tools-reference), [v1.109 release notes (askQuestions)](https://code.visualstudio.com/updates/v1_109).
- GitHub Docs: [Copilot CLI skills](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-skills), [Copilot CLI custom agents](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/create-custom-agents-for-cli), [custom agents configuration](https://docs.github.com/en/copilot/reference/custom-agents-configuration), [about custom agents](https://docs.github.com/en/copilot/concepts/agents/copilot-cli/about-custom-agents), [CLI command reference](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference), [CLI configuration directory](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-config-dir-reference).
- Third-party, used only for the rows marked **Unverified**: [Copilot CLI agent and task orchestration](https://copilot-cli.genisisiq.com/06-agents-automation/agent-task-orchestration/), [Copilot CLI subagents and model resolution](https://getagenttools.com/blog/copilot-cli-subagents/).
