# pstack for GitHub Copilot

The skills in `.github/skills/` and the agents in `.github/agents/` are poteto's pstack, written for Cursor. They use Cursor names for tools, subagent fields, models, and paths.

- Before you follow any pstack skill, read `docs/harness/copilot.md` once per session (the same text ships as the `pstack-copilot-adapter` skill when only `.github/skills/` is installed). Map each Cursor name with its tables. If a Cursor field has no row, drop it and say so.
- To run another pstack skill, read its `SKILL.md` from `.github/skills/<name>/` and follow it.
- Copilot cannot pick a model per subagent. Do not pass Cursor model slugs. Run on the session model and say so once.
- When a step needs Cursor Automations, Bugbot, or Cursor cloud agents, write one line, `Skipped in Copilot: <step>. <reason>.`, and go on.
