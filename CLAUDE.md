# CLAUDE.md — Engineering Constitution of Guildmark

Welcome to **Guildmark** (`@guildmark/*`) — a desktop multiplayer & singleplayer medieval craft, business-model, and dynasty strategy game built from the ground up with **TypeScript, Electron, PixiJS v8 (WebGPU/WebGL), and Preact**.

Read this entire file before writing or reviewing any code. Every rule below exists to prevent the architectural traps discovered in the legacy prototype (`D:\Source\FamilyTree`, which may be read ONLY as a historical reference — never copy legacy technical debt into `Guildmark`).

---

## 1. Core Architectural Philosophy

1. **Desktop-Native Game, Never a Webpage ("World-First, Zero Excel"):**
   - Every player runs the installed **Guildmark** desktop application. There is **no** browser-guest mode, **no** static HTTP file server (`web.ts` does not exist here), and **no** split "light vs HD" asset set.
   - **85% of gameplay happens visually in the living PixiJS town scene** (workshops visibly operating in courtyards, customers queueing at doors, carts moving smoothly along streets, warm window & lantern lights at dusk).
   - UI overlays follow the **Nocturne Codex** two-material language: **Smoked Vellum (`#171310`)** with hairline gold leaf and vermilion rubrics `¶` for operational HUD/inspectors, and **Aged Vellum (`.vellum-doc`, `#efe4cc`)** with real vector **Wax Seals** reserved strictly for true documents (pacts, decrees, lineage scrolls, year folios).

2. **Strict Separation of the Four Packages (`packages/*`):**
   - `packages/core` (`@guildmark/core`): Pure, deterministic simulation, continuous navigation (`nav/`), workshop/economy models, dynasty genetics/traits, bot archetypes, Zod network protocol, and `EN`/`UK` localization tables. **Zero DOM, zero PixiJS, zero Node I/O.**
   - `packages/renderer` (`@guildmark/renderer`): Pure **PixiJS v8** world canvas (terrain, water, Y-sorted buildings/citizens/carts, 2D night lightmap, weather, smooth camera). **Zero Preact imports.** Camera pan/zoom runs at display refresh rate inside PixiJS and NEVER triggers Preact UI re-renders.
   - `packages/ui` (`@guildmark/ui`): Thin Preact overlay layer ("Nocturne Codex"), immutable selector-based store, granular `ErrorBoundary` wrappers, WebAudio tactile foley bus, town editor (`#editor`), and visual state gallery (`#gallery`).
   - `packages/desktop` (`@guildmark/desktop`): Electron main + preload + utility-process simulation host, encrypted/authenticated game-only WebSocket tunnel (`cloudflared`), `guildmark://` invite URI handler, single-owner atomic save store, and auto-updater.

---

## 2. Non-Negotiable Security, Sync & Simulation Invariants

1. **Authentication & Transport Isolation:**
   - Public `playerId` (visible in world/lobby state) MUST NEVER act as a session credential.
   - Seat ownership and reconnection require a private 256-bit `reconnectToken` issued only in `welcome` and never broadcast to other players.
   - Host privileges (`startGame`, `setPace`, lobby config, dev console) are cryptographically bound to the local `MessagePort` (`isLocalHost === true`); remote tunnel sockets can never claim host or kick an active seat without its `reconnectToken`.
   - Tunnel invites carry a per-session `inviteSecret` (`guildmark://join/<host>?t=<secret>`), verified on WebSocket upgrade alongside message size (`<= 16 KB`), rate limits, and `bufferedAmount` backpressure.

2. **Protocol & Object-Key Safety:**
   - Every network and IPC boundary validates inputs with Zod (`packages/core/src/protocol/`).
   - Entity IDs MUST match `/^[A-Za-z0-9:_-]{1,64}$/` and explicitly reject `Object.prototype` keys (`__proto__`, `constructor`, `prototype`, `toString`, `valueOf`). All dynamic dictionary lookups use `Object.hasOwn(map, key)`.
   - All numeric inputs MUST specify `.finite()` and explicit `.min()` / `.max()` bounds.

3. **Deterministic Simulation & True Secrecy (`viewFor`):**
   - Simulation steps use deterministic PRNG (`roll(seed)`). Never call `Math.random()` or `Date.now()` inside `packages/core`.
   - Any gameplay roll that players must not pre-compute (year disasters, worker traits, child heredity, night intrigue, bot decisions) MUST mix `world.secret` (`hiddenSeed`), which never leaves the host.
   - `viewFor(world, viewerDynastyId)` operates on an **explicit allowlist mindset**: rival bags, night stamina drops, queued secret plans, active plots, and unrevealed year disasters never cross the wire.
   - **Action Escrow Rule:** Any action taking `duration > 0` commits its outcome at completion (`endAt`), escrowing inputs on the active task so cancelling never grants instant zero-time rewards or silently destroys items.

4. **Client Performance & Resilience:**
   - Store state updates are **strictly immutable** (`state = { ...state, ...patch }`). Components subscribe via narrow selectors (`useSelector`), never root-wide re-renders on high-frequency events.
   - Every top-level window (`Book`, `Inspector`, `Scene`, `Modal`) is wrapped in a `PanelErrorBoundary` so a render bug closes only that panel instead of crashing the game to a black screen.

5. **Bilingual First-Class Support (`EN` + `UK`):**
   - All player-facing text goes through typed `t()` / `m()` helpers with simultaneous English and Ukrainian entries, supported by `uk-inflect` gender/house-title helpers.
   - Bundled offline fonts (`@fontsource/cormorant-garamond`, `@fontsource/eb-garamond`, `@fontsource/inter`) MUST include `*cyrillic*.woff2` subsets; minimum UI font size is `12px` (`--fs-aux: 12px`, `--fs-body: 13px`).

---

## 3. Testing Philosophy (High-Leverage Invariants, Not Brittle Bloat)

Do NOT write thousands of brittle snapshot tests coupled to button labels or exact CSS pixels. Instead, maintain a fast (< 5s) suite of **Architectural & Invariant Tests**:
1. **Economy Conservation & Escrows:** Gold and goods are never created or destroyed unintentionally across ticks, trades, cancellations, or leases.
2. **Protocol & Fuzz Safety:** Prototype-pollution keys, `NaN`/`Infinity`, oversized payloads, and unauthorized host/seat commands are deterministically rejected; the tick loop never dies on an exception.
3. **Secrecy (`viewFor`) Proofs:** Rival snapshots contain zero secret fields (`secret`, unstruck disasters, rival hidden deeds/bags/tokens).
4. **Determinism & Bot Playability:** Multi-year headless simulations with bot archetypes stay deterministic for a given seed and maintain healthy town economies.
5. **Visual Verification (`#gallery`):** Every UI screen and state fixture renders cleanly in both `UK` and `EN` without layout shift (`Zero CLS`) or text under `12px`.

---

## 4. Module Size & Code Hygiene

- Keep files focused and readable (~200–350 lines max; split cohesive domains behind clean barrel `index.ts` files).
- Run `pnpm typecheck` and `pnpm test` before every commit.
