#!/usr/bin/env node
/**
 * Gera data/economia.json: a economia real de cada estado e de cada município no ponto de partida de
 * cada mundo, a partir do SIDRA (IBGE).
 *
 * Uso: node scripts/build-economia.mjs <pasta com as respostas do SIDRA>
 * Cada arquivo é a resposta de https://apisidra.ibge.gov.br/values/<caminho>?formato=json:
 *   pib-n6-<ano>.json        t/5938/n6/all/v/37,516,520,6574,528/p/<ano>/d/v37%200,v516%201,v520%201,v6574%201,v528%201
 *                            (2002, 2006, 2010, 2014, 2018, 2022 e 2023: PIB e peso da agropecuária, da indústria, dos serviços e do setor público)
 *   pib-n6-2021.json, pib-n3-2021.json  só os pesos (v/516,520,6574,528): o último ano em que o IBGE publicou o peso de cada setor
 *   pib-n3.json, pib-n1.json o mesmo, por estado e do país, com todos os anos
 *   pib-trim.json            t/1846/n1/all/v/585/p/all/c11255/90707 (PIB trimestral do país, para trazer 2023 a 2026)
 *   pop-n6-<ano>.json        t/6579/n6/all/v/9324/p/<ano> (2002, 2006, 2009, 2011, 2014, 2018, 2026)
 *   pop-n3.json              o mesmo, por estado, com todos os anos
 *   censo-pop-n6.json, -n3   t/4709/<nível>/all/v/93/p/2022 (população do Censo 2022)
 *   desocup-n3.json, -n1     t/4099/<nível>/all/v/4099/p/all (desocupação da PNAD Contínua, por trimestre)
 *   trab-n6.json, -n3        t/10299/<nível>/all/v/1641/p/2022/c2/6794/c629/32386,32446/c58/95253 (força de trabalho e desocupados, Censo 2022)
 *   renda-n6.json, -n3       t/10299/<nível>/all/v/13502/p/2022/c2/6794/c629/32387/c58/95253 (rendimento médio de quem trabalha, Censo 2022)
 *   alfa-n6.json, -n3        t/9543/<nível>/all/v/2513/p/2022/c2/6794/c86/95251/c287/100362 (alfabetização, Censo 2022)
 *   esgoto-n6.json, -n3      t/6805/<nível>/all/v/1000381/p/2022/c11558/46290,72112 (esgoto por rede ou fossa séptica, Censo 2022)
 *   divida.json              Tesouro Nacional (SICONFI), Relatório de Gestão Fiscal, Anexo 2: dívida consolidada líquida em % da
 *                            receita corrente líquida ajustada, { uf: { SP: { 2015, 2018, 2022, 2025, 2026 } }, cap: { <id>: ... } },
 *                            de https://apidatalake.tesouro.gov.br/ords/siconfi/tt/rgf (3º quadrimestre; em 2026, o 2º)
 *
 * Saída: { meta, years, br, ufs, caps, cities }
 *   br[ano]      = [PIB por habitante (R$ do ano), população, agropecuária %, indústria %, setor público %, índice do PIB nominal do jogo (snapshot)]
 *   ufs[UF]      = { y: { ano: [PIB por habitante, população, agropecuária %, indústria %, setor público %, desemprego do estado / do país × 100] }, r, a, e, d }
 *                  d = dívida em % da receita em cada ano de partida (antes de 2015 não há relatório no SICONFI: vale o de 2015)
 *   caps[id]     = a mesma lista d, para as capitais
 *   cities[id]   = [desemprego da cidade / do estado × 100, rendimento médio de quem trabalha, alfabetização %, esgoto %,
 *                   depois, para cada ano, PIB por habitante, população, agropecuária %, indústria %, setor público %]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = process.argv[2];
if (!dir) {
  console.error("Informe a pasta com as respostas do SIDRA.");
  process.exit(1);
}
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const YEARS = [2002, 2006, 2010, 2014, 2018, 2022, 2026];
/** ano do PIB usado em cada ponto de partida (o último PIB municipal publicado é o de 2023) */
const GDP_YEAR = { 2026: 2023 };
/** ano do peso de cada setor (de 2022 em diante o IBGE ainda não publicou) */
const SHARE_YEAR = { 2022: 2021, 2026: 2021 };

