# Guildmark — План Спринта 03: Жива Династія Крізь Роки, Дерево Традицій, Коаліції та Редактор Міст (`SPRINT_03_PLAN.md`)

> **Для будь-якого виконавця (Antigravity Remote Agent або Claude Code Worker):** Обов'язково спершу прочитай [`AGENTS.md`](./AGENTS.md), [`CLAUDE.md`](./CLAUDE.md), [`ARCHITECTURE.md`](./ARCHITECTURE.md), [`GAME_DESIGN_CORE.md`](./GAME_DESIGN_CORE.md) та дизайн-специфікацію [`SPRINT_03_DESIGN.md`](./SPRINT_03_DESIGN.md). Виконуй задачі строго по черзі, відмічаючи чекбокси `- [x]`. Після кожної задачі мають проходити `pnpm typecheck`, `pnpm test` та `pnpm build`, після чого робиться чистий атомарний коміт. Тримай файли компактними (~200–350 рядків максимум).

---

## Задача 1: Життєвий Цикл Родини, Спадковість, Живе Наставництво та Родинні Реліквії

**Файли в `packages/core`:**
- `src/dynasty/lifecycle.ts` *(новий — ~230 рядків)*
- `src/dynasty/heirlooms.ts` *(новий — ~150 рядків)*
- `src/dynasty/traits.ts`, `src/dynasty/houseSeats.ts`
- `src/world/types.ts`, `src/world/activities.ts`, `src/world/tasks.ts`, `src/world/commands.ts`, `src/world/step.ts`
- `src/protocol/schemas.ts`, `src/view/viewFor.ts`, `src/i18n/uk.ts`, `src/i18n/en.ts`
- `test/dynasty-lifecycle.test.ts` *(новий)*

- [x] **Крок 1:** Розширити генеалогічні поля `DynastyMember` (`spouseMemberId?`, `parentIds?: readonly string[]`) та додати `AncestorRecord` (`dynasty.ancestors`) і `HeirloomId` (`dynasty.heirlooms`) із повною зворотною сумісністю в `ensureHouseSeats`.
- [x] **Крок 2:** Створити `src/dynasty/lifecycle.ts`:
  - На межі нового року (`yearOf(world.minute) > yearOf(world0.minute)`) виконувати `stepYearLifecycle(world)`: старіння `+1` рік, детерміноване народження дітей у подружніх пар (`hiddenRoll(world.secret, ...)` із бонусом `nursery` та успадкуванням риси), повноліття у `16` років (створення `MemberPawn` і початкового фаху батьків), природний відхід старійшин (`64+`) із записом у `ancestors`, автоматичною передачею персня Голови Роду та безшовною пересадкою людського `TableSeat` на живого дорослого спадкоємця (або прибуття кузена, якщо дорослих не лишилося).
  - Команда `electHouseHead` (вибір Голови Роду; у спільному Домі через `House Vote` або згоду партнерів).
- [x] **Крок 3:** Додати домашню активність `"mentor_heir"` (дорослий навчає підлітка `< 16` років вдома: `+tradeXp` та шанс передати рису) і `src/dynasty/heirlooms.ts` (6 родинних реліквій, що автоматично присуджуються за досягнення та дають системні бонуси мешканцям дому).
- [x] **Крок 4:** Покрити тестами `test/dynasty-lifecycle.test.ts` (народження й дорослішання у 16 років із появою пішака, зміна покоління без втрати `TableSeat` і `totalWorldGold`, наставництво та реліквії).
- [x] **Крок 5:** Коміт `feat(core): add generational lifecycle, child heredity, mentorship, and house heirlooms`.

---

## Задача 2: Двопечаткові Шлюбні Грамоти з Приданим, Цеховим Мостом та Учнівством у Союзників

**Файли в `packages/core`:**
- `src/dynasty/marriage.ts` *(новий — ~240 рядків)*
- `src/dynasty/houseSeats.ts`, `src/world/houseVotes.ts`, `src/world/commands.ts`, `src/world/step.ts`
- `src/protocol/schemas.ts`, `src/view/viewFor.ts`, `src/i18n/uk.ts`, `src/i18n/en.ts`
- `test/marriage-charters.test.ts` *(новий)*

