---
name: claude-worker
description: Delegate coding, scaffolding, refactoring, and test-fixing tasks in Guildmark to the user's installed Claude Code CLI (`claude.exe`) using their OAuth subscription while Antigravity acts as Chief Architect, Art/UX Director, and Gatekeeper Reviewer.
---

# Claude Worker Orchestration (`claude.exe` on User Subscription)

In **Guildmark**, **Antigravity** is the **Chief Architect, Game Designer, Art/UX Director, and Gatekeeper Code Reviewer**, while **Claude Code (`claude.exe`)** acts as the high-throughput code-writing engine running on the user's Claude subscription.

## 1. Critical Execution Rules

0. **Local Windows Host Only (Cloud Remote Agent Fallback):**
   - Only use `claude.exe` when running on the local Windows workstation where `C:\Users\lkill\.local\bin\claude.exe` exists. When running inside an Antigravity Cloud **Remote Agent** sandbox on GitHub (Linux, e.g. triggered from mobile), skip `claude.exe` and perform coding, testing, and commits directly with Antigravity's native tools.
1. **Binary Path, Dual-Account Profiles & Auto-Approval Prefix:**
   - Two isolated Claude Code subscription profiles exist on this Windows workstation:
     - **Default / Auxiliary Profile (`C:\Users\lkill\.claude`):** invoke `C:\Users\lkill\.local\bin\claude.exe`
     - **Main Profile (`C:\Users\lkill\claude-main`, via `CLAUDE_CONFIG_DIR`):** invoke `C:\Users\lkill\.local\bin\claude-main.cmd`
   - Always invoke the chosen binary (`claude.exe` or `claude-main.cmd`) directly with `BypassSandbox: true` and NO leading environment variables, command substitutions `$(...)`, or shell wrappers so prefix-based auto-approval works seamlessly.
   - **Automatic Quota / 5-Hour Limit Failover:**
     - If the active Claude profile hits its 5-hour usage/rate limit (`hit your limit`, `rate_limit`, `quota`, `resets`) or the user asks to switch accounts:
       1. Check `auth status` on the alternate profile (`C:\Users\lkill\.local\bin\claude-main.cmd auth status` or `C:\Users\lkill\.local\bin\claude.exe auth status`).
       2. Inspect `git status` and `git diff` in `D:\Source\Guildmark` to handle or clean up any partial edits left by the interrupted run.
       3. Immediately switch all subsequent invocations to the other logged-in binary (`claude.exe` <-> `claude-main.cmd`) without overwriting either folder's login! (If the alternate profile shows `"loggedIn": false`, ask the user to run `claude-main auth login` or `claude auth login` once in PowerShell.)
2. **NEVER pass `--bare`:**
   - `--bare` disables OAuth / Keychain subscription reads and demands a paid `ANTHROPIC_API_KEY`. Always omit `--bare` so the user's subscription license is used.
3. **Never Collide With Active External Sessions:**
   - Before launching `claude.exe`, check `git status` and running processes/locks in `D:\Source\Guildmark` to ensure another terminal/chat is not actively editing the same files. When parallelizing independent tasks, isolate workers via `--worktree <branch-name>` and clean up merged worktrees immediately after review.
4. **Smart Subscription Quota Routing (`--model`):**
   - Use `--model sonnet` for scaffolding, UI component wiring from exact specs, translations, boilerplate, and straightforward refactors.
   - Use `--model opus` for complex deterministic simulation logic (`@guildmark/core`), graph pathfinding (`nav/`), security/protocol hardening, and tricky multi-file debugging.

## 2. Standard Task Cycle (Chief Architect -> Claude Worker -> Gatekeeper Review)

1. **Write Task Brief to File (`.tasks/<slug>.md`):**
   - Write exact acceptance criteria, file paths, interfaces, CSS/SVG tokens, and invariant tests into `D:\Source\Guildmark\.tasks\<slug>.md` (keep `.tasks/` in `.gitignore`). Passing a short prompt that points to `.tasks/<slug>.md` avoids PowerShell quoting/escaping issues.
2. **Invoke `claude.exe` on ONE Bounded Task at a Time:**
   ```powershell
   C:\Users\lkill\.local\bin\claude.exe -p --add-dir D:\Source\Guildmark --permission-mode acceptEdits --allowedTools "Read,Edit,Write,Glob,Grep,Bash" --model sonnet "Work in D:\Source\Guildmark. Read CLAUDE.md and D:\Source\Guildmark\.tasks\<slug>.md and execute only that task. Run pnpm typecheck and pnpm test before committing."
   ```
   *(Set `WaitMsBeforeAsync: 5000` and `NotificationTimeoutSeconds: 600` on `run_command` so long runs background cleanly and notify on completion.)*
3. **Mandatory Gatekeeper Audit (By Antigravity, Sandboxed):**
   - Once `claude.exe` finishes, inspect `git status`, `git log -n 2`, and `git diff` yourself.
   - Verify all `CLAUDE.md` invariants: zero `Object.prototype` hazards, zero `viewFor` leaks, immutable UI store selectors, `>= 12px` typography, `Zero CLS`, and clean visual rendering in `#gallery`.
   - If anything falls short, either apply a surgical fix directly or resume/re-prompt `claude.exe` with exact line-level feedback before unlocking the next task.
