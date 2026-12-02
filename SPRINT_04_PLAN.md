# Guildmark — План Спринта 04: Магістрат, 25-сек Бліц-Аукціони (`1x`), Розумні Грамоти, Цілодобовий Синдикат, Суд та PvP/Кооп Міні-Сцени (`SPRINT_04_PLAN.md`)

> **Для будь-якого виконавця (Antigravity Remote Agent або Claude Code Worker):** Обов'язково спершу прочитай [`AGENTS.md`](./AGENTS.md), [`CLAUDE.md`](./CLAUDE.md), [`ARCHITECTURE.md`](./ARCHITECTURE.md), [`GAME_DESIGN_CORE.md`](./GAME_DESIGN_CORE.md) та оновлену дизайн-специфікацію [`SPRINT_04_DESIGN.md`](./SPRINT_04_DESIGN.md). Виконуй задачі строго по черзі, відмічаючи чекбокси `- [x]`. Після кожної задачі обов'язково проходять `pnpm typecheck`, `pnpm test` та `pnpm build`, після чого робиться чистий атомарний коміт. Тримай усі файли компактними (~200–350 рядків максимум).

---

## Задача 0: Попередня Модульна Гігієна (Декомпозиція Великих Файлів перед Спринтом 04)

Оскільки `saveStore.ts` (520 рядків), `uk.ts`/`en.ts` (по 489), `viewFor.ts` (483) та `schemas.ts` (318) уже перетнули або підійшли до ліміту `CLAUDE.md` (~200–350 рядків), спершу без зміни зовнішнього API розвантажуємо їх під чисті підмодулі:

**Файли в `packages/core` та `packages/desktop`:**
- `packages/core/src/view/types.ts`, `packages/core/src/view/viewEntities.ts`, `packages/core/src/view/viewFor.ts`
- `packages/core/src/i18n/ukPolitics.ts`, `packages/core/src/i18n/enPolitics.ts`, `packages/core/src/i18n/uk.ts`, `packages/core/src/i18n/en.ts`
- `packages/core/src/protocol/politicsSchemas.ts`, `packages/core/src/protocol/schemas.ts`
- `packages/desktop/src/host/saveWorldSchema.ts`, `packages/desktop/src/host/saveStore.ts`

- [x] **Крок 1:** Виділити типи та допоміжні проєкції з `viewFor.ts` у `view/types.ts` і `view/viewEntities.ts` (зі збереженням усіх реекспортів у `@guildmark/core`).
- [x] **Крок 2:** Підготувати підсловники `ukPolitics.ts` / `enPolitics.ts` та `protocol/politicsSchemas.ts`, а в `@guildmark/desktop` винести Zod-схеми світу з `saveStore.ts` у `saveWorldSchema.ts` (обидва файли `<= 300` рядків).
- [x] **Крок 3:** Перевірити `pnpm typecheck`, `pnpm test`, `pnpm build` і зробити коміт `refactor(core,desktop): split viewFor, i18n, protocol schemas, and saveStore ahead of Sprint 04`.

---

## Задача 1: Магістрат (4 Посадники + Резерв Скарбниці), Міжцехова Толока та 25-сек Бліц-Аукціони з Авто-Темпом `1x`

**Файли в `packages/core`:**
- `src/politics/magistrat.ts` *(новий — ~230 рядків)*
- `src/politics/civicProjects.ts` *(новий — ~190 рядків)*
- `src/economy/auctions.ts` *(новий — ~230 рядків)*
- `src/world/politicsCommands.ts` *(новий диспетчер політичних/аукціонних команд)*
- `src/world/types.ts`, `src/world/create.ts`, `src/world/step.ts`, `src/world/stepEconomy.ts`, `src/world/stepCaravans.ts`, `src/world/commands.ts`
- `src/protocol/politicsSchemas.ts`, `src/view/viewFor.ts`, `src/i18n/ukPolitics.ts`, `src/i18n/enPolitics.ts`
- `test/magistrat-auctions.test.ts` *(новий)*

- [x] **Крок 1:** Реалізувати `src/politics/magistrat.ts` із резервом скарбниці `MIN_TREASURY_RESERVE_GOLD = 120`:
  - 4 виборні крісла (`burgomaster`, `watch_captain`, `customs_warden`, `peoples_tribune` — останнє строго для `isFreeHouse`), голосування `castMagistratVote`, світанкові жалування з надлишку скарбниці та важелі посад: `enactTownDecree` (`"standard_charter" | "paved_highways" | "fire_cisterns" | "open_gates_week"`), `setWatchDistrict`, `setGateTariff` (`"low" | "normal" | "high"`).
