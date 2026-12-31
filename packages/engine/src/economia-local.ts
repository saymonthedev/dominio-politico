import { monthKey, type ISODate } from "./calendar";
import { gdpIndex } from "./economy";
import { canonicalGeo, isMunicipality, ufOfMunicipality, UFS, UF_BY_CODE, type CityBase } from "./geo";
import { Rng } from "./rng";
import type { Ctx, WorldState } from "./state";
import type { EconomyRow } from "./types";

/**
 * Economia dos estados e das cidades (sugestão do jogador Pietro Brasil, 27/12). O ponto de partida é real:
 * PIB, setores, desemprego, renda, escolaridade, saneamento e dívida de cada estado e de cada um dos
 * 5.570 municípios (IBGE e Tesouro Nacional, em data/economia.json). Daí em diante cada lugar acompanha
 * o país do seu jeito: a safra pesa em quem vive do campo, a crise na indústria pesa em quem tem fábrica,
 * a enchente atinge o Sul e o Sudeste, e o que o prefeito e o governador entregam mexe na conta.
 *
 * Nada disso é gravado por cidade: é conta a partir da semente do mundo e do mês, igual em qualquer tela.
 * Só o que os jogadores fazem (obras, investimentos, dívida) e os choques do mês ficam em `world.stats`.
 */

/** data/economia.json, gerado por scripts/build-economia.mjs */
export interface LocalEconomyFile {
  years: number[];
  /** ano → [PIB por habitante, população, agropecuária %, indústria %, setor público %, índice do PIB nominal] */
  br: Record<string, number[]>;
  /** y: ano → [PIB por habitante, população, agropecuária %, indústria %, setor público %, desemprego do estado / do país × 100]; r renda, a alfabetização, e esgoto (2022); d dívida em % da receita em cada ano de `years` */
  ufs: Record<string, { y: Record<string, number[]>; r: number; a: number; e: number; d: number[] | null }>;
  caps: Record<string, number[] | null>;
  /** [desemprego da cidade / do estado × 100, renda, alfabetização %, esgoto %, depois por ano: PIB por habitante, população, agropecuária %, indústria %, setor público %] */
  cities: Record<string, number[]>;
}

type LocalState = Pick<WorldState, "world" | "economy"> & { local?: LocalEconomyFile; cities?: Map<string, CityBase> };

export type PlaceKind = "BR" | "UF" | "CITY";
export type IndicatorArea = "infra" | "saude" | "educacao";
export const INDICATOR_AREAS: Record<IndicatorArea, string> = { infra: "Infraestrutura e saneamento", saude: "Saúde", educacao: "Educação" };

export interface LocalEconomy {
  geo: string;
  kind: PlaceKind;
  uf: string | null;
  /** há dado real de partida (IBGE) */
  known: boolean;
  /** crescimento do PIB em 12 meses (%) */
  growth: number;
  unemployment: number;
  /** renda média mensal de quem trabalha (R$ do mês) */
  income: number;
  /** PIB por habitante no ano (R$ do mês) */
  gdp_pc: number;
  /** PIB total (R$ do mês) */
  gdp: number;
  population: number;
  /** peso dos setores (%) */
  agro: number;
  industry: number;
  services: number;
  public: number;
  /** alfabetização de quem tem 15 anos ou mais (%) */
  literacy: number;
  /** domicílios com esgoto por rede ou fossa séptica ligada (%) */
  sewage: number;
  /** dívida consolidada líquida em % da receita (estados e capitais) */
  debt: number | null;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;
/** mês corrido, para as contas (2026-10 → 24321) */
export const monthIndex = (key: string): number => Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7)) - 1;

/* ------------------------------------------------------------------ ponto de partida */

interface Place {
  geo: string;
  kind: PlaceKind;
  uf: string | null;
  known: boolean;
  pc: number;
  pop: number;
  agro: number;
  ind: number;
  pub: number;
  /** desemprego em relação ao do país */
  un: number;
  income: number;
  literacy22: number;
  sewage22: number;
  debt: number | null;
}

