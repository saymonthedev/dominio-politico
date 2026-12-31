import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  boostLocal,
  bumpLocalDebt,
  cityEconomies,
  cityIndicators,
  Ctx,
  econMood,
  gdpIndex,
  improveIndicator,
  localDrivers,
  localEconomy,
  localHistory,
  monthlyEconomy,
  noteShock,
  pruneLocal,
  stateEconomies,
  UFS,
  wealthFactor,
  type EconomyRow,
  type LocalEconomyFile,
  type WorldState,
} from "../src";
import { cities, freshWorld } from "./helpers";

const file = JSON.parse(readFileSync(resolve(__dirname, "../../../data/economia.json"), "utf8")) as LocalEconomyFile;
const SP = "3550308";
const JP = "2507507";
const BACABAL = "2101202";

const worlds = new Map<string, ReturnType<typeof freshWorld>>();
function fresh(year = 2026, seed = "economia"): WorldState {
  const key = `${year}:${seed}`;
  if (!worlds.has(key)) worlds.set(key, freshWorld(seed, year));
  const state = structuredClone(worlds.get(key)!.state);
  state.cities = new Map(cities(year).map((c) => [c.id, c]));
  state.local = file;
  return state;
}
/** Coloca o mundo num mês (o dia 1), com a economia do país daquele mês. */
const at = (state: WorldState, date: string, phase = date) => {
  state.world.game_date = date;
  state.economy = { ...state.economy, month: date.slice(0, 7) } as EconomyRow;
  return new Ctx(state, phase);
};

