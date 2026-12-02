# Guildmark — План Спринта 04: Магістрат, Бліц-Аукціони, Сургучні Грамоти, Синдикат, Суд і Міні-Сцени (`SPRINT_04_PLAN.md`)

> **Для будь-якого виконавця (Antigravity Remote Agent або Claude Code Worker):** Обов'язково спершу прочитай [`AGENTS.md`](./AGENTS.md), [`CLAUDE.md`](./CLAUDE.md), [`ARCHITECTURE.md`](./ARCHITECTURE.md), [`GAME_DESIGN_CORE.md`](./GAME_DESIGN_CORE.md) та дизайн-специфікацію [`SPRINT_04_DESIGN.md`](./SPRINT_04_DESIGN.md). Виконуй задачі строго по черзі, відмічаючи чекбокси `- [x]`. Після кожної задачі мають проходити `pnpm typecheck`, `pnpm test` та `pnpm build`, після чого робиться чистий атомарний коміт. Тримай файли компактними (~200–350 рядків максимум).

---

## Задача 1: Магістрат (4 Посадники + Народний Старшина), Міжцехова Толока та 25-сек Ярмаркові Бліц-Аукціони

**Файли в `packages/core`:**
- `src/politics/magistrat.ts` *(новий — ~230 рядків)*
- `src/politics/civicProjects.ts` *(новий — ~190 рядків)*
- `src/economy/auctions.ts` *(новий — ~210 рядків)*
- `src/world/types.ts`, `src/world/create.ts`, `src/world/step.ts`, `src/world/stepEconomy.ts`, `src/world/stepCaravans.ts`, `src/world/commands.ts`
- `src/protocol/schemas.ts`, `src/view/viewFor.ts`, `src/i18n/uk.ts`, `src/i18n/en.ts`
- `test/magistrat-auctions.test.ts` *(новий)*

- [ ] **Крок 1:** Реалізувати `src/politics/magistrat.ts`:
  - 4 виборні крісла (`burgomaster`, `watch_captain`, `customs_warden`, `peoples_tribune` — останнє строго для `isFreeHouse`), голосування `castMagistratVote`, світанкові жалування зі скарбниці та важелі посад: `enactTownDecree` (`"standard_charter" | "paved_highways" | "fire_cisterns" | "open_gates_week"`), `setWatchDistrict`, `setGateTariff` (`"low" | "normal" | "high"`).
- [ ] **Крок 2:** Реалізувати `src/politics/civicProjects.ts` («Цехова Толока»):
  - Сезонні спільні проєкти трьох гільдій із призовим фондом `rewardEscrowGold` (входить у `totalWorldGold(world)`!), команда `contributeCivicProject` та пропорційний розподіл винагороди й Слави при завершенні.
- [ ] **Крок 3:** Реалізувати `src/economy/auctions.ts` (25-хвилинні Ярмаркові Бліц-Аукціони):
  - Сезонне відкриття лота, команда `placeAuctionBid` із миттєвим поверненням ескроу попередньому лідеру та анти-снайпінг продовженням `+5` хв, видача лота переможцю з переказом `leadingBidEscrowGold` у `townTreasuryGold`.
- [ ] **Крок 4:** Інтегрувати у `WorldState`, `viewFor.ts`, Zod-схеми та покрити інваріантними тестами `test/magistrat-auctions.test.ts` (`totalWorldGold` незмінний при будь-яких ставках аукціону, пожертвах толоки, тарифах і указах; `peoples_tribune` недоступний цеховому магнату).
- [ ] **Крок 5:** Коміт `feat(core): add Magistrat offices, cross-guild civic projects, and escrow blitz auctions`.

---

## Задача 2: Двосторонні Розумні Грамоти із Сургучем, Договірні Вози Постачання та Позики під Прилавок