const NAT_FALLBACK = [45_000, 210_000_000, 7, 25, 16, 1];
/** renda média mensal do trabalho em relação ao PIB por habitante (Censo 2022: R$ 2.851 para R$ 49,6 mil) */
const INCOME_SHARE = 0.0574;
const startYear = (s: LocalState): string => {
  const y = Number(s.world.start_game_date.slice(0, 4));
  const list = s.local?.years ?? [];
  return String(list.includes(y) ? y : ([...list].reverse().find((v) => v <= y) ?? list[0] ?? y));
};

/** O lugar no ponto de partida do mundo. Sem os dados (testes, mundos antigos), um lugar médio. */
function placeOf(s: LocalState, rawGeo: string): Place {
  const geo = canonicalGeo(rawGeo);
  const y = startYear(s);
  const nat = s.local?.br[y] ?? NAT_FALLBACK;
  if (geo === "BR") return { geo, kind: "BR", uf: null, known: !!s.local, pc: nat[0], pop: nat[1], agro: nat[2], ind: nat[3], pub: nat[4], un: 1, income: nat[0] * INCOME_SHARE, literacy22: 93, sewage22: 76, debt: null };
  const city = isMunicipality(geo);
  const uf = city ? ufOfMunicipality(geo) : geo;
  const u = s.local?.ufs[uf];
  const uy = u?.y[y];
  const i = Math.max(0, s.local?.years.indexOf(Number(y)) ?? 0);
  // a renda é a do Censo 2022; nos outros anos, acompanha o PIB por habitante do estado
  const income = u && uy ? u.r * (uy[0] / (u.y["2022"]?.[0] ?? uy[0])) : nat[0] * INCOME_SHARE;
  const state: Place = {
    geo: uf,
    kind: "UF",
    uf,
    known: !!uy,
    pc: uy?.[0] ?? nat[0],
    pop: uy?.[1] ?? Math.round((UF_BY_CODE[uf]?.electorate ?? 3_000_000) * 1.35),
    agro: uy?.[2] ?? nat[2],
    ind: uy?.[3] ?? nat[3],
    pub: uy?.[4] ?? nat[4],
    un: (uy?.[5] ?? 100) / 100,
    income,
    literacy22: u?.a ?? 93,
    sewage22: u?.e ?? 76,
    debt: u?.d?.[i] ?? null,
  };
  if (!city) return state;
  const c = s.local?.cities[geo];
  const at = 4 + i * 5;
  if (!c || c[at] == null) return { ...state, geo, kind: "CITY", known: false, pop: Math.round((s.cities?.get(geo)?.electorate ?? 20_000) * 1.35), debt: null };
  return {
    geo,
    kind: "CITY",
    uf,
    known: true,
    pc: c[at],
    pop: c[at + 1] || Math.round((s.cities?.get(geo)?.electorate ?? 5_000) * 1.35),
    agro: c[at + 2],
    ind: c[at + 3],
    pub: c[at + 4],
    un: clamp((state.un * c[0]) / 100, 0.25, 2.8),
    income: c[1] * (u && uy ? uy[0] / (u.y["2022"]?.[0] ?? uy[0]) : 1),
    literacy22: c[2],
    sewage22: c[3],
    debt: s.local?.caps[geo]?.[i] ?? null,
  };
}

/* ------------------------------------------------------------------ o caminho de cada lugar */

/** Ruído suave e determinístico: um sorteio a cada `step` meses, com passagem gradual entre eles. */
function noise(seed: string, step: number, sd: number): (m: number) => number {
  const nodes = new Map<number, number>();
  const node = (k: number) => {
    let v = nodes.get(k);
    if (v === undefined) nodes.set(k, (v = new Rng(`${seed}|${k}`).normal(0, sd)));
    return v;
  };
  return (m) => {
    const q = Math.floor(m / step);
    const f = (m - q * step) / step;
    const e = f * f * (3 - 2 * f);
    return node(q) * (1 - e) + node(q + 1) * e;
  };
}

