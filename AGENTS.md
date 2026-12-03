# AGENTS.md — Antigravity & Multi-Agent Guide for Guildmark

Welcome to **Guildmark** (`@guildmark/*`) — a desktop multiplayer & singleplayer medieval craft, business-model, and dynasty strategy game built with **TypeScript, Electron, PixiJS v8 (WebGPU/WebGL), and Preact**.

Which AI subscription does what, and what to do when a limit runs out: see [`TOOLING.md`](./TOOLING.md).

Before planning, editing, or reviewing code, **always read [`CLAUDE.md`](./CLAUDE.md)** (the Engineering Constitution) alongside [`ARCHITECTURE.md`](./ARCHITECTURE.md) and [`GAME_DESIGN_CORE.md`](./GAME_DESIGN_CORE.md). Every invariant in `CLAUDE.md` applies unconditionally to all agents (Antigravity local, Antigravity Remote Agents in cloud sandboxes, and Claude Code workers).

---

## 1. Execution Modes (Desktop vs. Phone / Cloud)

Guildmark supports managing development from both your PC and your phone (`https://antigravity.google`):

1. **Local Workstation & Phone "Remote Control" Mode (Windows Host):**
   - Antigravity runs directly on the local PC (`D:\Source\Guildmark`).
   - Follow `.agents/skills/claude-worker/SKILL.md`. Antigravity is the **Chief Architect, Game Designer, Art/UX Director, and final Reviewer**: it writes task briefs into `.tasks/` (each starting with `status: pending` front matter) and ends the session. It **never launches or waits on `claude.exe`**.
   - The user runs `.\scripts\run-tasks.ps1`. It executes the briefs one by one through Claude Code, with gates, the `invariant-reviewer` subagent, one commit per task, and failover between the two Claude subscription profiles. The queue runs even if Antigravity stops on its quota.
   - Review happens per sprint over the finished commits. Problems become new fix briefs, not direct edits.
   - Manual play launchers on Windows:
     - `Guildmark.cmd` (or `.\run.ps1 play` / `pnpm play`) — incremental build check + opens the Electron desktop app.
     - `Guildmark-Quick.cmd` (or `.\run.ps1 quick` / `pnpm play:quick`) — jumps straight into Kronburg (resumes latest save or founds House Velmar).
     - `.\run.ps1 shortcut` — creates desktop shortcuts on Windows.

2. **Cloud "Remote Agents" Mode (GitHub Sandbox on `antigravity.google` when PC is OFF):**
   - Antigravity runs inside Google's Linux cloud sandbox attached directly to the GitHub repository (`VolKyl96/Guildmark`).
   - Local Windows paths (`D:\Source\Guildmark`, `claude.exe`) do **not** exist in the cloud container — **implement, typecheck, test, and build directly using Antigravity's native tools** in the checked-out repository root!
   - Always run the full verification gate before committing or opening a PR:
     ```bash
     pnpm install --frozen-lockfile
     pnpm typecheck
     pnpm test
     pnpm build
     ```

---

## 2. Non-Negotiable Architectural & UX Guardrails (Summary)

1. **Desktop-Native Only ("World-First, Zero Excel"):**
   - Never add a browser-guest mode or static HTTP server.
   - Nocturne Codex two-material UI: **Smoked Vellum (`#171310`)** for operational HUD/inspectors, **Aged Vellum (`.vellum-doc`, `#efe4cc`)** with vector **Wax Seals** strictly for charters, pacts, lineage scrolls, and year folios.
2. **Package Boundaries:**
   - `@guildmark/core`: Pure deterministic simulation (`roll(seed)`), continuous `nav/`, economy, dynasty traits, Zod schemas, `EN` + `UK` i18n. **Zero DOM, zero PixiJS, zero Node I/O, zero `Math.random()` / `Date.now()`.**
   - `@guildmark/renderer`: Pure PixiJS v8 world canvas. **Zero Preact imports.** Camera motion never re-renders Preact.
   - `@guildmark/ui`: Thin Preact overlay layer, immutable `useSelector` store, `PanelErrorBoundary` per window, `#gallery` visual fixture stand, keyboard shortcuts via `event.code` (layout-independent for `UK`/`EN`).
   - `@guildmark/desktop`: Hardened Electron shell (`contextIsolation: true`, `sandbox: true`), utility-process `GuildmarkHost` (`isLocalHost === true` exclusively on `MessagePort`), `reconnectToken` seat auth, `inviteSecret` WS gate, atomic `SaveStore` with `.prev` rotation.
3. **Typography & Bilingual Parity (`UK` + `EN`):**
   - Simultaneous Ukrainian (`uk.ts` + `uk-inflect.ts`) and English (`en.ts`) strings for every player-facing label.
   - Offline bundled Cyrillic `.woff2` fonts only (`@fontsource/*`), minimum font size `12px` (`--fs-aux: 12px`), `Zero CLS`.