**Файли в `packages/core`:**
- `src/politics/pacts.ts` *(новий — ~260 рядків)*
- `src/world/stepSupplyCarts.ts` *(новий — ~170 рядків)*
- `src/dynasty/houseSeats.ts`, `src/world/houseVotes.ts`, `src/world/types.ts`, `src/world/step.ts`, `src/world/stepEconomy.ts`, `src/world/stepCaravans.ts`, `src/world/commands.ts`
- `src/protocol/schemas.ts`, `src/view/viewFor.ts`, `src/i18n/uk.ts`, `src/i18n/en.ts`
- `test/smart-pacts-carts.test.ts` *(новий)*

- [ ] **Крок 1:** Розширити `Pact` та додати `PactProposal` у `src/politics/pacts.ts`:
  - 5 системних клаузул (`supply_route`, `tolling_order`, `counter_loan`, `caravan_convoy`, `trade_boycott`) + опційна застава честі `collateralEscrowGold` (входить у `totalWorldGold`!).
  - Команди `proposePact`, `respondPact`, `cancelPactProposal` (із підтримкою `House Vote` для великих сум і суворим allowlist у `viewFor`, де відкриті пропозиції бачать лише 2 сторони).
- [ ] **Крок 2:** Створити `src/world/stepSupplyCarts.ts`:
  - Живі договірні вози `SupplyCart` на вулицях `KRONBURG_TOWN` за клаузулою `supply_route` (везуть сировину з двору Іомена прямо в цех Ремісника з ескроу оплати) та виконання давальницьких замовлень `tolling_order`.
- [ ] **Крок 3:** Підключити автоматичне утримання `25%` виторгу крамниці боржника на користь кредитора за `counter_loan` у `stepEconomy.ts`, знижку конвою `caravan_convoy` у `stepCaravans.ts`, штраф бойкоту `trade_boycott` та стягнення застави при `breakPact`.
- [ ] **Крок 4:** Інваріантні тести `test/smart-pacts-carts.test.ts` (рух договірного воза, погашення позики під прилавок до останньої монети, розкол сургучу із заставою, нуль витоків у `viewFor`, збереження `totalWorldGold`).
- [ ] **Крок 5:** Коміт `feat(core): implement smart wax-seal pacts, live supply carts, tolling orders, and counter loans`.

---

## Задача 3: Нічний Синдикат, Патрулі з Ліхтарями, Фальшиве Клеймо, Експертиза Аптеки, Суд, Кровні Чвари та Річний Фоліант

**Файли в `packages/core`:**
- `src/politics/syndicate.ts` *(новий — ~250 рядків)*
- `src/politics/court.ts` *(новий — ~220 рядків)*
- `src/world/yearFolio.ts` *(новий — ~140 рядків)*
- `src/dynasty/health.ts`, `src/world/healing.ts`, `src/world/types.ts`, `src/world/step.ts`, `src/world/commands.ts`
- `src/protocol/schemas.ts`, `src/view/viewFor.ts`, `src/i18n/uk.ts`, `src/i18n/en.ts`
- `test/syndicate-court-vendetta.test.ts` *(новий)*

- [ ] **Крок 1:** Реалізувати `src/politics/syndicate.ts`:
  - Детермінована спільна функція `computeWatchLanterns(world)` (патрулі варти + посилений квартал Капітана Варти + сусідська `districtWatch`).
  - Команди `fundDistrictWatch`, `sellSmuggledGoods` та `launchNightOp` (`"smuggle_cargo" | "spy_ledger" | "forge_guildmark" | "sabotage_yard" | "night_poison"`): перевірка перетину зі світлом ліхтарів і `watch_kennel`, запис розвіданого сезонного лиха у `secretBag.scoutedDisasterSeason` (проєктується у `viewFor` виключно для дому-розвідника!).
- [ ] **Крок 2:** Додати стан `"poisoned"` у `health.ts` та видачу **Опечатаного Лікарського Свідоцтва (`physician_seal`)** у `healing.ts`, коли лікар Аптеки зцілює отруєного персонажа, плюс перевірку фальшивого клейма `inspectWorkshop` Народним Старшиною або Цехмістром.
- [ ] **Крок 3:** Реалізувати `src/politics/court.ts` та `src/world/yearFolio.ts`:
  - Докази `CourtEvidence`, позови `fileCourtCase`, голосування посадників `voteCourtCase` і детермінований вирок із грошовою компенсацією жертві, **Кровні Чвари (`Vendetta`)** з мировим викупом `settleWergild`, а також щорічний літописний звіт `YearFolio` на межі року.
