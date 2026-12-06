# Guildmark — План Спринта 05: Небельштег, Заморський Імпорт, Фінал Хроніки, Портрети, Звук, 4K Конвеєр та Інсталятор (`SPRINT_05_PLAN.md`)

> **Важливо щодо середовища виконання:** Задачі **1–5** є чисто кодовими й повністю виконуються та верифікуються в будь-якому середовищі (зокрема у хмарному **Antigravity Remote Agent** без доступу до `claude.exe` чи локального GPU) через `pnpm typecheck`, `pnpm test`, `pnpm build` і `pnpm balance:sim`. **Задача 6** виконується фінальним кроком на локальному Windows ПК з GPU (`Blender 5.2` + `RealESRGAN` + фінальна збірка `Guildmark Setup.exe`).

---

## Задача 1: Мульти-Міський Реєстр (`TownId`) та Друге Річкове Місто — Небельштег (`nebelsteg`)

**Файли в `packages/core`, `packages/renderer`, `packages/ui`, `packages/desktop`:**
- `packages/core/src/towns/registry.ts` *(новий — `TownId`, `getTownGraph(townId)`)*
- `packages/core/src/towns/nebelstegPlots.ts` *(новий — ~250 рядків)*
- `packages/core/src/towns/nebelsteg.ts` *(новий — ~300 рядків: острови, мости, пороми, причали)*
- Оновлення імпортів `KRONBURG_TOWN` -> `getTownGraph(world.townId)` у `core`, `renderer`, `ui/src/play.ts` та `saveStore.ts`
- `packages/ui/src/windows/TitleLobby.tsx` *(вибір міста `Кронбург-на-Струмку` або `Небельштег`)*
- `packages/core/test/nebelsteg-fairness.test.ts` *(новий)*