/** Ciclos dos setores no mundo inteiro: a safra balança muito, a indústria um pouco, os serviços quase nada. */
function sectorCycles(seed: string) {
  const wave = (sector: string, a: number, pa: number, b: number, pb: number) => {
    const rng = new Rng(`${seed}|setor|${sector}`);
    const fa = rng.float() * Math.PI * 2;
    const fb = rng.float() * Math.PI * 2;
    return (m: number) => a * Math.sin((2 * Math.PI * m) / pa + fa) + b * Math.sin((2 * Math.PI * m) / pb + fb);
  };
  return { agro: wave("agro", 6, 31, 3, 13), ind: wave("ind", 2.6, 44, 1.2, 19), serv: wave("serv", 0.9, 52, 0.4, 23) };
}

/** Força do choque num lugar (pontos de crescimento em 12 meses), no mês em que acontece. */
const SHOCK_LOCAL: Record<string, (p: Place, region: string) => number> = {
  seca: (p, r) => (r === "NE" || r === "CO" ? -1 - p.agro * 0.1 : -p.agro * 0.02),
  commodities_alta: (p) => p.agro * 0.05 + (p.ind >= 32 ? 0.9 : 0),
  crise_global: (p) => -Math.max(0, p.ind - 18) * 0.06,
  safra_recorde: (p, r) => p.agro * (r === "CO" || r === "S" ? 0.12 : 0.05),
  greve_caminhoneiros: (p) => -p.ind * 0.015 - p.agro * 0.02,
  inovacao: (p) => (p.ind + (100 - p.agro - p.ind - p.pub)) * 0.008 - 0.4,
  enchentes: (_, r) => (r === "S" || r === "SE" ? -1.6 : 0),
};
const SHOCK_MONTHS = 12;
const GOV_DECAY = 9;
/** O choque ganha força em três meses e passa em um ano. */
const shockWeight = (k: number) => (k < 0 || k >= SHOCK_MONTHS ? 0 : k < 3 ? (k + 1) / 3 : 1 - (k - 2) / (SHOCK_MONTHS - 2));

interface Impulse {
  m: number;
  pts: number;
}

/** Lê uma série de `world.stats` ("loc:SP:2027-03" → impulso daquele mês). */
function impulses(stats: Record<string, number> | undefined, prefix: string): Impulse[] {
  const out: Impulse[] = [];
  if (!stats) return out;
  for (const k in stats) if (k.startsWith(prefix)) out.push({ m: monthIndex(k.slice(prefix.length)), pts: stats[k] });
  return out;
}

const govEffect = (list: Impulse[], m: number) => list.reduce((s, x) => (m < x.m ? s : s + x.pts * Math.exp(-(m - x.m) / GOV_DECAY)), 0);

/** As parcelas do que o lugar cresce acima (ou abaixo) do país em cada mês, em pontos de 12 meses. */
function partsOf(s: LocalState, p: Place) {
  const { seed, stats } = s.world;
  const nat = placeOf(s, "BR");
  const cyc = sectorCycles(seed);
  const region = UF_BY_CODE[p.uf ?? ""]?.region ?? "SE";
  const ufNoise = noise(`${seed}|eco|${p.uf}`, 9, 0.6);
  const ufTrend = new Rng(`${seed}|eco|${p.uf}|rumo`).normal(0, 0.15);
  const city = p.kind === "CITY";
  // cidade pequena balança mais: uma fábrica que abre ou fecha muda tudo
  const own = city ? noise(`${seed}|eco|${p.geo}`, 8, clamp(1.7 - Math.log10(Math.max(2_000, p.pop)) * 0.17, 0.55, 1.2)) : () => 0;
  const ownTrend = city ? new Rng(`${seed}|eco|${p.geo}|rumo`).normal(0, 0.2) : 0;
  const shocks: Array<Impulse & { key: string }> = [];
  for (const k in stats) {
    if (!k.startsWith("cho:")) continue;
    const [, key, month] = k.split(":");
    const f = SHOCK_LOCAL[key];
    if (f) shocks.push({ key, m: monthIndex(month), pts: f(p, region) });
  }
  const gUf = impulses(stats, `loc:${p.uf}:`);
  const gCity = city ? impulses(stats, `loc:${p.geo}:`) : [];
  const services = (x: Place) => 100 - x.agro - x.ind - x.pub;
  return {
    agro: (m: number) => ((p.agro - nat.agro) * cyc.agro(m)) / 100,
    industry: (m: number) => ((p.ind - nat.ind) * cyc.ind(m)) / 100,
    services: (m: number) => ((services(p) - services(nat)) * cyc.serv(m)) / 100,
    rhythm: (m: number) => ufNoise(m) + ufTrend + own(m) + ownTrend,
    shocks,
    state: (m: number) => govEffect(gUf, m) * (city ? 0.5 : 1),
    city: (m: number) => govEffect(gCity, m),
  };
}