- [x] **Крок 2:** Реалізувати `src/politics/civicProjects.ts` («Цехова Толока»):
  - Сезонні проєкти 3 гільдій із призовим фондом `rewardEscrowGold` (входить у `totalWorldGold(world)`!), команда `contributeCivicProject` та пропорційний розподіл винагороди, Слави й `+10 trust` при завершенні.
- [x] **Крок 3:** Реалізувати `src/economy/auctions.ts` (живі 25-секундні Ярмаркові Бліц-Аукціони):
  - Тривалість **`50` ігрових хвилин** (= 25 реальних секунд на `1x` при `TICK_MS = 500`), анти-снайпінг у фінальні `8` хв продовжує молоток до `10` хв (= 5 с).
  - **Авто-перехід на `pace = 1`:** при старті аукціону, якщо `world.pace > 1`, автоматично ставиться `pace: 1`.
  - Команда `placeAuctionBid`: миттєве повернення ескроу попередньому лідеру в його джерело (`pocketGold` або `dynasty.gold`), підтримка безперешкодного торгу в Кооп-Домі (`pocketGold` -> Голова Дому вільно -> партнер до `AUCTION_COOP_TRUST_GOLD = 80` без очікування `House Vote`), передача лота переможцю й `leadingBidEscrowGold` у `townTreasuryGold`.
- [x] **Крок 4:** Інтегрувати у `WorldState`, `viewFor`, Zod-схеми та покрити тестами `test/magistrat-auctions.test.ts` (`totalWorldGold` константа, авто-скидання `pace` з `4x` на `1x`, кооп-ставки без блокування, захист `MIN_TREASURY_RESERVE_GOLD`, `peoples_tribune` лише для `isFreeHouse`).
- [x] **Крок 5:** Коміт `feat(core): add Magistrat offices, civic projects, and 50-min auto-1x escrow blitz auctions`.

---

## Задача 2: Розумні Грамоти із Сургучем, Авто-Розкол при Простроченні, Живі Договірні Вози та Позики під Прилавок

**Файли в `packages/core`:**
- `src/politics/pacts.ts` *(новий — ~270 рядків)*
- `src/world/stepSupplyCarts.ts` *(новий — ~190 рядків)*
- `src/dynasty/houseSeats.ts`, `src/world/houseVotes.ts`, `src/world/types.ts`, `src/world/step.ts`, `src/world/stepEconomy.ts`, `src/world/stepCaravans.ts`, `src/world/politicsCommands.ts`
- `src/protocol/politicsSchemas.ts`, `src/view/viewFor.ts`, `src/i18n/ukPolitics.ts`, `src/i18n/enPolitics.ts`
- `test/smart-pacts-carts.test.ts` *(новий)*

- [x] **Крок 1:** Розширити `Pact` та додати `PactProposal` у `src/politics/pacts.ts`:
  - 5 системних клаузул (`supply_route` з `unitPriceGold` та квотою `minUnitsPerSeason`, `tolling_order` з `deadlineMinute`, `counter_loan`, `caravan_convoy`, `trade_boycott`) + застава честі `collateralEscrowGold` (у `totalWorldGold`).
  - Команди `proposePact`, `respondPact`, `cancelPactProposal` (із підтримкою `House Vote` для великих сум і приватністю відкритих пропозицій у `viewFor`).
- [x] **Крок 2:** Створити `src/world/stepSupplyCarts.ts` та **автоматичний розкол печатки (`auto-breach`)**:
  - Живі договірні вози `SupplyCart` на сплайнах Кронбурга за `supply_route` (тримають `units` сировини та `escrowGold` оплати в дорозі) та виконання давальницьких замовлень `tolling_order`.
  - На межі сезону: якщо `deliveredThisSeason < minUnitsPerSeason` у `supply_route` або прострочено `tolling_order`, пакт **автоматично переходить у `status: "broken"`**, застава порушника `collateralEscrowGold` переходить постраждалому партнеру, а `trust` падає на `-35`.
  - При будь-якому розриві пакту вози в дорозі та незавершені `tolling_order` акуратно повертають сировину й золото законним власникам (**100% збереження товарів і золота**).