- [ ] **Крок 4:** Покрити тестами `test/syndicate-court-vendetta.test.ts` (стелс під ліхтарями, лікарська експертиза Аптеки -> вирок Суду, викриття фальшивого клейма, погашення `Vendetta` викупом, строга таємниця `scoutedDisaster` у `viewFor`, збереження `totalWorldGold`).
- [ ] **Крок 5:** Коміт `feat(core): add Night Syndicate stealth, physician evidence, Magistrat Court, vendettas, and Year Folio`.

---

## Задача 4: Міні-Сцени «Чорного Часослова» та Політично-Торговий ШІ 5 Ботів

**Файли в `packages/core`:**
- `src/world/scenes.ts` *(новий — ~220 рядків)*
- `src/bots/stepBots.ts`, `src/bots/politicsBot.ts` *(новий — ~190 рядків)*
- `src/bots/balanceHarness.ts`
- `src/world/types.ts`, `src/world/step.ts`, `src/world/commands.ts`, `src/protocol/schemas.ts`, `src/view/viewFor.ts`, `src/i18n/uk.ts`, `src/i18n/en.ts`
- `test/scenes-and-bots-s04.test.ts` *(новий)*

- [ ] **Крок 1:** Створити `src/world/scenes.ts`:
  - 5 ілюмінованих міні-сцен Часослова (`"tavern_dice" | "tafl_board" | "public_disputation" | "archery_tourney" | "honor_duel"`), 2-раундовий тактичний вибір підходу (`startBookScene`, `chooseSceneMove`), ескроу ставок `stakeEscrowGold` у `totalWorldGold`, розвідка лиха в костях, `battle_scar` у дуелях та призи турніру.
- [ ] **Крок 2:** Навчити 5 характерних ботів у `src/bots/politicsBot.ts` користуватися системами Спринта 04 відповідно до їхніх характерів:
  - *Еразм Справедливий* балотується в Народні Старшини, інспектує нечесні крамниці та вкладається в Толоку;
  - *Мартін Золота Вага* азартно торгується на Бліц-Аукціонах і пропонує контракти;
  - *Гольц* і *Бруно* укладають прямі маршрути сировини `supply_route`;
  - *Вдова Рейвен* плете нічну розвідку й торгує ліками; усі боти голосують у Магістраті та Суді.
- [ ] **Крок 3:** Прогнати 2-річну симуляцію `pnpm balance:sim` і тести `test/scenes-and-bots-s04.test.ts` (детермінізм на 2 роки, нуль витоків золота, жива економіка без виснаження скарбниці).
- [ ] **Крок 4:** Коміт `feat(core): add 5 Book of Hours mini-scenes and Sprint 04 bot politics & auction AI`.

---

## Задача 5: Сцена `PixiJS v8`: Договірні Вози Постачання, Живі Патрулі Варти, Намет Аукціону та Ефекти Лих

**Файли в `packages/renderer`:**
- `src/sprites/CaravanSprite.ts` / `src/sprites/SupplyCartSprite.ts` *(або розширення)*
- `src/layers/NightLightLayer.ts`, `src/layers/WorldSortedLayer.ts`, `src/layers/WeatherLayer.ts`
- `test/camera-renderer.test.ts`

- [ ] **Крок 1:** Перевести `NightLightLayer.ts` на реальні координати нічних патрулів `computeWatchLanterns` з `@guildmark/core`, щоб світлові кола ліхтарів на сцені на 100% збігалися з геймплейним стелсом та наказами Капітана Варти, плюс додати заграву у кварталі розкритої пожежі (`revealedDisaster.kind === "fire"`).
- [ ] **Крок 2:** Відмалювати у `WorldSortedLayer.ts` живі **Договірні Вози (`supplyCarts`)** між цехами з парними кольорами домів-партнерів, святковий ярмарковий павільйон на Ринковій площі під час активного **Бліц-Аукціону** та візуальні індикатори підробленого/перевіреного клейма й Квартальної Сторожі.
- [ ] **Крок 3:** Перевірити `camera-renderer.test.ts` (0 імпортів Preact, плавна інтерполяція на 120 FPS, коректний `footY`).
- [ ] **Крок 4:** Коміт `feat(renderer): render live supply carts, gameplay-synced watch lanterns, auction pavilion, and disaster glow`.