/** Quanto o lugar cresce acima (ou abaixo) do país em cada mês, em pontos de 12 meses. */
function deviationOf(s: LocalState, p: Place): (m: number) => number {
  if (p.kind === "BR") return () => 0;
  const x = partsOf(s, p);
  return (m) => clamp(x.agro(m) + x.industry(m) + x.services(m) + x.rhythm(m) + x.shocks.reduce((sum, k) => sum + k.pts * shockWeight(m - k.m), 0) + x.state(m) + x.city(m), -9, 9);
}

const SHOCK_LABEL: Record<string, string> = {
  seca: "Estiagem",
  commodities_alta: "Alta das commodities",
  crise_global: "Crise financeira global",
  safra_recorde: "Safra recorde",
  greve_caminhoneiros: "Paralisação de caminhoneiros",
  inovacao: "Investimentos em tecnologia e energia",
  enchentes: "Enchentes",
};

/** Por que o lugar cresce mais (ou menos) que o país agora: as parcelas, da que mais pesa à que menos pesa. */
export function localDrivers(s: LocalState, geo: string): Array<{ label: string; pts: number }> {
  const p = placeOf(s, geo);
  if (p.kind === "BR") return [];
  const x = partsOf(s, p);
  const m = nowIndex(s);
  const city = p.kind === "CITY";
  const byShock = new Map<string, number>();
  for (const k of x.shocks) byShock.set(k.key, (byShock.get(k.key) ?? 0) + k.pts * shockWeight(m - k.m));
  return [
    { label: "Campo e agropecuária", pts: x.agro(m) },
    { label: "Indústria", pts: x.industry(m) },
    { label: "Comércio e serviços", pts: x.services(m) },
    { label: city ? "Ritmo da cidade" : "Ritmo do estado", pts: x.rhythm(m) },
    ...[...byShock].map(([k, pts]) => ({ label: SHOCK_LABEL[k] ?? k, pts })),
    { label: city ? "Obras e investimentos do estado" : "Obras e investimentos do governo", pts: x.state(m) },
    ...(city ? [{ label: "Obras e investimentos da prefeitura", pts: x.city(m) }] : []),
  ]
    .map((d) => ({ ...d, pts: r1(d.pts) }))
    .filter((d) => d.pts !== 0)
    .sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts));
}

/** Quem cresce mais que o país por meses emprega mais gente (e o contrário). */
const unemploymentAt = (p: Place, dev: (m: number) => number, m: number, national: number) => clamp(national * p.un * Math.exp((-0.045 * (dev(m) + dev(m - 3) + dev(m - 6))) / 3), 1.2, 40);

/** Quanto o PIB do lugar já se afastou do do país desde o ponto de partida (1 = igual). */
function drift(s: LocalState, p: Place, dev: (m: number) => number, until: number): number {
  let v = 1 + (s.world.stats?.[`locb:${p.geo}`] ?? 0);
  for (let m = monthIndex(s.world.start_game_date) + 1; m <= until; m++) v *= 1 + dev(m) / 1200;
  return v;
}

