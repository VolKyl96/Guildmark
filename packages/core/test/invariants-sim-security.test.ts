import { describe, expect, it } from "vitest";
import {
  applyDelta,
  applyPlayerCommand,
  CUSTOMER_STRATA,
  ClientCommandSchema,
  computeDelta,
  createInitialWorld,
  getSlotOptionById,
  getSlotOptionsFor,
  GATE_TOLL_GOLD,
  GUILD_PETITION_RENOWN,
  HostCommandSchema,
  parseWireClientMessage,
  PLAYER_DYNASTY_ID,
  SafeIdSchema,
  scoreShop,
  stepWorld,
  totalWorldGold,
  viewFor,
  WireClientEnvelopeSchema,
  WORKSHOP_KINDS,
  type WorldState,
} from "../src/index";

const DAY = 1440;
const SECRET = 2654435769;

function world0(): WorldState {
  return createInitialWorld({ secret: SECRET });
}

function player(w: WorldState) {
  return w.dynasties.find((d) => d.id === PLAYER_DYNASTY_ID)!;
}

function ws(w: WorldState, id: string) {
  return w.workshops.find((x) => x.id === id)!;
}

function rawTotal(w: WorldState, workshopId: string): number {
  const task = player(w).hero.activeTask;
  return ws(w, workshopId).rawStock + (task?.targetWorkshopId === workshopId ? task.escrowRaw : 0);
}

describe("Kronburg world simulation & strict gold conservation", () => {
  it("creates a rich playable world at Day 1 06:00", () => {
    const w = world0();
    expect(w.minute).toBe(360);
    expect(w.dynasties).toHaveLength(5);
    expect(w.workshops).toHaveLength(10);
    expect(w.customers).toHaveLength(16);
    expect(new Set(w.customers.map((c) => c.stratum))).toEqual(new Set(CUSTOMER_STRATA));
    expect(w.pacts.filter((p) => p.status === "sealed")).toHaveLength(2);
    for (const shop of w.workshops) {
      expect(Number.isInteger(shop.priceGold) && shop.priceGold > 0).toBe(true);
    }
  });

  it("offers >= 2 slot options per slot for every workshop kind", () => {
    for (const kind of WORKSHOP_KINDS) {
      for (const slot of [0, 1, 2] as const) {
        const opts = getSlotOptionsFor(kind, slot);
        expect(opts.length).toBeGreaterThanOrEqual(2);
        for (const o of opts) expect(getSlotOptionById(o.id)).toBe(o);
      }
    }
  });

  it("conserves totalWorldGold exactly at every minute across 3 days, with real trade, deterministically", () => {
    const start = world0();
    const total0 = totalWorldGold(start);
    let w = start;
    for (let i = 0; i < 3 * DAY; i++) {
      w = stepWorld(w, 1);
      const total = totalWorldGold(w);
      if (total !== total0) throw new Error(`gold drift at minute ${w.minute}: ${total} != ${total0}`);
    }
    expect(w.minute).toBe(360 + 3 * DAY);
    expect(w.recentSales.length).toBeGreaterThan(0);
    expect(w.townTreasuryGold).not.toBe(start.townTreasuryGold);
    expect(w.dynasties.some((d, i) => d.gold !== start.dynasties[i].gold)).toBe(true);
    const strataSold = new Set(w.recentSales.map((s) => s.stratum));
    expect(strataSold.size).toBeGreaterThanOrEqual(2);
    for (const d of w.dynasties) expect(Number.isInteger(d.gold) && d.gold >= 0).toBe(true);
    for (const c of w.customers) expect(Number.isInteger(c.purseGold) && c.purseGold >= 0).toBe(true);

    // Determinism: same seed, same multi-minute stepping => identical world.
    const again = stepWorld(stepWorld(stepWorld(world0(), DAY), DAY), DAY);
    expect(JSON.stringify(again)).toBe(JSON.stringify(w));
  });

  it("conserves gold for equipping slots and crossing the toll gate", () => {
    let w = world0();
    const total0 = totalWorldGold(w);
    const opt = getSlotOptionsFor("bakery", 0)[0];
    const before = player(w).gold;
    w = applyPlayerCommand(w, PLAYER_DYNASTY_ID, {
      type: "equipSlot",
      workshopId: "wk_mill_bakery",
      slotIndex: 0,
      optionId: opt.id,
    });
    expect(ws(w, "wk_mill_bakery").slots[0]).toBe(opt.id);
    expect(player(w).gold).toBe(before - opt.installCostGold);
    expect(totalWorldGold(w)).toBe(total0);

    // Walk the hero out through the Imperial Gate (east of the market).
    const goldBeforeWalk = player(w).gold;
    w = applyPlayerCommand(w, PLAYER_DYNASTY_ID, { type: "moveHero", target: { x: 2300, y: 1450 } });
    expect(player(w).hero.travel).not.toBeNull();
    let walked = 0;
    for (; walked < 120 && player(w).hero.travel; walked++) {
      w = stepWorld(w, 1);
      expect(totalWorldGold(w)).toBe(total0);
    }
    expect(player(w).hero.travel).toBeNull();
    expect(goldBeforeWalk - player(w).gold).toBe(GATE_TOLL_GOLD);
    // Bots also trade with the town meanwhile, so compare with an idle player over the same minutes.
    expect(w.townTreasuryGold).toBe(stepWorld(world0(), walked).townTreasuryGold + opt.installCostGold + GATE_TOLL_GOLD);
  });
});