- [x] **Крок 3:** Підключити автоматичне списання `25%` виторгу крамниць боржника кредитору за `counter_loan` у `stepEconomy.ts`, пільгу `caravan_convoy` у `stepCaravans.ts` та штраф попиту `trade_boycott`.
- [x] **Крок 4:** Покрити тестами `test/smart-pacts-carts.test.ts` (рух договірного воза, авто-розкол печатки й перехід застави при невиконанні сезонної квоти, збереження товарів при розриві посеред маршруту, погашення `counter_loan`, незмінність `totalWorldGold`).
- [x] **Крок 5:** Коміт `feat(core): implement smart wax-seal pacts with seasonal auto-breach, supply carts, and counter loans`.

---

## Задача 3: Цілодобовий Синдикат (День + Ніч) із Таємними Оперативниками, Фальшиве Чуже Клеймо, Свідоцтво Аптеки, Суд, `Vendetta` та Річний Фоліант

**Файли в `packages/core`:**
- `src/politics/syndicate.ts` *(новий — ~270 рядків)*
- `src/politics/court.ts` *(новий — ~240 рядків)*
- `src/world/yearFolio.ts` *(новий — ~140 рядків)*
- `src/dynasty/health.ts`, `src/world/healing.ts`, `src/world/types.ts`, `src/world/step.ts`, `src/world/politicsCommands.ts`
- `src/protocol/politicsSchemas.ts`, `src/view/viewFor.ts`, `src/i18n/ukPolitics.ts`, `src/i18n/enPolitics.ts`
- `test/syndicate-court-vendetta.test.ts` *(новий)*

- [x] **Крок 1:** Реалізувати цілодобовий Синдикат у `src/politics/syndicate.ts`:
  - Спільна детермінована функція `computeWatchLanterns(world)` (нічні патрулі варти + посилений квартал Капітана Варти + сусідська `districtWatch` від `fundDistrictWatch`).
  - Операції доступні **і вдень, і вночі** з різним профілем ризику: денні/вечірні тихі операції (`"spy_ledger"` із розвідкою `scoutedDisaster`, `"forge_guildmark"` із підробкою клейма конкретного суперника `impersonatedDynastyId`, `sellSmuggledGoods`, денна/нічна `"smuggle_cargo"`) та диверсійні вилазки (`"sabotage_yard"`, `"night_poison"`).
  - Керований маршрут підходу (`approachRoute`: провулок `trig_wharf_alley`, міст, схил) із реальним рухом таємного оперативника `SyndicateOperative` (`duration > 0`, `escrowGold` у `totalWorldGold`).
  - **Повна таємність від інших гравців у `viewFor`:** `ownOperatives` та `ownCounterfeitTargetId` бачить **виключно дім-замовник**; суперники на мапі та в DevTools не бачать ні чужих оперативників, ні факту підробки клейма — аж до моменту спіймання під ліхтарем / псарнею `watch_kennel` або інспекції `inspectWorkshop`!
- [x] **Крок 2:** Додати стан `"poisoned"` у `health.ts` та видачу приватного **Опечатаного Лікарського Свідоцтва (`physician_seal`)** у `healing.ts` при лікуванні в Аптеці, а також `inspectWorkshop` (для Народного Старшини та Цехмістрів), що зриває фальшиве клеймо та вручає `CourtEvidence` і Магістрату, і ошуканому Дому `impersonatedDynastyId`.
- [x] **Крок 3:** Реалізувати `src/politics/court.ts` та `src/world/yearFolio.ts`:
  - Приватні до подачі `ownEvidence` -> публічний позов `fileCourtCase` -> голосування `voteCourtCase` -> вирок зі стягненням `Math.min(culprit.gold, fineGold)`.
  - **Кровні Чвари (`Vendetta`)** (ембарго на спільні вози, шлюби й наймані зміни + подвоєні ставки в `honor_duel`), мирові угоди `proposeWergild` / `respondWergild` (з ескроу) та літописний `YearFolio` на межі року.
- [x] **Крок 4:** Інваріантні тести `test/syndicate-court-vendetta.test.ts` (нуль витоків `ownOperatives`, `ownCounterfeitTargetId`, `ownEvidence` і `scoutedDisaster` у чужий `viewFor`; денні та нічні операції; перехоплення під ліхтарями; експертиза Аптеки -> Суд; `Vendetta` + `Wergild`; незмінність `totalWorldGold`).
- [x] **Крок 5:** Коміт `feat(core): add day/night Syndicate with hidden operatives, counterfeit marks, physician evidence, Court, vendettas, and Year Folio`.