- [x] **Крок 1:** Створити `src/dynasty/marriage.ts`:
  - Модель `MarriageProposal` (`id`, `proposerDynastyId`, `targetDynastyId`, `proposerMemberId`, `targetMemberId`, `receivingDynastyId`, `dowryGold`, `escrowGold`, `createdAtMinute`, `expiresAtMinute`). `escrowGold` входить у `totalWorldGold(world)`!
  - Команди `proposeMarriage`, `respondMarriage` (`accept: boolean`), `cancelMarriageProposal` та `fosterApprentice` (сезонне учнівство підлітка/молодого родича у союзному Домі з Вітальнею `parlour`, що дає початковий фах союзної гільдії).
- [x] **Крок 2:** При скріпленні шлюбу:
  - Обраний член родини переходить у `receivingDynastyId` разом зі своїм `guild` та `guildRank` (відкриваючи **Цеховий Міст**!), оновлюються `spouseMemberId`, `pawns` обох домів, передається `dowryGold`, створюється скріплена сургучем шлюбна грамота в `world.pacts` і завершується строк прострочених пропозицій із поверненням ескроу.
  - Захистити приватні пропозиції у `viewFor.ts` (бачать лише дві залучені сторони!).
- [x] **Крок 3:** Інваріантні тести `test/marriage-charters.test.ts` (крос-гільдійський шлюб відкриває будівництво нової гільдії, збереження `totalWorldGold` при прийнятті/відхиленні/простроченні грамоти, секретність у `viewFor`).
- [x] **Крок 4:** Коміт `feat(core): implement two-seal marriage charters with dowry escrow, guild bridge, and foster apprenticeship`.

---

## Задача 3: Дерево 9 Традицій, Подвір'я Садиби, Переїзд із Орендою, Вільна Артель, Печатні Льохи та Теми Року

**Файли в `packages/core`:**
- `src/dynasty/traditions.ts` *(новий — ~160 рядків)*
- `src/economy/freeCompany.ts` *(новий — ~160 рядків)*
- `src/economy/cellars.ts` *(новий — ~150 рядків)*
- `src/world/yearThemes.ts` *(новий — ~140 рядків)*
- `src/dynasty/homestead.ts`, `src/towns/kronburgPlots.ts`, `src/world/homeCommands.ts`, `src/world/step.ts`, `src/world/stepEconomy.ts`
- `src/protocol/schemas.ts`, `src/view/viewFor.ts`, `src/i18n/uk.ts`, `src/i18n/en.ts`
- `test/traditions-estate-cellars.test.ts` *(новий)*

- [x] **Крок 1:** Розгорнути **Дерево 9 Традицій Дому** у 3 гілках (`adoptTradition` за порогами Слави й попереднім вузлом гілки) та підключити їхні системні ефекти (ріст Клейма, фірмова націнка патриціїв `signature_wares`, швидша витримка льохів, повільніший знос даху, бонус Слави громади).
- [x] **Крок 2:** Додати **4 Подвірні Об'єкти Садиби (`HomesteadYardId`: `watch_kennel`, `orchard_well`, `heraldic_wall`, `swift_stable`)** та **Переїзд на Верхню Терасу з Орендою Старого Житла (`relocateManor`)**:
  - Додати вільну ділянку садиби Верхнього Міста `manor_upper_patrician` у `kronburgPlots.ts` (`validateTown` зелений!).
  - Здані в оренду попередні садиби (`homestead.leasedPlotIds`) щосвітанку приносять чинш зі скарбниці міста, а `swift_stable` прискорює ходьбу пішаків родини на `+20%`.
- [x] **Крок 3:** Реалізувати **Вільну Сезонну Артель (`Free Company`)** для `isFreeHouse` із `civicRank >= 2` (сезонні громадські підряди на мапі з оплатою зі скарбниці міста), **Печатні Льохи Витримки (`AgedCellarBatch` на 1–2 сезони з подвійною ціною визрілого товару)** та **Щорічні Теми Світу (`YearThemeId`)**, що детерміновано змінюють ринковий попит і каравани кожного року.
- [x] **Крок 4:** Інваріантні тести `test/traditions-estate-cellars.test.ts` (дерево традицій, переїзд садиби + світанкова оренда, витримка бочок у льоху, контракти Вільної Артелі, збереження `totalWorldGold`).
- [x] **Крок 5:** Коміт `feat(core): add 9-node Tradition Tree, homestead yard upgrades, manor relocation & lease, Free Company, aged cellars, and Year Themes`.

---

## Задача 4: П'ять Характерних Ботів із Дипломатичною Пам'яттю та Цехові Коаліції

