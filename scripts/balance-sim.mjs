#!/usr/bin/env node
/**
 * 2-year headless balance run of Kronburg in two tables (classic 3-guild + guildless freeburgher).
 * Exits 0 iff world gold is conserved to the coin and every guild and the free house thrive.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createViteServer } from "vitest/node";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// Core ships TypeScript with extensionless imports, so it is loaded through Vite's SSR transform.
const vite = await createViteServer({
  root,
  logLevel: "error",
  appType: "custom",
  server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});

let ok = true;
try {
  const core = await vite.ssrLoadModule("/packages/core/src/index.ts");
  const scenarios = [
    { title: "Kronburg Classic 3-Guild Table", townId: "kronburg", playerOrigin: "yeomen" },
    { title: "Kronburg Guildless Freeburgher Table", townId: "kronburg", playerOrigin: "freeman" },
    { title: "Nebelsteg Classic 3-Guild Table", townId: "nebelsteg", playerOrigin: "yeomen" },
    { title: "Nebelsteg Guildless Freeburgher Table", townId: "nebelsteg", playerOrigin: "freeman" },
  ];
  for (const s of scenarios) {
    const t0 = performance.now();
    const r = core.runBalanceScenario({
      years: 2,
      townId: s.townId,
      playerOrigin: s.playerOrigin,
      drivePlayerWithAi: true,
    });
    const ms = Math.round(performance.now() - t0);
    console.log(`\n== ${s.title} (${s.townId}, player: ${s.playerOrigin}, ${r.minutes} min in ${ms} ms) ==`);
    console.table(
      r.houses.map((h) => ({
        House: h.houseName,
        "Guild/Origin": h.guild ?? h.origin,
        Gold: `${h.gold0} -> ${h.gold}`,
        Renown: `${h.renown0} -> ${h.renown}`,
        Worth: `${h.worth0} -> ${h.worth}`,
        "Guildmark/Civic": h.guild ? `GM ${h.guildmarkRank}` : `Civic ${h.civicRank}`,
        Home: h.homeLevel,
        Yards: h.workshops,
        "Sales Y1/Y2": h.salesByYear.join(" / "),
      }))
    );
    const sales = r.lastYearGuildSales;
    console.log(
      `World gold ${r.totalGold0} -> ${r.totalGold} | treasury ${r.treasuryGold} | caravans ${r.caravansCompleted} | ` +
        `Y2 sales yeomen ${sales.yeomen}, craftsmen ${sales.craftsmen}, merchants ${sales.merchants}`
    );
    const failures = core.balanceFailures(r);
    for (const f of failures) console.error(`  FAIL: ${f}`);
    if (failures.length === 0) console.log("  OK");
    ok &&= failures.length === 0;
  }
} catch (err) {
  console.error(err);
  ok = false;
} finally {
  await vite.close();
}
process.exit(ok ? 0 : 1);