---

## Задача 4: PvP та Командні Міні-Сцени «Чорного Часослова» (`1v1`, `2v2`, `3v3`) і Політичний ШІ 5 Ботів

**Файли в `packages/core`:**
- `src/world/scenes.ts` *(новий — ~260 рядків)*
- `src/bots/politicsBot.ts` *(новий — ~210 рядків)*, `src/bots/stepBots.ts`, `src/bots/balanceHarness.ts`
- `src/world/types.ts`, `src/world/step.ts`, `src/world/politicsCommands.ts`
- `src/protocol/politicsSchemas.ts`, `src/view/viewFor.ts`, `src/i18n/ukPolitics.ts`, `src/i18n/enPolitics.ts`
- `test/scenes-and-bots-s04.test.ts` *(новий)*

- [x] **Крок 1:** Реалізувати `src/world/scenes.ts` із підтримкою **соло, PvP та командних форматів `1v1`, `2v2`, `3v3` (`sideA` vs `sideB`)**:
  - 5 ілюмінованих сцен (`"tavern_dice" | "tafl_board" | "public_disputation" | "archery_tourney" | "honor_duel"`).
  - Команди `openBookScene`, `joinBookScene`, `cancelBookScene`, `chooseSceneMove` із повним ескроу ставок кожного учасника (`stakeEscrowGold` у `totalWorldGold`).
  - **Одночасний таємний хід (`simultaneous hidden commit`):** у `viewFor` обраний у поточному раунді прийом учасників чужої команди маскується (`moveCommitted: true`, без назви прийому) до завершення раунду; напарники в `2v2 / 3v3` отримують бонус синергії за взаємодоповнювальні прийоми.
- [x] **Крок 2:** Навчити 5 характерних ботів у `src/bots/politicsBot.ts` жити всіма механіками Спринта 04:
  - *Еразм Справедливий* балотується в Народні Старшини, проводить інспекції фальшивих клейм і будує Толоку;
  - *Мартін Золота Вага* торгується на 25-сек Бліц-Аукціонах та видає позики/контракти;
  - *Гольц* і *Бруно* скріплюють прямі маршрути возів `supply_route` і тримають сезонну квоту;
  - *Вдова Рейвен* веде операції Синдикату та продає ліки в Аптеці; боти приймають виклики у Міні-Сцени й голосують у Магістраті та Суді.
- [x] **Крок 3:** Прогнати 2-річну симуляцію `pnpm balance:sim` і тести `test/scenes-and-bots-s04.test.ts` (PvP `1v1` і командні `2v2/3v3` сцени без витоку ходів у `viewFor`, детермінізм на 2 роки, здорова `townTreasuryGold`, нуль витоків золота).
- [x] **Крок 4:** Коміт `feat(core): add 1v1/2v2/3v3 PvP & co-op Book of Hours scenes and Sprint 04 bot AI`.

---

## Задача 5: Сцена `PixiJS v8`: Договірні Вози, Приватні Плащі Оперативників, Живі Ліхтарі Варти, Павільйон Аукціону та Заграва Лих

**Файли в `packages/renderer`:**
- `src/sprites/CaravanCart.ts` / `src/sprites/SupplyCartSprite.ts` *(або розширення)*
- `src/layers/NightLightLayer.ts`, `src/layers/WorldSortedLayer.ts`
- `test/camera-renderer.test.ts`

- [x] **Крок 1:** Перевести `NightLightLayer.ts` на реальні координати `computeWatchLanterns` із `@guildmark/core` (100% збіг світлових кіл на мапі з геймплейним перехопленням і наказами Капітана Варти + Квартальної Сторожі) та додати заграву у кварталі розкритої пожежі (`revealedDisaster.kind === "fire"`).
- [x] **Крок 2:** Відмалювати у `WorldSortedLayer.ts`:
  - Живі **Договірні Вози (`supplyCarts`)** між цехами з парними геральдичними кольорами обох домів;
  - **Власних таємних оперативників Синдикату (`ownOperatives`)** у плащах (оскільки `viewFor` фільтрує масив, клієнт фізично малює лише своїх агентів на маршруті повз варту!);
  - Ярмарковий шатер на `plaza_market` під час активного **Бліц-Аукціону** (з підтримкою кліку на сцені!).