describe("Action escrow", () => {
  it("instant cancel refunds gold & raw 100% with zero reward", () => {
    const w0 = world0();
    const total0 = totalWorldGold(w0);
    const p0 = player(w0);
    const started = applyPlayerCommand(w0, PLAYER_DYNASTY_ID, {
      type: "startHeroTask",
      kind: "repair_hearth",
      targetWorkshopId: "wk_mill_bakery",
    });
    const task = player(started).hero.activeTask!;
    expect(task.escrowGold).toBeGreaterThan(0);
    expect(task.escrowRaw).toBe(1);
    expect(player(started).gold).toBe(p0.gold - task.escrowGold);
    expect(ws(started, "wk_mill_bakery").rawStock).toBe(ws(w0, "wk_mill_bakery").rawStock - 1);
    expect(totalWorldGold(started)).toBe(total0);

    const cancelled = applyPlayerCommand(started, PLAYER_DYNASTY_ID, { type: "cancelHeroTask" });
    expect(player(cancelled).gold).toBe(p0.gold);
    expect(player(cancelled).hero.activeTask).toBeNull();
    expect(ws(cancelled, "wk_mill_bakery").rawStock).toBe(ws(w0, "wk_mill_bakery").rawStock);
    expect(ws(cancelled, "wk_mill_bakery").wear).toBe(ws(w0, "wk_mill_bakery").wear);
    expect(totalWorldGold(cancelled)).toBe(total0);
  });

  it("partial-minute cancel (at night) grants zero reward and restores raw above max", () => {
    let w = stepWorld(world0(), 22 * 60 - 360); // 22:00 day 1, off-shift
    w = { ...w, workshops: w.workshops.map((x) => (x.id === "wk_mill_bakery" ? { ...x, rawStock: x.maxRawStock } : x)) };
    const total0 = totalWorldGold(w);
    const renown0 = player(w).renown;
    const wear0 = ws(w, "wk_mill_bakery").wear;
    const raw0 = rawTotal(w, "wk_mill_bakery");

    for (const kind of ["guild_petition", "repair_hearth"] as const) {
      let t = applyPlayerCommand(w, PLAYER_DYNASTY_ID, {
        type: "startHeroTask",
        kind,
        ...(kind === "repair_hearth" ? { targetWorkshopId: "wk_mill_bakery" } : {}),
      });
      const task = player(t).hero.activeTask!;
      t = stepWorld(t, task.durationMinutes - 1);
      expect(player(t).hero.activeTask).not.toBeNull();
      expect(rawTotal(t, "wk_mill_bakery")).toBe(raw0);
      t = applyPlayerCommand(t, PLAYER_DYNASTY_ID, { type: "cancelHeroTask" });
      expect(player(t).renown).toBe(renown0);
      expect(ws(t, "wk_mill_bakery").wear).toBe(wear0);
      expect(ws(t, "wk_mill_bakery").rawStock).toBe(raw0);
      expect(ws(t, "wk_mill_bakery").rawStock).toBeGreaterThan(ws(t, "wk_mill_bakery").maxRawStock - 1);
      expect(totalWorldGold(t)).toBe(total0);
    }
  });

  it("completion at endMinute applies the reward exactly once", () => {
    let w = stepWorld(world0(), 22 * 60 - 360);
    const total0 = totalWorldGold(w);
    const renown0 = player(w).renown;
    const treasury0 = w.townTreasuryGold;
    w = applyPlayerCommand(w, PLAYER_DYNASTY_ID, { type: "startHeroTask", kind: "guild_petition" });
    const task = player(w).hero.activeTask!;
    w = stepWorld(w, task.durationMinutes);
    expect(w.minute).toBe(task.endMinute);
    expect(player(w).hero.activeTask).toBeNull();
    expect(player(w).renown).toBe(renown0 + GUILD_PETITION_RENOWN);
    expect(w.townTreasuryGold).toBe(treasury0 + task.escrowGold);
    expect(applyPlayerCommand(w, PLAYER_DYNASTY_ID, { type: "cancelHeroTask" })).toBe(w);
    w = stepWorld(w, 60);
    expect(player(w).renown).toBe(renown0 + GUILD_PETITION_RENOWN);
    expect(totalWorldGold(w)).toBe(total0);

    let r = stepWorld(world0(), 22 * 60 - 360);
    r = { ...r, workshops: r.workshops.map((x) => (x.id === "wk_mill_bakery" ? { ...x, wear: 70 } : x)) };
    r = applyPlayerCommand(r, PLAYER_DYNASTY_ID, {
      type: "startHeroTask",
      kind: "repair_hearth",
      targetWorkshopId: "wk_mill_bakery",
    });
    r = stepWorld(r, player(r).hero.activeTask!.durationMinutes);
    expect(ws(r, "wk_mill_bakery").wear).toBe(0);
  });
});