describe("ponto de partida real", () => {
  it("cobre os 27 estados e as 5.570 cidades nos sete mundos", () => {
    expect(Object.keys(file.ufs)).toHaveLength(27);
    expect(Object.keys(file.cities).length).toBe(5570);
    for (const y of [2002, 2006, 2010, 2014, 2018, 2022, 2026]) {
      expect(file.years).toContain(y);
      for (const u of UFS) expect(file.ufs[u.code].y[y][0], `${u.code} ${y}`).toBeGreaterThan(1000);
    }
  });

  it("começa com as diferenças que o Brasil tem: renda, desemprego, setores e escola", () => {
    const s = fresh();
    const br = localEconomy(s, "BR");
    const df = localEconomy(s, "DF");
    const ma = localEconomy(s, "MA");
    const sc = localEconomy(s, "SC");
    const ba = localEconomy(s, "BA");
    const mt = localEconomy(s, "MT");
    expect(br.gdp_pc).toBeGreaterThan(40_000);
    expect(df.gdp_pc).toBeGreaterThan(ma.gdp_pc * 3);
    expect(ba.unemployment).toBeGreaterThan(sc.unemployment + 2);
    expect(mt.agro).toBeGreaterThan(30);
    expect(sc.literacy).toBeGreaterThan(ma.literacy + 8);
    // a soma dos estados bate com o país (a população do IBGE é a mesma)
    const pop = stateEconomies(s).reduce((a, x) => a + x.population, 0);
    expect(Math.abs(pop / br.population - 1)).toBeLessThan(0.01);
    expect(localEconomy(s, SP)).toMatchObject({ kind: "CITY", uf: "SP", known: true });
    expect(cityEconomies(s, "SP", 3)[0].name).toBe("São Paulo");
  });

  it("os números cabem na realidade em todos os lugares", () => {
    const s = fresh();
    for (const c of s.cities!.values()) {
      const e = localEconomy(s, c.id);
      expect(e.unemployment).toBeGreaterThanOrEqual(1);
      expect(e.unemployment).toBeLessThanOrEqual(40);
      expect(Math.abs(e.growth)).toBeLessThan(16);
      expect(e.agro + e.industry + e.services + e.public).toBeCloseTo(100, 0);
      expect(e.literacy).toBeGreaterThan(40);
      expect(e.sewage).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("cada lugar no seu caminho", () => {
  it("é conta, não sorteio: a mesma semente dá sempre os mesmos números, e outra semente dá outros", () => {
    const a = at(fresh(), "2028-05-01");
    const b = at(fresh(), "2028-05-01");
    expect(localEconomy(a.s, JP)).toEqual(localEconomy(b.s, JP));
    const c = at(fresh(2026, "outra"), "2028-05-01");
    expect(stateEconomies(a.s).map((x) => x.growth)).not.toEqual(stateEconomies(c.s).map((x) => x.growth));
  });

  it("o histórico termina no número de hoje e não dá saltos", () => {
    const s = fresh();
    const rows: EconomyRow[] = [];
    for (let i = 0; i < 24; i++) {
      const m = 9 + i;
      rows.push({ ...s.economy, month: `${2026 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}` } as EconomyRow);
    }
    const ctx = at(s, `${rows[23].month}-01`);
    const h = localHistory(ctx.s, "MT", rows);
    expect(h).toHaveLength(24);
    expect(h[23].growth).toBe(localEconomy(ctx.s, "MT").growth);
    for (let i = 1; i < h.length; i++) expect(Math.abs(h[i].growth - h[i - 1].growth)).toBeLessThan(3);
  });

  it("a seca pesa no Nordeste e passa; a safra recorde ajuda quem planta", () => {
    const s = fresh();
    const base = at(structuredClone(s), "2028-04-01");
    const dry = at(structuredClone(s), "2028-02-01", "seca");
    noteShock(dry, "seca");
    const now = at(dry.s, "2028-04-01");
    const ce = localEconomy(now.s, "CE").growth - localEconomy(base.s, "CE").growth;
    const rj = localEconomy(now.s, "RJ").growth - localEconomy(base.s, "RJ").growth;
    expect(ce).toBeLessThan(-0.9);
    expect(rj).toBeGreaterThan(-0.3);
    expect(localDrivers(now.s, "CE").some((d) => d.label === "Estiagem" && d.pts < 0)).toBe(true);
    const later = at(dry.s, "2029-06-01");
    expect(localDrivers(later.s, "CE").some((d) => d.label === "Estiagem")).toBe(false);
    const crop = at(structuredClone(s), "2028-02-01", "safra");
    noteShock(crop, "safra_recorde");
    const c = at(crop.s, "2028-04-01");
    expect(localEconomy(c.s, "MT").growth - localEconomy(base.s, "MT").growth).toBeGreaterThan(localEconomy(c.s, "SP").growth - localEconomy(base.s, "SP").growth);
  });
});

describe("o que o governo faz", () => {
  it("obra e investimento fazem o lugar crescer mais, e o efeito passa aos poucos", () => {
    const s = fresh();
    const none = at(structuredClone(s), "2028-03-01");
    const ctx = at(s, "2028-03-01", "obra");
    boostLocal(ctx, JP, 0.8);
    const gain = (month: string) => localEconomy(at(s, month).s, JP).growth - localEconomy(at(none.s, month).s, JP).growth;
    expect(gain("2028-03-01")).toBeCloseTo(0.8, 0);
    expect(gain("2029-03-01")).toBeLessThan(0.4);
    expect(localEconomy(at(s, "2028-03-01").s, SP).growth).toBe(localEconomy(at(none.s, "2028-03-01").s, SP).growth);
    // várias entregas no mesmo mês somam cada vez menos
    for (let i = 0; i < 40; i++) boostLocal(at(s, "2028-03-01", `x${i}`), JP, 0.8);
    expect(gain("2028-03-01")).toBeLessThanOrEqual(3.1);
  });

  it("indicadores e dívida respondem ao que foi feito, com limite", () => {
    const s = fresh();
    const ctx = at(s, "2028-03-01");
    const before = cityIndicators(s, JP);
    improveIndicator(ctx, JP, "saude", 6);
    improveIndicator(ctx, JP, "infra", 6);
    const after = cityIndicators(s, JP);
    // o esgoto novo também ajuda um pouco a saúde
    expect(after.saude).toBeGreaterThanOrEqual(before.saude + 6);
    expect(after.saude).toBeLessThanOrEqual(before.saude + 8);
    expect(after.infra).toBeGreaterThan(before.infra);
    expect(after.educacao).toBe(before.educacao);
    for (let i = 0; i < 200; i++) improveIndicator(ctx, JP, "saude", 6);
    expect(cityIndicators(s, JP).saude).toBeLessThanOrEqual(99);
    const debt = localEconomy(s, JP).debt!;
    bumpLocalDebt(ctx, JP, 12);
    expect(localEconomy(s, JP).debt).toBe(debt + 12);
    // cidade pequena sem dado de dívida segue sem dívida na tela
    expect(localEconomy(s, BACABAL).debt).toBeNull();
  });

  it("lugar rico arrecada mais, e o humor do eleitor compara o lugar com o normal dele", () => {
    const s = fresh();
    expect(wealthFactor(s, "DF")).toBeGreaterThan(wealthFactor(s, "MA") * 1.5);
    expect(wealthFactor(s, "BR")).toBe(1);
    // a Bahia tem mais desemprego que Santa Catarina, mas o ponto de partida não pune ninguém
    const mood = UFS.map((u) => econMood(s, u.code));
    expect(Math.max(...mood) - Math.min(...mood)).toBeLessThan(9);
    const ctx = at(s, "2028-03-01");
    const before = econMood(s, JP);
    boostLocal(ctx, JP, 2);
    expect(econMood(s, JP)).toBeGreaterThan(before + 1.5);
  });

  it("o que tem mais de seis anos sai da memória, e o ganho fica na base do lugar", () => {
    const s = fresh();
    boostLocal(at(s, "2027-03-01"), JP, 1);
    noteShock(at(s, "2027-03-01"), "seca");
    improveIndicator(at(s, "2027-03-01"), JP, "saude", 5);
    const ctx = at(s, "2033-06-01", "poda");
    pruneLocal(ctx);
    const keys = Object.keys(s.world.stats!);
    expect(keys.some((k) => k.startsWith("cho:") || k.startsWith("loc:"))).toBe(false);
    expect(s.world.stats![`locb:${JP}`]).toBeGreaterThan(0);
    expect(s.world.stats![`ind:${JP}:saude`]).toBeGreaterThan(0);
  });
});

describe("PIB parado dos mundos antigos", () => {
  it("o mundo de 2002 volta a crescer de onde deveria estar", () => {
    const s = fresh(2002);
    const ctx = at(s, "2010-05-01", "maio");
    s.economy = { ...s.economy, gdp_level: 0.38, month: "2010-04" } as EconomyRow;
    s.world.stats = { ...s.world.stats, price_level: 1.55 * (s.world.stats?.price_level ?? 1) };
    expect(gdpIndex(s.world, s.economy)).toBeGreaterThan(1.5);
    monthlyEconomy(ctx);
    expect(s.economy.gdp_level).toBeGreaterThan(0.6);
    const first = s.economy.gdp_level;
    s.world.game_date = "2010-06-01";
    s.world.tick += 1;
    monthlyEconomy(new Ctx(s, "junho"));
    expect(s.economy.gdp_level).not.toBe(first);
  });

  it("sem os dados reais (mundos antigos em memória), nada quebra", () => {
    const s = fresh();
    s.local = undefined;
    expect(localEconomy(s, JP)).toMatchObject({ known: false, kind: "CITY" });
    expect(wealthFactor(s, JP)).toBe(1);
    expect(cityIndicators(s, JP).saude).toBeGreaterThan(0);
  });
});
