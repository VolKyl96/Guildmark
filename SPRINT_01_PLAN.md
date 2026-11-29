# Guildmark — План Спринта 01: Вертикальний Фундамент Живого Міста (`SPRINT_01_PLAN.md`)

> **Для інженера-виконавця (Claude Code):** Обов'язково спершу прочитай `CLAUDE.md`, `ARCHITECTURE.md` та `GAME_DESIGN_CORE.md` у цій же папці (`D:\Source\Guildmark`). Виконуй задачі строго по черзі, відмічаючи чекбокси `- [x]`. Після кожної задачі мають проходити `pnpm typecheck` та `pnpm test`, і робиться чистий атомарний коміт.

**Мета Спринта 01:** з нуля підняти запускаємий нативний десктопний клієнт-хост **Guildmark**, у якому:
1. Працює чисте монорепо `@guildmark/{core,renderer,ui,desktop}` без жодного рядка легасі-боргу.
2. На сцені **`PixiJS v8`** живе трирівневе місто **Кронбург-на-Струмку** з плавною камерою 120 FPS (без перерендерів UI!), Y-сортованою глибиною, вільним кліком-пересуванням по вулицях і площах (`NavGraph`), першими живими майстернями з 3 слотами спеціалізації двору, містянами-покупцями та **справжнім 2D нічним освітленням вікон і ліхтарів**.
3. Поверх сцени працює двошарова манускриптна оболонка **«Nocturne Codex»** (`Smoked Vellum` HUD + `.vellum-doc` грамоти з векторним сургучем `WaxSeal` `Zero CLS`, кириличні офлайн-шрифти `Cormorant Garamond` і `EB Garamond`, `PanelErrorBoundary`, стенд станів `#gallery`).
4. Працює броньований мережевий шар столу (`inviteSecret`, окремий 256-бітний `reconnectToken`, прив'язка Хоста до `MessagePort`, атомарний `SaveStore`).

---

## Задача 1: Ініціалізація чистого монорепо `Guildmark`

**Файли для створення в `D:\Source\Guildmark`:**
- `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`, `.gitattributes`
- Каркаси пакетів:
  - `packages/core/package.json`, `packages/core/tsconfig.json`, `packages/core/src/index.ts`
  - `packages/renderer/package.json`, `packages/renderer/tsconfig.json`, `packages/renderer/src/index.ts`
  - `packages/ui/package.json`, `packages/ui/tsconfig.json`, `packages/ui/vite.config.ts`, `packages/ui/index.html`
  - `packages/desktop/package.json`, `packages/desktop/tsconfig.json`, `packages/desktop/scripts/build.mjs`

- [x] **Крок 1:** Ініціалізувати git-репозиторій у `D:\Source\Guildmark` (`git init -b main`), налаштувати `.gitattributes` (`* text=auto eol=lf`, `*.cmd` / `*.ps1` `eol=crlf`) та `.gitignore` (`node_modules`, `dist`, `release`, `build/bin`, `*.tmp`).
- [x] **Крок 2:** Створити кореневий `package.json` (`"packageManager": "pnpm@10.33.0"`, скрипти `typecheck`, `test`, `build`, `dev:ui`, `desktop`, `editor`, `gallery`) і строгий `tsconfig.base.json` (`strict: true`, `noImplicitOverride: true`, `exactOptionalPropertyTypes: false`, `target: "ES2022"`).
- [x] **Крок 3:** Підключити залежності:
  - `@guildmark/core`: `zod`
  - `@guildmark/renderer`: `pixi.js` (v8), `@guildmark/core`
  - `@guildmark/ui`: `preact`, `@guildmark/core`, `@guildmark/renderer`, `@fontsource/cormorant-garamond`, `@fontsource/eb-garamond`, `@fontsource/inter`, Vite
  - `@guildmark/desktop`: `electron`, `esbuild`, `ws`, `@guildmark/core`, `@guildmark/ui`
  - `devDependencies`: `typescript`, `vitest`, `preact-render-to-string`
- [x] **Крок 4:** Перевірити `pnpm install`, порожній прогін `pnpm typecheck` та `pnpm test`.
- [x] **Крок 5:** Коміт `chore: initialize clean Guildmark monorepo (@guildmark/core, renderer, ui, desktop)`.

---

## Задача 2: Годинник світу, детермінований `hiddenSeed` та двомовна основа (`EN + UK`)

**Файли в `packages/core`:**
- `src/time/clock.ts`
- `src/rng/prng.ts`
- `src/i18n/types.ts`, `src/i18n/uk-inflect.ts`, `src/i18n/en.ts`, `src/i18n/uk.ts`, `src/i18n/index.ts`
- `test/clock-rng-i18n.test.ts`

- [x] **Крок 1:** Реалізувати `clock.ts`: хвилинний ігровий час (`MINUTES_PER_HOUR = 60`, `MINUTES_PER_DAY = 1440`, початок дня о `06:00`), функції `dayOf`, `seasonOf` (`spring | summer | autumn | winter`), `yearOf`, `timeOfDayLabel`, а також плавну функцію освітлення `ambientLightAt(minuteOfDay)` (повертає колір тонування й інтенсивність свічення вікон/ліхтарів `0..1` для плавного заходу з `18:00` до `21:30` та світанку `05:00..07:00`).
- [x] **Крок 2:** Реалізувати чистий детермінований PRNG `roll(seed: string): number` (у діапазоні `[0, 1)`) та `hiddenRoll(worldSecret: number, scope: string): number` (який гарантує неможливість передбачення кидків клієнтом без знання `worldSecret`), плюс канонічний сортувальник `byId(a, b)` (кодові одиниці без локалезалежного `localeCompare`).
- [x] **Крок 3:** Реалізувати двомовну систему повідомлень `Msg` + `t()` та граматичний модуль `uk-inflect.ts` (`bySex`, `stripHousePrefix`, `houseTitle` — жодних подвійних *«Дім Дім X»*).
- [x] **Крок 4:** Покрити інваріантними тестами `test/clock-rng-i18n.test.ts` (детермінізм на 10 000 викликів, неперервність кривої світла на межі доби, коректність `uk-inflect` і перевірка повноти українського словника).
- [x] **Крок 5:** Коміт `feat(core): add continuous minute clock, hiddenSeed PRNG, and EN/UK i18n with uk-inflect`.

---

## Задача 3: Прохідний Світ `NavGraph` і перша авторська мапа **Кронбург-на-Струмку**

**Файли в `packages/core`:**
- `src/nav/types.ts`, `src/nav/spline.ts`, `src/nav/polygon.ts`, `src/nav/pathfinder.ts`, `src/nav/index.ts`
- `src/towns/kronburg.ts`, `src/towns/validate.ts`
- `test/nav-kronburg.test.ts`

- [x] **Крок 1:** Визначити структури `NavGraph`:
  - `WaySpline`: точки сплайна Катмулла-Рома / Безьє, клас покриття (`paved: 1.0`, `cobble_climb: 0.78`, `lane: 0.85`, `trail: 0.65`, `ford: 0.40`), з'єднання вузлів перехресть.
  - `PlazaZone`: опуклий/простий багатокутник відкритої площі (Стара площа Верхньої тераси, Млиновий двір, Ярмаркова площа перед брамою), прив'язаний до входів вулиць.
  - `PlotSpot`: координати центру ділянки, розмір двору, точка воріт `doorway` на прилеглій вулиці/площі, 3 візуальні якорі слотів двору та район міста (`upper_terrace | mill_valley | market_suburb | outskirts`).
  - `TriggerGate`: відрізок воріт/мосту з типом тригера (`gate_toll | syndicate_alley`).
- [x] **Крок 2:** Реалізувати `findWalkRoute(nav, fromPt, targetPt)`:
  - Дозволяє клікнути **в будь-яку точку мапи**: прив'язує ціль до прохідного полігону площі або найближчої точки прохідного сплайна (ніколи не веде крізь стіни, скелю чи воду!).
  - Повертає полілінію маршруту, поточну ділянку покриття, розрахунковий час у хвилинах і список перетнутих `TriggerGate`.
  - Функція `advanceTravel(travel, deltaMinutes, baseSpeedPxPerMin)` плавно рухає об'єкт уздовж маршруту з урахуванням швидкості покриття.
- [x] **Крок 3:** Описати стартовий план першого міста **`kronburg.ts`** (`2400 × 1600` світових одиниць): Верхня скельна тераса (Магістрат, Собор, Дім Гільдій, кам'яні садиби), Млиновий струмок через долину з 3 мостами й ремісничими ділянками біля води, Ярмаркове передмістя з Таверною та Імперською брамою, заміські лани, ліс і штольня + валідатор `validateTown(town)` (зв'язність, відсутність перетинів ділянок, справедливість часу ходьби від садиб).
- [x] **Крок 4:** Інваріантні тести `test/nav-kronburg.test.ts` (будь-яка точка площі/вулиці досяжна від кожної садиби, жоден маршрут не перетинає заборонений каньйон/річку поза мостами й бродом, перетин брами фіксує `gate_toll`).
- [x] **Крок 5:** Коміт `feat(core): implement continuous NavGraph pathfinding and Kronburg three-tier town layout`.

---

## Задача 4: Симуляція Світу, Конструктор Майстерні, Протокол і Захищений `viewFor`

**Файли в `packages/core`:**
- `src/world/types.ts`, `src/world/create.ts`, `src/world/step.ts`
- `src/economy/workshops.ts`, `src/economy/customers.ts`
- `src/dynasty/traits.ts`
- `src/protocol/schemas.ts`, `src/protocol/delta.ts`
- `src/view/viewFor.ts`
- `test/invariants-sim-security.test.ts`

- [x] **Крок 1:** Закласти модель `WorldState`:
  - **Династія (`Dynasty`):** назва, герб, золото, слава, рівень **Родового Клейма (`guildmarkRank`)**, Кодекс відкритих традицій, члени родини з рисами характеру (`traits`) та сімейними ролями (`master | factor | envoy | warden | heir`).
  - **Майстерня (`Workshop`):** тип (Пекарня, Кузня, Броварня, Ткальня, Торговий дім, Фільварок), **3 слоти оснащення двору (`slots`)**, політика виробництва (`volume | standard | guildmark`), ціна прилавка, запас сировини й виробів, візуальний індикатор стану двору (`working | starved_input | full_output | worn`).
  - **Живі Покупці (`TownCustomer`):** агенти 4 верств міста, які вдень фізично йдуть зі своїх кварталів у ту майстерню, чия привабливість `scoreShop(shop, stratum, dist)` найвища, купують товар із прилавка і приносять видимий дохід!
  - **Угоди й Обіцянки (`Pact`):** пергаментна грамота між домами зі статусом печатки (`sealed | broken`).
  - **Ескроу дій (`ActiveTask`):** будь-яка особиста дія героя з `durationMinutes > 0` резервує витрати в `escrow` і застосовує ефект виключно в момент завершення `endMinute` (відміна чесно повертає ескроу — експлойт `0`-часу неможливий на рівні типів!).
- [x] **Крок 2:** Реалізувати `protocol/schemas.ts` на Zod:
  - Безпечний тип `SafeIdSchema` (`/^[A-Za-z0-9:_-]{1,64}$/` + відмова на `Object.hasOwn(Object.prototype, s)`).
  - Усі числа з `.finite()` і явними `.min()` / `.max()`.
  - Захист у `delta.ts` від ключів `__proto__`, `constructor`, `prototype`.
- [x] **Крок 3:** Реалізувати білий список `viewFor(world, viewerDynastyId)` (ніколи не пропускає `world.secret`, чужі нерозкриті задуми та закриті деталі чужих складів).
- [x] **Крок 4:** Інваріантні тести `test/invariants-sim-security.test.ts`:
  1. Закон збереження золота на 3 доби симуляції з покупцями й майстернями.
  2. Спроба миттєвого `cancel` активної дії ніколи не дає передчасного результату й не спалює золото.
  3. Фаззинг `SafeIdSchema` та `delta.ts` ключами `"toString"`, `"constructor"`, `"__proto__"`, `NaN`, `Infinity`, `1e300`.
  4. Доказ відсутності секретних полів у `viewFor`.
- [x] **Крок 5:** Коміт `feat(core): add workshop slot economy, street customers, action escrow, and hardened protocol/viewFor`.

---

## Задача 5: Графічний Рушій Світу на `PixiJS v8` з Нічним Світлом і Y-Сортуванням

**Файли в `packages/renderer`:**
- `src/StageEngine.ts`, `src/Camera2D.ts`
- `src/layers/TerrainLayer.ts`, `src/layers/WaterRoadLayer.ts`, `src/layers/WorldSortedLayer.ts`, `src/layers/NightLightLayer.ts`, `src/layers/WeatherLayer.ts`
- `src/sprites/WorkshopYard.ts`, `src/sprites/CitizenPawn.ts`

- [ ] **Крок 1:** Побудувати `Camera2D` на Pointer Events (`pointerdown`, `pointermove`, `pointerup` із `setPointerCapture` + плавний зум у курсор і обмеження країв мапи) — нуль залежностей від Preact.
- [ ] **Крок 2:** Реалізувати `TerrainLayer` та `WaterRoadLayer` для Кронбурга:
  - Благородна гравюрно-пергаментна стилізація трьох терас рельєфу (кам'яна скеля Верхнього міста, зелена долина живого струмка з анімованою течією води, теплий Ярмарковий посад, лани з кам'яними межами).
  - Малювання вуличних сплайнів, мостів та елегантної пунктирної лінії маршруту героя при наведенні й русі.
- [ ] **Крок 3:** Реалізувати `WorldSortedLayer` (`sortableChildren = true`, `zIndex = footY`):
  - Будівлі та двори майстерень (`WorkshopYard`): візуально показують роботу двору (дим із комина/горна, обертання млинового колеса, виставлений крам на прилавку, геральдичний щиток власника й зрозумілий значок простою при нестачі сировини).
  - Плавне пересування фігурок героїв, містян-покупців і возів із мікро-анімацією кроку та золотими сплесками `+зл.` над дахом крамниці під час живої покупки!
- [ ] **Крок 4:** Реалізувати `NightLightLayer`:
  - Динамічний світловий шар за `ambientLightAt(minuteOfDay)`: плавні вечірні сутінки, м'яке бурштинове світло у вікнах працюючих будівель, Таверни й Ратуші та рухоме тепле коло ліхтаря навколо героя й нічних вартових у темряві!
- [ ] **Крок 5:** Перевірити `pnpm typecheck` і чисту збірку пакета `@guildmark/renderer`.
- [ ] **Крок 6:** Коміт `feat(renderer): build PixiJS v8 world engine with Y-sorting, living workshop yards, and 2D night lighting`.

---

## Задача 6: Оболонка «Nocturne Codex», Манускриптна Кирилиця, Пульт Майстерні та `#gallery`

**Файли в `packages/ui`:**
- `src/store/store.ts` (імутабельний стор + `useSelector`)
- `src/styles/tokens.css`, `src/styles/codex.css`
- `src/kit/ErrorBoundary.tsx`, `src/kit/Buttons.tsx`, `src/kit/WaxSeal.tsx`, `src/kit/SeasonWheel.tsx`
- `src/hud/TopBar.tsx`, `src/hud/HeroCard.tsx`, `src/hud/LedgerDock.tsx`
- `src/windows/WorkshopInspector.tsx`, `src/windows/DynastyBook.tsx`, `src/windows/TitleLobby.tsx`
- `src/gallery/Gallery.tsx`
- `test/ui-guards.test.tsx`

- [ ] **Крок 1:** Підключити офлайн-шрифти `@fontsource/cormorant-garamond`, `@fontsource/eb-garamond`, `@fontsource/inter` та написати автоматичні тести-вартові в `test/ui-guards.test.tsx`:
  1. Відсутність зовнішніх Google Fonts у `index.html` і фізична наявність `*cyrillic*.woff2` у всіх трьох пакетах шрифтів.
  2. Жодного `font-size < 12px` у всіх `.css` та `.tsx` (`--fs-body: 13px`, `--fs-aux: 12px`).
  3. Наявність `.vellum-doc` та незмінна ширина контейнера `WaxSeal` у станах `sealed` та `broken` (`Zero CLS`).
- [ ] **Крок 2:** Реалізувати імутабельний стор (`state = { ...state, ...patch }`), хук `useSelector(selector)` та `PanelErrorBoundary` навколо кожного вікна.
- [ ] **Крок 3:** Зверстати HUD у стилі **«Чорного часослова» (`Smoked Vellum`)**:
  - Верхня плашка Дому (герб, назва, золото `tabular-nums`, рівень **Клейма Роду**, шкала доби й сезону, керування темпом `❚❚ / 1× / 2× / 4×`, перемикач `UK / EN`).
  - Ліва нижня картка Голови Роду та права нижня панель `LedgerDock`, поділена на **3 смислові кластери** (*Рід і Майстерні* | *Ринок і Цехи* | *Місто й Літопис*).
- [ ] **Крок 4:** Реалізувати **Візуальний Інспектор Майстерні (`WorkshopInspector`)** — без «екселівських списків»:
  - Схема з **3 візуальних слотів оснащення двору** (клік встановлює обладнання під обрану бізнес-модель!), перемикач політики (`Масовий обіг / Цеховий стандарт / Родове Клеймо`), наочний індикатор привабливості для 4 верств містян і шкала сировини/готового краму.
- [ ] **Крок 5:** Реалізувати розворот **Книги Дому (`DynastyBook`)** із вкладкою Роду (риси й сімейні крісла), Колесом Сезонів Ринку та вкладкою Угод на світлому велені `.vellum-doc` зі справжньою інтерактивною сургучною печаткою `WaxSeal`.
- [ ] **Крок 6:** Додати режим `#gallery` (миттєвий перегляд усіх компонентів, вікон і станів `UK / EN` без запуску партії).
- [ ] **Крок 7:** Запустити `pnpm --filter @guildmark/ui test` і `pnpm typecheck`.
- [ ] **Крок 8:** Коміт `feat(ui): implement Nocturne Codex shell, Cyrillic manuscript fonts, Workshop slot UI, WaxSeal, and #gallery`.

---

## Задача 7: Нативний Electron-Хост, Криптографічна Мережа `guildmark://` та Атомарні Сейви

**Файли в `packages/desktop`:**
- `src/main/main.ts`, `src/preload/preload.ts`
- `src/host/hostProcess.ts`, `src/host/wsServer.ts`, `src/host/saveStore.ts`, `src/host/tunnel.ts`
- `test/host-security-saves.test.ts`

- [ ] **Крок 1:** Реалізувати `saveStore.ts` (єдиний власник у `hostProcess`):
  - Запис `saves/<code>.meta.json` + `saves/<code>.world.json` через `.tmp` із `{ flush: true }`, резервною копією `.prev` та retry на Windows `EPERM`. Zod-валідація при читанні.
- [ ] **Крок 2:** Реалізувати `wsServer.ts` (суто ігровий WebSocket без роздачі статики!):
  - Генерація 128-бітного `inviteSecret` для посилання `guildmark://join/<host>?t=<secret>`; відхилення `/ws` апгрейду без валідного токена (`403`).
  - Видача окремого 256-бітного `reconnectToken` у `welcome`; повернення на зайняте чи відключене місце можливе **лише** з цим токеном.
  - Жорстке закріплення прав Хоста за локальним `MessagePort` (`isLocalHost: true`).
  - Обмеження `maxPayload: 16_384`, rate-limit команд та `try / catch / finally` навколо кроку симуляції (годинник столу ніколи не замерзає навіть при непередбаченій помилці).
- [ ] **Крок 3:** Реалізувати `main.ts` та `preload.ts`:
  - `contextIsolation: true`, `sandbox: true`, суворий заголовок `Content-Security-Policy` на протоколі `app://`, заборона зайвих дозволів Chromium, реєстрація схеми `guildmark://` (`app.setAsDefaultProtocolClient("guildmark")`).
- [ ] **Крок 4:** Написати тести безпеки й збережень `test/host-security-saves.test.ts`:
  1. Підключення без `inviteSecret` відхиляється.
  2. Спроба підмінити чужий публічний `seatId` (зокрема Хоста!) без його приватного `reconnectToken` відхиляється, живий Хост лишається на місці.
  3. Гостьовий сокет не може викликати `setPace` або `startGame`.
  4. Пошкоджений основний файл сейву автоматично відновлюється з `.prev`, а список збережень читає лише легкі `.meta.json`.
- [ ] **Крок 5:** Коміт `feat(desktop): add hardened Electron shell, token-authenticated game socket, guildmark:// URI, and atomic SaveStore`.

---

## Задача 8: Інтеграційна перевірка запуску Спринта 01

- [ ] **Крок 1:** Прогнати повні `pnpm typecheck`, `pnpm build` та `pnpm test` з кореня `D:\Source\Guildmark`.
- [ ] **Крок 2:** Перевірити живий запуск `pnpm desktop` (і режим `#gallery`):
  - Титульне меню → створення нової гри в **Кронбурзі** українською мовою.
  - Камера плавно зумить і рухає сцену `PixiJS v8`; клік по вулиці чи площі веде Голову Роду плавним маршрутом.
  - Відкриття майстерні показує 3 слоти спеціалізації двору та політику Клейма; містяни-покупці підходять до прилавків і приносять монети.
  - З настанням вечора місто огортають сутінки, у вікнах будівель спалахує тепле світло, а герой несе ліхтар.
  - Книга Дому та пергаментна грамота з `WaxSeal` працюють без жодного зсуву верстки й помилок у консолі.
- [ ] **Крок 3:** Фінальний коміт Спринта 01 `chore: complete Guildmark Sprint 01 playable vertical foundation`.