describe("Protocol & delta fuzzing", () => {
  const hostileIds = ["__proto__", "constructor", "prototype", "toString", "valueOf", "hasOwnProperty", "", "a".repeat(65), "bad id", "x/y", "ü"];
  const hostileNumbers = [NaN, Infinity, -Infinity, 1e300, -1, 0, 1.5];

  it("SafeIdSchema rejects prototype keys, bad characters and oversized ids", () => {
    for (const id of hostileIds) expect(SafeIdSchema.safeParse(id).success).toBe(false);
    for (const id of ["wk_mill_bakery", "slot:bakery:stone_oven", "a".repeat(64), "dyn-1"]) {
      expect(SafeIdSchema.safeParse(id).success).toBe(true);
    }
  });

  it("ClientCommandSchema rejects non-finite / out-of-range numbers and hostile ids", () => {
    for (const n of hostileNumbers) {
      expect(ClientCommandSchema.safeParse({ type: "setPrice", workshopId: "wk_mill_bakery", priceGold: n }).success).toBe(false);
      expect(ClientCommandSchema.safeParse({ type: "moveHero", target: { x: n, y: 100 } }).success).toBe(n === 0 || n === 1.5);
    }
    expect(ClientCommandSchema.safeParse({ type: "moveHero", target: { x: 99999, y: 10 } }).success).toBe(false);
    expect(ClientCommandSchema.safeParse({ type: "moveHero", target: { x: 10, y: 1601 } }).success).toBe(false);
    for (const id of hostileIds) {
      expect(ClientCommandSchema.safeParse({ type: "setPrice", workshopId: id, priceGold: 5 }).success).toBe(false);
    }
    const extra = JSON.parse('{"type":"cancelHeroTask","__proto__":{"polluted":1}}');
    expect(ClientCommandSchema.safeParse(extra).success).toBe(false);
    expect(HostCommandSchema.safeParse({ type: "setPace", pace: 3 }).success).toBe(false);
    expect(WireClientEnvelopeSchema.safeParse({ v: 1, seq: 1, command: { type: "setPace", pace: 2 } }).success).toBe(false);
    expect(parseWireClientMessage("x".repeat(17 * 1024))).toEqual({ ok: false, reason: "too_large" });
    expect(parseWireClientMessage("{nope")).toEqual({ ok: false, reason: "bad_json" });
    expect(parseWireClientMessage('{"v":1,"seq":0,"command":{"type":"cancelHeroTask"}}').ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("applyPlayerCommand enforces host gating and re-validates raw commands", () => {
    const w = world0();
    expect(applyPlayerCommand(w, PLAYER_DYNASTY_ID, { type: "setPace", pace: 4 }, false)).toBe(w);
    expect(applyPlayerCommand(w, PLAYER_DYNASTY_ID, { type: "setPace", pace: 4 }, true).pace).toBe(4);
    expect(applyPlayerCommand(w, PLAYER_DYNASTY_ID, { type: "setPrice", workshopId: "wk_mill_bakery", priceGold: NaN })).toBe(w);
    expect(applyPlayerCommand(w, PLAYER_DYNASTY_ID, { type: "setPrice", workshopId: "wk_mill_bakery", priceGold: -3 })).toBe(w);
    // Cannot touch a rival's workshop.
    expect(applyPlayerCommand(w, PLAYER_DYNASTY_ID, { type: "setPrice", workshopId: "wk_mill_smithy", priceGold: 1 })).toBe(w);
    expect(applyPlayerCommand(w, "__proto__", { type: "cancelHeroTask" })).toBe(w);
  });

  it("applyDelta round-trips a stepped world and rejects pollution at any depth", () => {
    const a = world0();
    const b = stepWorld(a, 180);
    const d = computeDelta(a, b);
    expect(d.ops.length).toBeGreaterThan(0);
    const rebuilt = applyDelta(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(d)));
    expect(JSON.stringify(rebuilt)).toBe(JSON.stringify(b));

    const base = { workshops: [{ id: "w", priceGold: 3 }] };
    const hostile: string[] = [];
    for (const key of ["__proto__", "constructor", "prototype", "toString", "valueOf"]) {
      hostile.push(`{"v":1,"ops":[{"op":"set","path":["${key}","polluted"],"value":1}]}`);
      hostile.push(`{"v":1,"ops":[{"op":"set","path":["workshops",0],"value":{"nested":{"${key}":{"polluted":1}}}}]}`);
      hostile.push(`{"v":1,"ops":[{"op":"del","path":["workshops","${key}"]}]}`);
      hostile.push(`{"v":1,"${key}":{"polluted":1},"ops":[]}`);
    }
    for (const raw of hostile) expect(() => applyDelta(base, JSON.parse(raw))).toThrow();
    for (const n of [NaN, Infinity, -Infinity]) {
      expect(() => applyDelta(base, { v: 1, ops: [{ op: "set", path: ["workshops", 0, "priceGold"], value: n }] })).toThrow();
    }
    expect(() => applyDelta(base, { v: 1, ops: [{ op: "set", path: ["workshops", 1e300], value: 1 }] })).toThrow();
    expect(() => applyDelta(base, { v: 2, ops: [] })).toThrow();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(base.workshops[0].priceGold).toBe(3);
  });
});

describe("viewFor secrecy", () => {
  it("never leaks world.secret, rival secret bags, or the unrevealed disaster", () => {
    const w0 = world0();
    const w: WorldState = {
      ...w0,
      dynasties: w0.dynasties.map((d) =>
        d.id === PLAYER_DYNASTY_ID
          ? d
          : { ...d, secretBag: { smuggledGoods: 987654, secretPlotTargetId: "plot_sentinel_zq", nightStamina: 777333 } }
      ),
      unrevealedDisaster: { ...w0.unrevealedDisaster, id: "disaster_sentinel_qx", strikeMinute: 913579, revealed: false },
    };
    const view = viewFor(w, PLAYER_DYNASTY_ID);
    const json = JSON.stringify(view);
    for (const needle of [String(SECRET), "987654", "plot_sentinel_zq", "777333", "disaster_sentinel_qx", "913579", '"secret"', '"secretBag"', "unrevealedDisaster"]) {
      expect(json.includes(needle)).toBe(false);
    }
    expect(view.revealedDisaster).toBeNull();
    for (const d of view.dynasties) {
      if (d.id === PLAYER_DYNASTY_ID) expect(d.ownSecretBag).not.toBeNull();
      else expect(d.ownSecretBag).toBeNull();
    }
    expect(JSON.stringify(viewFor(w, null)).includes("nightStamina")).toBe(false);

    const struck = viewFor({ ...w, unrevealedDisaster: { ...w.unrevealedDisaster, revealed: true } }, PLAYER_DYNASTY_ID);
    expect(struck.revealedDisaster?.id).toBe("disaster_sentinel_qx");
  });

  it("scoreShop returns -Infinity for empty or over-budget shops", () => {
    const w = world0();
    const shop = w.workshops[0];
    const owner = w.dynasties.find((d) => d.id === shop.ownerDynastyId)!;
    expect(scoreShop({ ...shop, finishedStock: 0 }, owner, "folk", 10)).toBe(-Infinity);
    expect(scoreShop({ ...shop, priceGold: 500 }, owner, "patricians", 10)).toBe(-Infinity);
    expect(Number.isFinite(scoreShop(shop, owner, "burghers", 100))).toBe(true);
  });
});