**Файли в `packages/core`:**
- `src/politics/diplomacy.ts` *(новий — ~180 рядків)*
- `src/politics/coalitions.ts` *(новий — ~200 рядків)*
- `src/bots/archetypes.ts`, `src/bots/stepBots.ts`, `src/towns/kronburgPlots.ts`, `src/world/create.ts`, `src/world/commands.ts`, `src/world/step.ts`
- `test/coalitions-diplomacy.test.ts` *(новий)*

- [x] **Крок 1:** Ввести 5-й авторський Дім у Кронбурзі — **Еразм Справедливий (`dyn_erasmus`, Вільний Народний Трибун, `origin: "freeman"`)** з власною садибою `manor_suburb_tribune`, щоб за столом діяли всі **5 легендарних характерів** (*Гольц, Бруно, Золота Вага, Вдова Рейвен, Еразм*).
- [x] **Крок 2:** Створити `src/politics/diplomacy.ts`:
  - Симетрична/спрямована таблиця `HouseRelation` (`trust: -100..100`, останні події `memories` — допомога найманою зміною, шлюб, спільний цех, ціновий демпінг чи розірваний пакт).
  - Автоматична реакція ботів на шлюбні пропозиції гравця та власне сватання/розвиток поколінь ботів у `stepBots.ts`!
- [x] **Крок 3:** Створити `src/politics/coalitions.ts`:
  - У кожній із 3 Гільдій (`yeomen`, `craftsmen`, `merchants`) діє `GuildCoalition` з обраним **Цехмістром (`aldermanDynastyId`)**, голосами членів гільдії (`castGuildVote`) та чинним **Цеховим Статутом (`GuildStatute`: `"open_craft" | "competitor_quota" | "joint_supply" | "hallmark_feast"`)**.
  - При `"competitor_quota"` заснування дублюючої крамниці в кварталі не-Цехмістром коштує підвищений цеховий збір у скарбницю міста.
- [x] **Крок 4:** Оновити 2-річну симуляцію `pnpm balance:sim` і тести `test/coalitions-diplomacy.test.ts` (усі 5 ботів живуть крізь роки, пам'ятають образи й дружбу, голосують у Цехових Коаліціях, `totalWorldGold` незмінний).
- [x] **Крок 5:** Коміт `feat(core): add 5th bot House Erasmus, diplomatic memory, and Guild Coalitions with alderman statutes`.

---

## Задача 5: Візуалізація на Сцені `PixiJS v8`: Подвірні Об'єкти Садиби, Орендовані Доми та Садиба Еразма

**Файли в `packages/renderer`:**
- `src/sprites/homes.ts`, `src/sprites/WorkshopYard.ts`, `src/sprites/CitizenPawn.ts`
- `src/layers/WorldSortedLayer.ts`
- `test/camera-renderer.test.ts`

- [x] **Крок 1:** Намалювати на садибних ділянках у `homes.ts` / `WorkshopYard.ts` 4 видимі об'єкти двору (`watch_kennel` — будка й сторожовий пес, `orchard_well` — квітучий садок і кам'яна криниця, `heraldic_wall` — мурована огорожа зі щитом роду, `swift_stable` — навіс конюшні з конем).
- [x] **Крок 2:** Відображати візуальний знак зданої в оренду попередньої оселі (`leasedPlotIds`), вільну патриціанську ділянку Верхнього Міста для переїзду та геральдику 5-го роду Еразма (`scales`/`book` палітра).
- [x] **Крок 3:** Оновити `camera-renderer.test.ts` (0 імпортів Preact, коректне Y-сортування всіх нових садиб і дворів).
- [x] **Крок 4:** Коміт `feat(renderer): render homestead courtyard upgrades, leased houses, and House Erasmus`.

---

## Задача 6: «Гобелен Роду», Двопечаткові Шлюбні Грамоти, Коаліції, Печатні Льохи та `SaveStore v3`

