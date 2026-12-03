---
name: claude-worker
description: Plan Guildmark work as task briefs in .tasks/ for the Claude Code queue (scripts/run-tasks.ps1), and review finished commits. Antigravity plans and reviews; it never launches or waits on claude.exe.
---

# Planner -> Claude Queue -> Reviewer

**Antigravity** is the Chief Architect, Game Designer, Art/UX Director and final Reviewer.
**Claude Code** executes briefs through `scripts/run-tasks.ps1`, a queue that runs on its own.

Antigravity sessions stay short so they fit the Google AI Pro quota: write the briefs, then end the session.
**Never start `claude.exe`, never wait for it, never poll the queue.** If Antigravity stops, whether from a limit or a crash, the queue keeps going.

## 1. Planning: write briefs

One file per bounded task: `D:\Source\Guildmark\.tasks\<sprint>-task-<NN>-<slug>.md` (`.tasks/` is gitignored).
The queue runs pending briefs in **file-name order**, so number them in the order they depend on each other.

Every brief MUST start with this front matter, or the queue ignores it:

```markdown
---
status: pending
model: sonnet
---
# Sprint NN — Task N: <title>
```

- `model: opus` for deterministic simulation (`@guildmark/core`), `nav/`, protocol and security hardening, and tricky multi-file work. `model: sonnet` for UI wiring from exact specs, translations, renderer polish, and straightforward refactors.
- Body: exact deliverables, file paths, interfaces, CSS/SVG tokens, invariant tests to add, and which plan checkboxes to tick (`SPRINT_NN_PLAN.md`, `ROADMAP.md`).
- One brief = one commit. Split anything bigger than about 15 files.
- Do not write `status: in_progress`, `done` or `failed` yourself. Only the queue sets those.

When the briefs are written, tell the user to run `.\scripts\run-tasks.ps1`, then end the session.

## 2. What the queue does (for reference only, do not run it)

For each pending brief, the queue:
1. Runs Claude Code on the brief.
2. Claude runs `pnpm typecheck`, `test` and `build`, plus the `invariant-reviewer` subagent, and makes one commit.
3. The queue re-checks the gates on its own and sets `status: done` with `result: commit <hash>`, or sets `status: failed` with a reason and stops.

Two more behaviours:
- When one Claude profile hits its 5-hour or weekly limit, the queue switches to the other. When both are limited, it exits and resumes the same task on the next run.
- `.\scripts\run-tasks.ps1 -List` shows each brief's status. Logs are in `.tasks/logs/`.

## 3. Review (optional, when the quota allows)

Review per sprint, not per task. Start from `.\scripts\run-tasks.ps1 -List` (read-only) and `git log`/`git diff` for the commits it names.

1. Check the `CLAUDE.md` invariants: no `Object.prototype` hazards, no `viewFor` leaks, immutable `useSelector` store, `>= 12px` type, Zero CLS, EN + UK parity, and design fidelity to the sprint's DESIGN doc.
2. For each problem, write a new fix brief (`status: pending`) with line-level feedback instead of editing code. For a `failed` brief, read its `result:` and `.tasks/logs/<slug>.*.log`, then fix the brief and set it back to `pending`. Resetting a failed brief to `pending` is the only status change Antigravity makes.

## Cloud Remote Agent mode (no Windows PC)

`claude.exe` and the queue do not exist in the GitHub sandbox. Implement, typecheck, test and build directly with Antigravity's own tools, as described in `AGENTS.md`.