const read = (name) => JSON.parse(readFileSync(join(dir, name), "utf8")).slice(1);
const num = (v) => {
  const n = Number(v);
  return v !== "" && Number.isFinite(n) ? n : null;
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const r1 = (v) => Math.round(v * 10) / 10;
/** código do IBGE → valor; `sel` escolhe a linha (variável, categoria, período) */
const pick = (rows, sel) => new Map(rows.filter(sel).map((r) => [r.D1C, num(r.V)]));
const UF = { 11: "RO", 12: "AC", 13: "AM", 14: "RR", 15: "PA", 16: "AP", 17: "TO", 21: "MA", 22: "PI", 23: "CE", 24: "RN", 25: "PB", 26: "PE", 27: "AL", 28: "SE", 29: "BA", 31: "MG", 32: "ES", 33: "RJ", 35: "SP", 41: "PR", 42: "SC", 43: "RS", 50: "MS", 51: "MT", 52: "GO", 53: "DF" };

/* ------------------------------------------------ população */

const popN3 = read("pop-n3.json");
const censusCity = pick(read("censo-pop-n6.json"), () => true);
const censusUf = pick(read("censo-pop-n3.json"), () => true);
const popCity = {};
const popUf = {};
for (const y of [2002, 2006, 2009, 2011, 2014, 2018, 2026]) {
  popCity[y] = pick(read(`pop-n6-${y}.json`), () => true);
  popUf[y] = pick(popN3, (r) => r.D3C === String(y));
}
const mean = (a, b) => new Map([...b].map(([k, v]) => [k, a.get(k) != null && v != null ? (a.get(k) + v) / 2 : v]));
popCity[2010] = mean(popCity[2009], popCity[2011]);
popUf[2010] = mean(popUf[2009], popUf[2011]);
popCity[2022] = censusCity;
popUf[2022] = censusUf;

/* ------------------------------------------------ PIB */

const quarters = read("pib-trim.json").map((r) => ({ q: r.D3C, v: num(r.V) }));
const last4 = quarters.slice(-4).reduce((s, x) => s + x.v, 0);
const gdp2023 = quarters.filter((x) => x.q.startsWith("2023")).reduce((s, x) => s + x.v, 0);
/** quanto o PIB nominal do país cresceu do último dado municipal até o ponto de partida de 2026 */
const TO_2026 = last4 / gdp2023;

const pibN1 = read("pib-n1.json");
const pibN3 = read("pib-n3.json");
const V = { pib: "37", agro: "516", ind: "520", pub: "528" };

const out = { meta: { generated_at: new Date().toISOString(), source: "IBGE/SIDRA: PIB dos Municípios (5938), Contas Trimestrais (1846), estimativas de população (6579), Censo 2022 (4709, 10299, 9543, 6805), PNAD Contínua (4099); Tesouro Nacional/SICONFI: dívida consolidada líquida (RGF, Anexo 2)", gdp_2026: `PIB municipal de 2023 trazido a 2026 pelo PIB trimestral do país (× ${TO_2026.toFixed(3)})` }, years: YEARS, br: {}, ufs: {}, caps: {}, cities: {} };

const gdpBy = {};
for (const y of YEARS) {
  const g = GDP_YEAR[y] ?? y;
  const k = y === 2026 ? TO_2026 : 1;
  const sh = SHARE_YEAR[y] ?? g;
  const rows = read(`pib-n6-${g}.json`);
  const shares = sh === g ? rows : read(`pib-n6-${sh}.json`);
  const sharesUf = sh === g ? pibN3 : read(`pib-n3-${sh}.json`);
  gdpBy[y] = {
    k,
    city: Object.fromEntries(Object.entries(V).map(([n, v]) => [n, pick(n === "pib" ? rows : shares, (r) => r.D2C === v)])),
    uf: Object.fromEntries(Object.entries(V).map(([n, v]) => [n, pick(n === "pib" ? pibN3 : sharesUf, (r) => r.D2C === v && r.D3C === String(n === "pib" ? g : sh))])),
  };
  const popBr = [...popUf[y].values()].reduce((s, v) => s + v, 0);
  // o peso dos setores no país é a média dos estados (pelo tamanho do PIB)
  const total = [...gdpBy[y].uf.pib.values()].reduce((s, v) => s + v, 0);
  const share = (n) => r1([...gdpBy[y].uf.pib].reduce((s, [code, v]) => s + v * gdpBy[y].uf[n].get(code), 0) / total);
  const level = JSON.parse(readFileSync(join(root, `data/snapshot-${y}.json`), "utf8")).economy.gdp_level;
  out.br[y] = [Math.round(((pick(pibN1, (r) => r.D2C === V.pib && r.D3C === String(g)).get("1") * 1000) / popBr) * k), Math.round(popBr), share("agro"), share("ind"), share("pub"), level];
}

/* ------------------------------------------------ desemprego dos estados, em relação ao do país */

const unN3 = read("desocup-n3.json");
const unN1 = new Map(read("desocup-n1.json").map((r) => [r.D3C, num(r.V)]));
/** média de quatro trimestres até o ponto de partida; antes de 2012 não havia PNAD Contínua: vale o primeiro ano dela */
function unemploymentRatio(ufCode, year) {
  const all = unN3.filter((r) => r.D1C === ufCode && num(r.V) != null && unN1.get(r.D3C) != null);
  const until = year < 2012 ? "201204" : `${year}03`;
  const four = all.filter((r) => r.D3C <= until).slice(-4);
  return four.reduce((s, r) => s + num(r.V) / unN1.get(r.D3C), 0) / four.length;
}

/* ------------------------------------------------ Censo 2022 */

const census = (level) => {
  const work = read(`trab-${level}.json`);
  const force = pick(work, (r) => r.D5C === "32386");
  const out_ = pick(work, (r) => r.D5C === "32446");
  const sewer = read(`esgoto-${level}.json`);
  const net = pick(sewer, (r) => r.D4C === "46290");
  const septic = pick(sewer, (r) => r.D4C === "72112");
  return {
    unemployment: new Map([...force].map(([k, v]) => [k, v ? ((out_.get(k) ?? 0) / v) * 100 : null])),
    income: pick(read(`renda-${level}.json`), () => true),
    literacy: pick(read(`alfa-${level}.json`), () => true),
    sewage: new Map([...net.keys()].map((k) => [k, Math.min(100, (net.get(k) ?? 0) + (septic.get(k) ?? 0))])),
  };
};
const cUf = census("n3");
const cCity = census("n6");

for (const [code, uf] of Object.entries(UF)) {
  const y = {};
  for (const year of YEARS) {
    const g = gdpBy[year];
    y[year] = [
      Math.round(((g.uf.pib.get(code) * 1000) / popUf[year].get(code)) * g.k),
      Math.round(popUf[year].get(code)),
      Math.round(g.uf.agro.get(code)),
      Math.round(g.uf.ind.get(code)),
      Math.round(g.uf.pub.get(code)),
      Math.round(unemploymentRatio(code, year) * 100),
    ];
  }
  out.ufs[uf] = { y, r: Math.round(cUf.income.get(code)), a: Math.round(cUf.literacy.get(code)), e: Math.round(cUf.sewage.get(code)) };
}

/* ------------------------------------------------ dívida */

const debt = JSON.parse(readFileSync(join(dir, "divida.json"), "utf8"));
const DEBT_YEAR = { 2002: 2015, 2006: 2015, 2010: 2015, 2014: 2015, 2018: 2018, 2022: 2022, 2026: 2026 };
const debtList = (v) => {
  const known = Object.values(v ?? {}).find((x) => x != null);
  return known == null ? null : YEARS.map((y) => Math.round(v[DEBT_YEAR[y]] ?? known));
};
for (const uf of Object.keys(out.ufs)) out.ufs[uf].d = debtList(debt.uf[uf]);
for (const [id, v] of Object.entries(debt.cap)) out.caps[id] = debtList(v);

/* ------------------------------------------------ municípios */

const ids = new Set();
for (const y of YEARS) for (const m of JSON.parse(readFileSync(join(root, `data/municipios-${y}.json`), "utf8")).municipalities) ids.add(m.id);

let missing = 0;
for (const id of [...ids].sort()) {
  const ufCode = id.slice(0, 2);
  const uf = out.ufs[UF[ufCode]];
  // cidade criada depois de um ano (ou sem o dado): vale o do estado
  const u = cCity.unemployment.get(id);
  const row = [
    u == null ? 100 : Math.round(clamp(u / cUf.unemployment.get(ufCode), 0.3, 2.5) * 100),
    Math.round(cCity.income.get(id) ?? uf.r),
    Math.round(cCity.literacy.get(id) ?? uf.a),
    Math.round(cCity.sewage.get(id) ?? uf.e),
  ];
  let next = null;
  const byYear = [];
  for (const year of [...YEARS].reverse()) {
    const g = gdpBy[year];
    const pib = g.city.pib.get(id);
    const pop = popCity[year].get(id);
    const cell = pib != null && pop ? [Math.round(((pib * 1000) / pop) * g.k), Math.round(pop), Math.round(g.city.agro.get(id) ?? 0), Math.round(g.city.ind.get(id) ?? 0), Math.round(g.city.pub.get(id) ?? 0)] : null;
    if (!cell) missing++;
    const kept = cell ?? (next ? [Math.round(next.row[0] * (uf.y[year][0] / uf.y[next.year][0])), next.row[1], next.row[2], next.row[3], next.row[4]] : [uf.y[year][0], pop ?? 0, uf.y[year][2], uf.y[year][3], uf.y[year][4]]);
    byYear.unshift(kept);
    next = { row: kept, year };
  }
  out.cities[id] = [...row, ...byYear.flat()];
}

const text = JSON.stringify(out);
writeFileSync(join(root, "data/economia.json"), text);
console.log(`data/economia.json: ${Object.keys(out.cities).length} municípios, ${(text.length / 1024).toFixed(0)} KB; ${missing} casas sem dado do IBGE (usado o ano seguinte ou o estado); 2023 → 2026: × ${TO_2026.toFixed(3)}`);