/** População do país por ano (IBGE, revisão de 2024; depois de 2070, a tendência): o lugar cresce no mesmo ritmo. */
const POPULATION: Array<[number, number]> = [[2002, 176], [2006, 186], [2010, 195], [2014, 202], [2018, 207], [2022, 211], [2026, 213.8], [2030, 216], [2041, 220.4], [2050, 217], [2060, 209], [2070, 199.2], [2100, 163]];
/** Quem não sabe ler e quem não tem esgoto, em relação a 2022 (Censos e PNAD): o atraso diminui com os anos. */
const LAG_LITERACY: Array<[number, number]> = [[2002, 1.65], [2006, 1.5], [2010, 1.37], [2014, 1.2], [2018, 1.06], [2022, 1], [2026, 0.93], [2050, 0.55], [2100, 0.3]];
const LAG_SEWAGE: Array<[number, number]> = [[2002, 1.5], [2006, 1.42], [2010, 1.34], [2014, 1.22], [2018, 1.1], [2022, 1], [2026, 0.92], [2050, 0.5], [2100, 0.2]];

function interpolate(points: Array<[number, number]>, year: number): number {
  if (year <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [y0, v0] = points[i - 1];
    const [y1, v1] = points[i];
    if (year <= y1) return v0 + ((v1 - v0) * (year - y0)) / (y1 - y0);
  }
  return points[points.length - 1][1];
}

const improved = (s: LocalState, geo: string, area: IndicatorArea) => s.world.stats?.[`ind:${geo}:${area}`] ?? 0;

function finish(s: LocalState, p: Place, m: number, e: { growth: number; unemployment: number; index: number }, dev: (m: number) => number, cum: number): LocalEconomy {
  const yearNow = m / 12;
  const y0 = monthIndex(s.world.start_game_date) / 12;
  const people = interpolate(POPULATION, yearNow) / interpolate(POPULATION, y0);
  const population = Math.round(p.pop * people);
  const gdp_pc = (p.pc * e.index * cum) / people;
  const debtNoise = noise(`${s.world.seed}|divida|${p.geo}`, 14, 6);
  const debt = p.debt == null ? null : Math.round(clamp(p.debt + debtNoise(m) - debtNoise(monthIndex(s.world.start_game_date)) - (cum - 1) * 60 + (s.world.stats?.[`div:${p.geo}`] ?? 0), -90, 380));
  return {
    geo: p.geo,
    kind: p.kind,
    uf: p.uf,
    known: p.known,
    growth: r1(clamp(e.growth + dev(m), -15, 18)),
    unemployment: r1(p.kind === "BR" ? e.unemployment : unemploymentAt(p, dev, m, e.unemployment)),
    // a renda acompanha o PIB, com metade do que o lugar se afastou do país
    income: Math.round((p.income * e.index * (1 + (cum - 1) * 0.5)) / people),
    gdp_pc: Math.round(gdp_pc),
    gdp: Math.round(gdp_pc * population),
    population,
    agro: p.agro,
    industry: p.ind,
    services: r1(100 - p.agro - p.ind - p.pub),
    public: p.pub,
    literacy: r1(100 - clamp((100 - p.literacy22) * interpolate(LAG_LITERACY, yearNow) * (1 - improved(s, p.geo, "educacao") / 120), 0.4, 70)),
    sewage: r1(clamp(100 - (100 - p.sewage22) * interpolate(LAG_SEWAGE, yearNow) * (1 - improved(s, p.geo, "infra") / 60), 0, 100)),
    debt,
  };
}

const nowIndex = (s: LocalState): number => monthIndex(s.economy?.month ?? monthKey(s.world.game_date));

/** A economia de um lugar hoje: "BR", a sigla do estado ou o código IBGE da cidade. */
export function localEconomy(s: LocalState, geo: string): LocalEconomy {
  const p = placeOf(s, geo);
  const dev = deviationOf(s, p);
  const m = nowIndex(s);
  return finish(s, p, m, { growth: s.economy.gdp_growth, unemployment: s.economy.unemployment, index: gdpIndex(s.world, s.economy) }, dev, p.kind === "BR" ? 1 : drift(s, p, dev, m));
}