- [x] **Крок 1:** Ввести `TownId = "kronburg" | "nebelsteg"` та `getTownGraph(townId)` у всіх шарах (`core`, `renderer`, `ui`, `desktop`) зі збереженням сумісності старих сейвів (`default: "kronburg"`).
- [x] **Крок 2:** Спроєктувати геометрію, 4 острівні/берегові квартали, сплайни мостів і ділянки **Небельштега** (`nebelsteg.ts` + `nebelstegPlots.ts`) і адаптувати `TerrainLayer` / `WaterRoadLayer` до річкових островів.
- [x] **Крок 3:** Додати вибір міста у `TitleLobby.tsx` та в `#editor`, покрити `nebelsteg-fairness.test.ts` (валідація зв'язності графа, рівність стартових садиб, 2-річна симуляція ботів у Небельштезі).
- [x] **Крок 4:** Коміт `feat(core,renderer,ui): add multi-town registry and river-island city of Nebelsteg`.

---

## Задача 2: Заморські Товари Зворотного Рейсу, Фірмові Марки Роду (`IV–V`) та Пригоди на Околицях

**Файли в `packages/core` та `packages/ui`:**
- `packages/core/src/economy/goods.ts`, `packages/core/src/economy/caravans.ts`, `packages/core/src/world/stepCaravans.ts`
- `packages/core/src/economy/guildmark.ts` *(фірмові марки `SignatureWare` на Клеймі IV–V)*
- `packages/core/src/world/encounters.ts` *(новий — ~210 рядків: живі пригоди околиць із вибором)*
- `packages/ui/src/windows/OutskirtsEncounterModal.tsx` *(новий — ~150 рядків)*
- `packages/core/test/return-cargo-encounters.test.ts` *(новий)*

- [x] **Крок 1:** Додати зворотний заморський імпорт караванів (`spices`, `carmine`, `mountain_root`) та використання цих рідкісних дарів у бенкетах, сукновальнях і теріаку Аптеки.
- [x] **Крок 2:** Реалізувати системні **Фірмові Марки Роду (`Signature House Wares`)** для домів IV–V рангу Родового Клейма з премією попиту патриціїв та експорту.
- [x] **Крок 3:** Створити детермінований пул `Outskirts Encounters` при походах на околиці з вікном вибору `OutskirtsEncounterModal.tsx` та інваріантними тестами збереження золота й товарів.
- [x] **Крок 4:** Коміт `feat(core,ui): add caravan return imports, Guildmark signature wares, and outskirts encounters`.

---

## Задача 3: Умови Перемоги за Столом (`Victory Chronicle`), Стіл на `8 Домів` та Стрес-Тест `16 Крісел`

**Файли в `packages/core`, `packages/ui`, `packages/desktop`:**
- `packages/core/src/world/victory.ts` *(новий — ~180 рядків: `VictoryRule`, розрахунок балу Величі для цехів і `freeman`)*
- `packages/ui/src/windows/VictoryFolioModal.tsx` *(новий — ~180 рядків: `.vellum-doc` сувій переможця + «Грати далі»)*
- `packages/ui/src/windows/TitleLobby.tsx`, `packages/desktop/src/host/saveStore.ts` (`SAVE_SCHEMA_VERSION = 5`)
- `packages/desktop/test/stress-16-seats.test.ts` *(новий)*

- [x] **Крок 1:** Реалізувати 3 режими партії (`chronicle_years`, `ascendancy_race`, `endless`) із чесною єдиною формулою Перемоги для цеховиків та Вільних Домів (`freeman`) і вікном `VictoryFolioModal.tsx` (з можливістю продовжити хроніку після тріумфу).
- [x] **Крок 2:** Підтримати столи до **8 активних Домів** та написати інтеграційний стрес-тест `stress-16-seats.test.ts` (16 одночасних місць у спільних і суперницьких домах, перевірка `maxPayload <= 16 KB`, `reconnectToken`, нуль розсинхрону дельт і швидкість тіку).
- [x] **Крок 3:** Коміт `feat(core,ui,desktop): add Victory Chronicle modes, 8-house support, SaveStore v5, and 16-seat sync stress tests`.

---

## Задача 4: Ілюміновані Вікові Портрети Династії та Повна `WebAudio` Шина Фоліанта й Міста

**Файли в `packages/ui`:**
- `packages/ui/src/kit/MemberPortrait.tsx` *(новий — ~210 рядків: юність/розквіт/старійшина, `battle_scar`, регалії посад)*
- `packages/ui/src/audio/foley.ts`, `packages/ui/src/audio/audioBus.ts` *(новий — ~220 рядків: ембієнт міста, сезонні мотиви, мікшер гучності)*
- `packages/ui/src/hud/HeroCard.tsx`, `packages/ui/src/windows/book/TapestryTree.tsx`, `packages/ui/src/hud/TopBar.tsx`
- `packages/ui/src/gallery/fixtures.ts`, `packages/ui/src/gallery/Gallery.tsx`

- [x] **Крок 1:** Створити компонент `MemberPortrait.tsx` у графіці «Чорного часослова» (детерміновані риси роду, 3 вікові стадії, бойові шрами, регалії Магістрату/Цехмістра + готовність до зовнішніх PNG/WebP портретів) і вбудувати його в `HeroCard`, `TapestryTree`, Шлюбні грамоти й Суд.
- [x] **Крок 2:** Розширити звукову систему (`parchment`, `coin`, `seal`, `gavel`, `dice`, `horn`, `anvil`, `bell` + фоновий ембієнт води/вітру/вечірнього міста й компактний регулятор гучності / `Mute` у `TopBar` із збереженням у `localStorage`).
- [x] **Крок 3:** Додати вітрину вікових портретів та фінального Фоліанта Перемоги у `#gallery` (`UK + EN`, `Zero CLS`, `>= 12px`).
- [x] **Крок 4:** Коміт `feat(ui): add illuminated age-stage dynasty portraits and full WebAudio foley & town ambience bus`.

---

## Задача 5: Завантажувач 4K Полотен (із Векторним Фолбеком), Скрипти `Blender` Експорту та Конфіг `Guildmark Setup`

**Файли в `packages/renderer`, `packages/desktop` та `tools/`:**
- `packages/renderer/src/assets/townArtLoader.ts` *(новий — ~160 рядків: асинхронне підвантаження 4K сезонних полотен і масок вікон із фолбеком)*
- `tools/art-pipeline/exportTownToBlender.mjs` *(новий — генерація геометрії Кронбурга й Небельштега під `Blender 5.2`)*
- `packages/desktop/electron-builder.yml` *(новий)*, `packages/desktop/scripts/fuses.mjs` *(новий)*, `packages/desktop/package.json`

- [x] **Крок 1:** Вбудувати `townArtLoader.ts` у `TerrainLayer` та `NightLightLayer` (плавний сезонний кросфейд 4K текстур, якщо присутні в `assets/towns/<townId>/`, або чистий гравюрний рендер за замовчуванням).
- [x] **Крок 2:** Написати `tools/art-pipeline/exportTownToBlender.mjs`, який експортує точні координати `NavGraph` обох міст у готовий скрипт побудови 3D-рельєфу для `Blender 5.2`.
- [x] **Крок 3:** Налаштувати `electron-builder.yml` (Windows NSIS `Guildmark Setup`, асоціація протоколу `guildmark://`), скрипт загартування Electron Fuses та перевірити всі автоматичні тести безпеки хоста.
- [x] **Крок 4:** Коміт `feat(renderer,desktop,tools): add 4K seasonal canvas loader with fallback, Blender exporter, and Guildmark Setup builder config`.

---

## Задача 6 (Фінальний Локальний Етап на Windows ПК з GPU): 4K Арт-Рендер та Релізний Інсталятор `1.0`

- [ ] **Крок 1 (Локальний ПК):** Запустити `Blender 5.2` за експортованими сценами **Кронбурга** й **Небельштега** → зрендерити 4 сезонні полотна та світлові маски вікон → прогнати `RealESRGAN` 4K апскейл у `.webp` атласи.
- [ ] **Крок 2 (Локальний ПК):** Зібрати нативний інсталятор `pnpm --filter @guildmark/desktop dist:win` (`Guildmark Setup 1.0.0.exe`), перевірити чисте встановлення, ярлики, швидкий старт `Guildmark-Quick` та підключення друга за посиланням `guildmark://join/...`.
- [ ] **Крок 3:** Позначити Спринт 05 `[x]` у `ROADMAP.md` і випустити тег релізу `v1.0.0`.