---

## Задача 6: Інтерфейс «Nocturne Codex»: Магістрат і Суд, 25-сек Бліц-Аукціон, Конструктор Грамот, Синдикат, Міні-Сцени, Річний Фоліант та `SaveStore v4`

**Файли в `packages/ui` та `packages/desktop`:**
- `packages/ui/src/windows/book/MagistratTab.tsx` *(новий — ~210 рядків: 4 посадники, укази, Цехова Толока, Публічний Суд)*
- `packages/ui/src/windows/book/PactsTab.tsx`, `packages/ui/src/windows/book/PactCharterModal.tsx` *(новий — ~200 рядків: `.vellum-doc` конструктор 5 розумних клаузул + мирова Wergild із двома `WaxSeal`)*
- `packages/ui/src/windows/FairAuctionModal.tsx` *(новий — ~170 рядків: живий банер і пульт 25-сек бліц-торгів)*
- `packages/ui/src/windows/NightSyndicateModal.tsx` *(новий — ~190 рядків: нічні операції, розвідка лиха, Квартальна Сторожа)*
- `packages/ui/src/windows/BookOfHoursSceneModal.tsx` *(новий — ~190 рядків: 5 міні-сцен у стилі ілюмінованого Часослова)*
- `packages/ui/src/windows/YearFolioModal.tsx` *(новий — ~150 рядків: річний літопис на `.vellum-doc` із `WaxSeal`)*
- `packages/ui/src/hud/TopBar.tsx`, `packages/ui/src/windows/DynastyBook.tsx`, `packages/ui/src/App.tsx`
- `packages/ui/src/gallery/fixtures.ts`, `packages/ui/src/gallery/Gallery.tsx`, `packages/ui/test/ui-guards.test.tsx`
- `packages/desktop/src/host/saveStore.ts`, `packages/desktop/test/host-security-saves.test.ts`

- [ ] **Крок 1:** Додати вкладку **Магістрат і Суд (`MagistratTab.tsx`)** у `DynastyBook.tsx` та розширити `PactsTab.tsx` конструктором розумних грамот `PactCharterModal.tsx` на світлому пергаменті `.vellum-doc` із двома сургучними печатками `WaxSeal` та станом кровних чвар `Vendetta`.
- [ ] **Крок 2:** Створити живий індикатор у `TopBar.tsx` і модальне вікно **Бліц-Аукціону (`FairAuctionModal.tsx`)**, пульт **Нічного Синдикату (`NightSyndicateModal.tsx`)**, вікно **Міні-Сцен «Чорного часослова» (`BookOfHoursSceneModal.tsx`)** (із запуском зі списку активностей / HUD) та сувій **Річного Фоліанта (`YearFolioModal.tsx`)** (обгорнуті в `PanelErrorBoundary`).
- [ ] **Крок 3:** Оновити `SAVE_SCHEMA_VERSION = 4` у `packages/desktop/src/host/saveStore.ts` (повна сумісність зі збереженнями `v1..v3`), додати всі нові екрани у `#gallery` (`UK + EN`, кегль `>= 12px`, `Zero CLS`) та оновити тести `ui-guards.test.tsx` і `host-security-saves.test.ts`.
- [ ] **Крок 4:** Оновити статус Спринта 04 у `ROADMAP.md` та фінально прогнати `pnpm typecheck`, `pnpm test`, `pnpm build` і `pnpm balance:sim`.
- [ ] **Крок 5:** Коміт `feat(ui,desktop): add Magistrat & Court, Blitz Auctions, Smart Pact Charters, Night Syndicate, Book of Hours scenes, Year Folio, and SaveStore v4`.