/** Os últimos meses do lugar, a partir dos meses do país (do mais antigo ao mais novo). */
export function localHistory(s: LocalState, geo: string, rows: EconomyRow[]): Array<LocalEconomy & { month: string }> {
  if (!rows.length) return [];
  const p = placeOf(s, geo);
  const dev = deviationOf(s, p);
  // o PIB nominal de cada mês sai do de hoje, para trás
  const index: number[] = new Array(rows.length);
  index[rows.length - 1] = gdpIndex(s.world, rows[rows.length - 1]);
  for (let i = rows.length - 1; i > 0; i--) index[i - 1] = index[i] / (1 + (rows[i].gdp_growth + rows[i].inflation_12m) / 1200);
  let cum = p.kind === "BR" ? 1 : drift(s, p, dev, monthIndex(rows[0].month));
  return rows.map((r, i) => {
    const m = monthIndex(r.month);
    if (i > 0 && p.kind !== "BR") cum *= 1 + dev(m) / 1200;
    return { month: r.month, ...finish(s, p, m, { growth: r.gdp_growth, unemployment: r.unemployment, index: index[i] }, dev, cum) };
  });
}

/**
 * O bolso de quem governa, visto do lugar: inflação do país, crescimento do lugar e o desemprego comparado
 * ao que é normal ali (a Bahia não começa punida por ter mais desemprego que Santa Catarina).
 */
export function econMood(s: LocalState | { economy?: EconomyRow | null }, geo: string | null = "BR"): number {
  const e = s.economy;
  const inflation = e?.inflation_12m ?? 4.5;
  let growth = e?.gdp_growth ?? 2;
  let unemployment = e?.unemployment ?? 8;
  if (e && geo && geo !== "BR" && "world" in s) {
    const p = placeOf(s, geo);
    const dev = deviationOf(s, p);
    const m = nowIndex(s);
    growth += dev(m);
    unemployment = unemploymentAt(p, dev, m, e.unemployment) / p.un;
  }
  return growth * 1.5 - (inflation - 4) * 1.5 - (unemployment - 8) * 1.2;
}

/** Riqueza do lugar em relação ao país, para o orçamento (raiz: cidade 4 vezes mais rica arrecada o dobro por pessoa). */
export function wealthFactor(s: LocalState, geo: string): number {
  if (!s.local || geo === "BR") return 1;
  const p = placeOf(s, geo);
  const nat = placeOf(s, "BR");
  return r2(clamp(Math.sqrt((p.pc * drift(s, p, deviationOf(s, p), nowIndex(s))) / nat.pc), 0.65, 1.6));
}

/** Os 27 estados, do que mais cresce ao que menos cresce. */
export function stateEconomies(s: LocalState): LocalEconomy[] {
  return UFS.map((u) => localEconomy(s, u.code)).sort((a, b) => b.growth - a.growth || b.gdp - a.gdp);
}

/** As maiores economias entre as cidades do estado. */
export function cityEconomies(s: LocalState, uf: string, limit = 10): Array<LocalEconomy & { name: string }> {
  return [...(s.cities?.values() ?? [])]
    .filter((c) => c.uf === uf)
    .map((c) => ({ c, p: placeOf(s, c.id) }))
    .sort((a, b) => b.p.pc * b.p.pop - a.p.pc * a.p.pop)
    .slice(0, limit)
    .map(({ c }) => ({ ...localEconomy(s, c.id), name: c.name }));
}

/** O que move a economia do lugar, em uma palavra. */
export function mainSector(e: Pick<LocalEconomy, "agro" | "industry" | "public">): string {
  if (e.agro >= 22) return "agropecuária";
  if (e.industry >= 30) return "indústria";
  if (e.public >= 35) return "setor público";
  return "comércio e serviços";
}

/**
 * Como a cidade está em infraestrutura, saúde e educação (0 a 100). Infraestrutura vem do esgoto e educação
 * da alfabetização do Censo; a saúde é estimada pelo jogo. Obras e investimentos melhoram os números.
 */