**Файли в `packages/ui` та `packages/desktop`:**
- `packages/ui/src/windows/book/LineageTab.tsx`, `packages/ui/src/windows/book/TapestryTree.tsx` *(новий — ~180 рядків)*
- `packages/ui/src/windows/book/TraditionTree.tsx` *(новий — ~150 рядків)*
- `packages/ui/src/windows/book/CoalitionsTab.tsx` *(новий — ~180 рядків: Цехові Коаліції, дипломатична пам'ять 5 Домів і Вільна Артель)*
- `packages/ui/src/windows/MarriageCharterModal.tsx` *(новий — ~190 рядків: `.vellum-doc` із двома сургучними печатками `WaxSeal`)*
- `packages/ui/src/windows/HomesteadWindow.tsx`, `packages/ui/src/windows/book/SeasonsTab.tsx` *(Печатні льохи + Тема Року в `TopBar`/`SeasonsTab`)*
- `packages/ui/src/gallery/fixtures.ts`, `packages/ui/src/gallery/Gallery.tsx`, `packages/ui/test/ui-guards.test.tsx`
- `packages/desktop/src/host/saveStore.ts`, `packages/desktop/test/host-security-saves.test.ts`

- [x] **Крок 1:** Перетворити `LineageTab.tsx` на ілюстрований розворот **Гобелена Роду** (`TapestryTree.tsx` з поколіннями, подружжями, дітьми, предками й реліквіями + `TraditionTree.tsx` із 3 гілками навколо Родового Вогнища + кнопка сватання).
- [x] **Крок 2:** Створити `MarriageCharterModal.tsx` на світлому пергаменті `.vellum-doc` із **двома векторними печатками `WaxSeal`** обох Домів, вибором наречених, наочним бейджем «Цеховий Міст» і ползунком Приданого.
- [x] **Крок 3:** Розширити `HomesteadWindow.tsx` (4 подвірні об'єкти, наставництво дітей `"mentor_heir"`, переїзд у Верхнє Місто з орендою старого житла), додати Печатні Льохи й банер **Теми Року** у `SeasonsTab.tsx` / `TopBar.tsx` та вкладку **Коаліції й Двори (`CoalitionsTab.tsx`)** у Книзі Роду (голосування за Цехмістра, відносини з 5 Домами й підряди Вільної Артелі).
- [x] **Крок 4:** Оновити `SAVE_SCHEMA_VERSION = 3` у `packages/desktop/src/host/saveStore.ts` (зі зворотною сумісністю v1/v2 сейвів!), додати нові фікстури у `#gallery` (`UK + EN`, `>= 12px`, `Zero CLS`) і покрити тестами.
- [x] **Крок 5:** Коміт `feat(ui,desktop): add Family Tapestry, two-seal Marriage Charters, Tradition Tree, Guild Coalitions, and SaveStore v3`.

---

## Задача 7: Візуальний Редактор Міста (`#editor`) із Валідатором та Тепловою Мапою Справедливості

**Файли в `packages/core` та `packages/ui`:**
- `packages/core/src/towns/fairness.ts` *(новий — ~140 рядків: розрахунок пішої доступності садиб і трафіку вулиць)*
- `packages/ui/src/editor/TownEditor.tsx` *(новий — ~230 рядків)*
- `packages/ui/src/editor/EditorCanvas.tsx` *(новий — ~240 рядків)*
- `packages/ui/src/editor/EditorInspector.tsx` *(новий — ~170 рядків)*
- `packages/ui/src/App.tsx`, `packages/ui/src/store/types.ts`, `packages/ui/src/store/store.ts`
- `packages/ui/src/gallery/fixtures.ts`, `packages/ui/src/gallery/Gallery.tsx`, `packages/ui/test/ui-guards.test.tsx`
- `packages/core/test/town-fairness.test.ts` *(новий)*

- [x] **Крок 1:** Створити `packages/core/src/towns/fairness.ts`:
  - Чиста функція `analyzeTownFairness(graph)` — обчислює через `findWalkRoute` час ходу від кожної ділянки `manor` до ключових точок міста (Магістрат, Дім Цехів, Ринкова площа, Струмок), індекс рівності стартових садиб (`0..100`) та частоту навантаження кожного `WaySpline`!
- [x] **Крок 2:** Створити візуальний редактор `#editor` (`TownEditor.tsx`, `EditorCanvas.tsx`, `EditorInspector.tsx`) і підключити маршрут `#editor` у `App.tsx`:
  - Інтерактивне полотно мапи (панорамування/зум, клік і перетягування вузлів/дверей/точок сплайнів, додавання `WaySpline`, `PlazaZone`, `PlotSpot`, `TriggerGate`).
  - Перемикач шару **Теплової Мапи Трафіку й Справедливості Садиб**, живий список попереджень `validateTown(draftGraph)` та кнопка копіювання/експорту JSON графа міста.
- [x] **Крок 3:** Додати фікстуру редактора `#editor` у `#gallery`, покрити тестами `town-fairness.test.ts` + `ui-guards.test.tsx` і оновити чекбокси в `ROADMAP.md` та `SPRINT_03_PLAN.md`.
- [x] **Крок 4:** Фінальний гейт (`pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm balance:sim`) і коміт `feat(core,ui): build interactive #editor with spline/plaza/plot tools and fairness traffic heatmap`.