- [x] **Крок 3:** Перевірити `camera-renderer.test.ts` (0 імпортів Preact, плавні 120 FPS, коректний `footY`).
- [x] **Крок 4:** Коміт `feat(renderer): render supply carts, own Syndicate operatives, synced watch lanterns, and auction pavilion`.

---

## Задача 6: Інтерфейс «Nocturne Codex», Точки Світу (`play.ts`), Міні-Сцени `1v1..3v3`, Річний Фоліант та `SaveStore v4`

**Файли в `packages/ui` та `packages/desktop`:**
- `packages/ui/src/windows/book/MagistratTab.tsx` *(новий — ~220 рядків: 4 посадники, укази, Толока, Публічний Суд)*
- `packages/ui/src/windows/book/PactsTab.tsx`, `packages/ui/src/windows/book/PactCharterModal.tsx` *(новий — ~210 рядків: `.vellum-doc` конструктор 5 розумних клаузул із сезонною квотою + `Vendetta` / `Wergild` із двома `WaxSeal`)*
- `packages/ui/src/windows/FairAuctionModal.tsx` *(новий — ~180 рядків: живий таймер 25-сек торгів, ставки з кишені/скрині)*
- `packages/ui/src/windows/SyndicateModal.tsx` *(новий — ~200 рядків: денні й нічні операції з Портової Слободи, вибір маршруту підходу, Квартальна Сторожа, розвідане лихо)*
- `packages/ui/src/windows/BookOfHoursSceneModal.tsx` *(новий — ~220 рядків: лобі команд `1v1/2v2/3v3` + тактичні раунди 5 міні-сцен Часослова)*
- `packages/ui/src/windows/YearFolioModal.tsx` *(новий — ~150 рядків: річний літопис на `.vellum-doc` із `WaxSeal`)*
- `packages/ui/src/play.ts`, `packages/ui/src/windows/LandmarkActivityModal.tsx`, `packages/ui/src/hud/TopBar.tsx`, `packages/ui/src/hud/LedgerDock.tsx`, `packages/ui/src/windows/DynastyBook.tsx`, `packages/ui/src/App.tsx`
- `packages/ui/src/gallery/fixtures.ts`, `packages/ui/src/gallery/Gallery.tsx`, `packages/ui/test/ui-guards.test.tsx`
- `packages/desktop/src/host/saveWorldSchema.ts`, `packages/desktop/src/host/saveStore.ts`, `packages/desktop/test/host-security-saves.test.ts`

- [x] **Крок 1:** Додати `MagistratTab.tsx` у `DynastyBook.tsx` (з компактною шапкою без перенесення рядків і `Zero CLS`) та розширити `PactsTab.tsx` конструктором `PactCharterModal.tsx` (`.vellum-doc` із двома `WaxSeal`, квотою поставки та станом `Vendetta` / `Wergild`).
- [x] **Крок 2:** Прив'язати живі точки мапи у `play.ts` / `LandmarkActivityModal.tsx` (`plot_wharf_store` -> Синдикат, `plot_magistrat` -> Магістрат/Суд/Диспут, `plot_crossroads_inn` -> Кості, `plaza_market` / банер у `TopBar.tsx` -> Бліц-Аукціон) та створити модальні вікна `FairAuctionModal.tsx`, `SyndicateModal.tsx`, `BookOfHoursSceneModal.tsx` (`1v1/2v2/3v3`) і `YearFolioModal.tsx`, обгорнуті в `PanelErrorBoundary`).
- [x] **Крок 3:** Підняти `SAVE_SCHEMA_VERSION = 4` у `saveStore.ts` / `saveWorldSchema.ts` (повна зворотна сумісність із `v1..v3`), додати всі нові стани у `#gallery` (`UK + EN`, кегль `>= 12px`, `Zero CLS`) та розширити `ui-guards.test.tsx` і `host-security-saves.test.ts`.
- [x] **Крок 4:** Оновити статус Спринта 04 у `ROADMAP.md` і прогнати фінальні ворота якості: `pnpm typecheck`, `pnpm test`, `pnpm build` та `pnpm balance:sim`.
- [x] **Крок 5:** Коміт `feat(ui,desktop): add Magistrat & Court, 25s Blitz Auctions, Smart Charters, Syndicate, 1v1-3v3 Book of Hours scenes, Year Folio, and SaveStore v4`.
