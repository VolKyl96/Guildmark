# GEMINI.md — Google Antigravity Rules for Guildmark

This repository (`Guildmark`) is configured for **Google Antigravity** across local desktop, mobile **Remote Control**, and GitHub-connected **Remote Agents** (`https://antigravity.google`).

1. **Mandatory Reading:** Always read [`AGENTS.md`](./AGENTS.md) and [`CLAUDE.md`](./CLAUDE.md) before modifying code.
2. **Environment-Aware Execution:**
   - **On Local Windows Host**: Activate the `claude-worker` skill (`.agents/skills/claude-worker/SKILL.md`). Plan work as `.tasks/` briefs for the Claude queue (`scripts/run-tasks.ps1`) and review finished commits. Never launch or wait on `claude.exe` yourself.
   - **In Cloud Remote Agent Sandbox** (Linux container connected to GitHub `VolKyl96/Guildmark`, e.g. when steered from a mobile phone with the PC off): Execute edits, `pnpm typecheck`, `pnpm test`, and `pnpm build` directly in the workspace without invoking Windows-only binaries.
3. **Pre-Commit Gate:** Never commit or push without green `pnpm typecheck`, `pnpm test`, and `pnpm build`. Keep files focused (~200–350 lines max) and communicate with the user in Ukrainian unless asked otherwise.