export function cityIndicators(s: LocalState, geo: string): Record<IndicatorArea, number> {
  const e = localEconomy(s, geo);
  const nat = localEconomy(s, "BR");
  const rng = new Rng(`${s.world.seed}|saude|${e.geo}`);
  const own = (a: IndicatorArea) => improved(s, e.geo, a);
  const wealth = clamp(6 * Math.log(Math.max(0.1, e.gdp_pc / Math.max(1, nat.gdp_pc))), -9, 9);
  return {
    infra: Math.round(clamp(12 + e.sewage * 0.78 + wealth * 0.6 + own("infra") * 0.5, 3, 99)),
    saude: Math.round(clamp(34 + e.sewage * 0.18 + (e.literacy - 75) * 0.6 + wealth + rng.normal(0, 7) + own("saude"), 5, 99)),
    educacao: Math.round(clamp((e.literacy - 68) * 2.9 + 8 + wealth * 0.5 + own("educacao") * 0.5, 4, 99)),
  };
}

/* ------------------------------------------------------------------ o que mexe na conta */

const add = (ctx: Ctx, key: string, v: number, lo = -Infinity, hi = Infinity) => {
  ctx.world.stats = { ...ctx.world.stats, [key]: r2(clamp((ctx.world.stats?.[key] ?? 0) + v, lo, hi)) };
};

/** Um governo que entrega (ou erra) mexe no crescimento do lugar por alguns meses. */
export function boostLocal(ctx: Ctx, rawGeo: string, pts: number): void {
  const geo = canonicalGeo(rawGeo);
  if (geo === "BR" || !pts) return;
  // várias entregas no mesmo mês somam cada vez menos
  const key = `loc:${geo}:${monthKey(ctx.date)}`;
  const before = Math.abs(ctx.world.stats?.[key] ?? 0);
  add(ctx, key, pts / (1 + before), -3, 3);
  ctx.saveWorld();
}

/** Contas no vermelho viram dívida; ano fechado dentro do orçamento abate um pouco (pontos da receita). */
export function bumpLocalDebt(ctx: Ctx, rawGeo: string, pts: number): void {
  const geo = canonicalGeo(rawGeo);
  if (geo === "BR" || !pts) return;
  add(ctx, `div:${geo}`, pts, -60, 160);
  ctx.saveWorld();
}

/** Obra entregue ou investimento na área: o indicador da cidade (ou do estado) melhora. */
export function improveIndicator(ctx: Ctx, rawGeo: string, area: IndicatorArea, pts: number): void {
  const geo = canonicalGeo(rawGeo);
  if (geo === "BR" || !pts) return;
  const before = ctx.world.stats?.[`ind:${geo}:${area}`] ?? 0;
  add(ctx, `ind:${geo}:${area}`, pts * Math.max(0.1, 1 - before / 40), 0, 40);
  ctx.saveWorld();
}

/** Choque nacional do mês, guardado para os lugares que ele atinge mais. */
export function noteShock(ctx: Ctx, key: string): void {
  if (!SHOCK_LOCAL[key]) return;
  ctx.world.stats = { ...ctx.world.stats, [`cho:${key}:${monthKey(ctx.date)}`]: 1 };
}

const KEEP_MONTHS = 72;
/** Dia 1: esquece os choques e os impulsos de mais de seis anos (o ganho de PIB que ficou vira parte da base do lugar). */
export function pruneLocal(ctx: Ctx, date: ISODate = ctx.date): void {
  const stats = ctx.world.stats ?? {};
  const limit = monthIndex(monthKey(date)) - KEEP_MONTHS;
  const old = Object.keys(stats).filter((k) => (k.startsWith("cho:") || k.startsWith("loc:")) && monthIndex(k.slice(k.lastIndexOf(":") + 1)) < limit);
  if (!old.length) return;
  const next = { ...stats };
  for (const k of old) {
    if (k.startsWith("loc:")) {
      const geo = k.split(":")[1];
      next[`locb:${geo}`] = Math.round(((next[`locb:${geo}`] ?? 0) + (next[k] * GOV_DECAY) / 1200) * 10_000) / 10_000;
    }
    delete next[k];
  }
  ctx.world.stats = next;
}
