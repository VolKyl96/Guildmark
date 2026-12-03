# TOOLING.md — наш AI-інструментарій і як ділити ліміти

Коротка мапа для людей і агентів: які підписки є, хто за що відповідає і що робити, коли закінчується ліміт.
Інженерні правила коду описано в [`CLAUDE.md`](./CLAUDE.md), правила для агентів — у [`AGENTS.md`](./AGENTS.md).

---

## 1. Що в нас є

| Підписка | Інструменти | Роль у Guildmark | Вікно лімітів | Де дивитись залишок |
|---|---|---|---|---|
| **Google AI Pro** (3 місяці, діє до: _уточнити_) | Antigravity (локально й Remote Agents), застосунок Gemini, Jules | **Планувальник і ревʼюер**: дизайн-документи, плани спринтів, брифи в `.tasks/`, фінальне ревʼю спринту | rolling-вікна + тижнева квота, ліміти часто змінюються | Antigravity → налаштування квоти |
| **Claude Code Pro — акаунт A** (профіль `~/.claude`, `claude.exe`) | Claude Code CLI і desktop | **Основний виконавець**: черга `scripts/run-tasks.ps1`, інтерактивні сесії | 5 годин + тижневий | `/usage` у Claude Code |
| **Claude Code Pro — акаунт B** (тимчасово, профіль `~/claude-main`, `claude-main.cmd`) | Claude Code CLI | **Резервний виконавець**: черга переходить на нього, коли A вичерпав ліміт | 5 годин + тижневий | `claude-main` → `/usage` |
| **ChatGPT Go** | ChatGPT, Codex CLI (`codex`, лише локально, без cloud-задач) | **Друга думка і запасний виконавець**: незалежне ревʼю диффа, дрібні задачі, коли обидва Claude на ліміті | 5 годин (спільне з ChatGPT) + тижневий | `/status` у Codex CLI |
| **Локально, безкоштовно** | Ollama (Qwen3 30B, Gemma 4 12B, MamayLM і Lapa для української), ComfyUI Flux (`D:\Source\ImagePipeline`), audio-studio MCP (Stable Audio) | Чернетки тексту, концепт-арти, іконки, текстури, музика й SFX | без лімітів (тільки GPU) | — |

Акаунти не використовуються одночасно: Claude A і B працюють **по черзі** (A → B).

---

## 2. Хто що робить (конвеєр)

```
Antigravity (Google AI Pro)          Claude Code (A → B)               Antigravity / Codex
  дизайн + план спринту   ──►  .tasks/*.md  ──►  run-tasks.ps1  ──►  commit  ──►  ревʼю спринту
  брифи status: pending        (черга)          гейти + invariant-reviewer         → fix-брифи
```

1. **Планування — Antigravity.** Пише `SPRINT_NN_DESIGN.md` / `SPRINT_NN_PLAN.md` і брифи `.tasks/<sprint>-task-NN-<slug>.md` із front matter `status: pending` і `model: sonnet|opus`, після чого завершує сесію. Claude не запускає й не чекає на нього (див. `.agents/skills/claude-worker/SKILL.md`).
2. **Виконання — Claude Code.** Людина запускає `.\scripts\run-tasks.ps1`. Кожна задача отримує один коміт після зелених `typecheck/test/build` і перевірки субагентом `invariant-reviewer`. Стан черги: `.\scripts\run-tasks.ps1 -List`.
3. **Ревʼю — Antigravity раз на спринт** (коли є квота) або **Codex** як незалежна друга думка. Знайдені проблеми оформлюються новими брифами, а не прямими правками коду.

---

## 3. Що робити, коли закінчився ліміт

| Ситуація | Дія |
|---|---|
| Antigravity впав або вичерпав квоту | Нічого не ламається: черга Claude працює далі. Нові плани чекають на скидання квоти, або їх можна написати в Claude Code (план-режим) чи в ChatGPT. |
| Claude A на ліміті | Черга сама переходить на B. |
| Claude A і B на ліміті | Черга зупиняється (exit 2) і після скидання продовжує ту саму задачу. Поки що можна віддати невелику задачу Codex (нижче). |
| Тижневий ліміт Claude | Перемикання не допоможе. Плануйте важкі спринти (`model: opus`) на початок тижня. |
| Усе хмарне вичерпано | Локальні моделі для чернеток, текстів, асетів і звуку. |

**Codex як запасний виконавець** (читає `AGENTS.md`, той посилає на `CLAUDE.md`):

```powershell
codex exec "Read AGENTS.md and CLAUDE.md, then execute only the task in .tasks/<slug>.md. Run pnpm typecheck, pnpm test and pnpm build until green, then commit."
```

Після цього вручну поставте брифу `status: done`, а перед злиттям проженіть субагента `invariant-reviewer` у Claude Code.

**Codex як друга думка по диффу:**

```powershell
codex exec "Review git diff HEAD~1 against the invariants in CLAUDE.md section 2. Report only concrete violations with file:line."
```

---

## 4. Як економити ліміти

- **Правильна модель.** `model: sonnet` для UI-вайрингу, перекладів і рендер-полішу. `opus` лише для `@guildmark/core`, `nav/`, протоколу й безпеки.
- **Маленькі брифи.** Один бриф — до ~15 файлів і один коміт. Великі задачі частіше впираються в ліміт посередині.
- **Чернетки локально.** Lore, назви, описи предметів і списки асетів спершу пише Qwen або MamayLM, а Claude тільки редагує. Українська локальних моделей ненадійна, тож фінальний `uk.ts` завжди перевіряє Claude.
- **Асети локально.** Концепт-арти й іконки генеруйте через ComfyUI Flux (скіл `local-ai`), музику й SFX — через audio-studio MCP. Хмарні ліміти на це не витрачаються.
- **Ревʼю раз на спринт**, а не після кожної задачі: гейти й `invariant-reviewer` уже стоять у черзі.

---

## 5. Коли щось зміниться

Закінчилась чи додалась підписка або змінились ліміти? Оновіть таблицю в розділі 1 і за потреби профілі в `scripts/run-tasks.ps1` (`$Profiles`).
Не записуйте сюди email, токени чи інші облікові дані: репозиторій синхронізується з GitHub.
