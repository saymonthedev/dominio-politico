import { canonicalGeo, isMunicipality, UF_BY_CODE, type CityBase } from "./geo";
import { homeCityOf, type CityHousing } from "./housing";
import type { Ideology } from "./ideology";
import { rngFor } from "./rng";
import { OFFICES, type OfficeCode } from "./ruleset";
import type { Ctx } from "./state";
import type { ElectionRow, PersonStateRow } from "./types";

/**
 * Onde saíram os votos (sugestão do jogador João Vitor). A apuração decide a votação de cada nome no
 * estado ou na cidade inteira; aqui ela é repartida por lugar, sempre do mesmo jeito para a mesma
 * disputa: cada cidade (ou bairro) recebe os votos que o tamanho dela comporta, e cada candidato rende
 * mais onde mora, onde tem base (emendas, obras, mandatos) e onde o partido dele é forte. As somas
 * fecham com o resultado: nada aqui muda a eleição.
 */

export interface VoteCandidate {
  id: string;
  votes: number;
  /** sigla do partido (a câmara de cada cidade diz onde ele é forte) */
  party: string;
  /** cidade onde mora */
  home?: string | null;
  uf?: string | null;
  /** lugares em que tem base: peso de cada um */
  bases?: Record<string, number>;
  /** posição na economia (−100 a 100), que pesa conforme a renda do bairro */
  economy?: number;
}

export interface VotePlace {
  id: string;
  name: string;
  /** votos válidos no lugar */
  valid: number;
  /** votos de cada candidato, na ordem recebida */
  votes: number[];
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Reparte os votos de cada candidato pelos lugares: ajusta a tabela até as linhas (votos válidos de cada
 * lugar) e as colunas (votos de cada candidato) fecharem, e arredonda sem perder nenhum voto.
 */
function spread(places: Array<{ id: string; name: string; weight: number }>, votes: number[], affinity: (place: number, cand: number) => number): VotePlace[] {
  const total = votes.reduce((a, b) => a + b, 0);
  const weight = places.reduce((s, p) => s + p.weight, 0) || 1;
  const rows = places.map((p) => (total * p.weight) / weight);
  const m = places.map((p, i) => votes.map((v, c) => Math.max(1e-9, rows[i] * (v / (total || 1)) * affinity(i, c))));
  for (let k = 0; k < 14; k++) {
    m.forEach((row, i) => {
      const sum = row.reduce((a, b) => a + b, 0) || 1;
      for (let c = 0; c < row.length; c++) row[c] *= rows[i] / sum;
    });
    for (let c = 0; c < votes.length; c++) {
      const sum = m.reduce((s, row) => s + row[c], 0) || 1;
      for (const row of m) row[c] *= votes[c] / sum;
    }
  }
  // arredonda cada candidato pelos maiores restos: a soma dos lugares é a votação dele, sem sobra
  for (let c = 0; c < votes.length; c++) {
    const rest = m.map((row, i) => ({ i, r: row[c] - Math.floor(row[c]) })).sort((a, b) => b.r - a.r || a.i - b.i);
    let left = Math.round(votes[c]);
    for (const row of m) {
      row[c] = Math.floor(row[c]);
      left -= row[c];
    }
    for (let k = 0; k < left; k++) m[rest[k % rest.length].i][c]++;
  }
  return places.map((p, i) => ({ id: p.id, name: p.name, votes: m[i], valid: m[i].reduce((a, b) => a + b, 0) }));
}

const noise = (seed: string, key: string, sd: number) => Math.exp(rngFor(seed, "onde-votou", 0, key).normal(0, sd));
/** Base política num lugar: cada ponto (emenda, obra, mandato) puxa mais votos, com teto. */
const baseFactor = (points: number | undefined) => 1 + Math.min(2.2, 0.45 * (points ?? 0));

/**
 * Votos por cidade de uma disputa no estado. `others`: votos válidos dos demais (disputa proporcional, em
 * que só interessam os votos de alguns nomes); entram como a última coluna.
 */
export function votesByCity(seed: string, race: string, uf: string, cities: Iterable<CityBase>, cands: VoteCandidate[], others = 0): VotePlace[] {
  const list = [...cities].filter((c) => c.uf === uf && c.electorate > 0);
  if (!list.length) return [];
  const state = list.reduce((s, c) => s + c.electorate, 0);
  const strong = list.map((c) => {
    const seats = Object.values(c.council).reduce((a, b) => a + b, 0) || 1;
    return (party: string) => 0.7 + 1.5 * ((c.council[party] ?? 0) / seats) + (c.mayor?.party === party ? 0.3 : 0);
  });
  const single = others > 0; // nome numa lista: a votação é bem mais concentrada em redutos
  return spread(
    list.map((c) => ({ id: c.id, name: c.name, weight: c.electorate })),
    [...cands.map((c) => c.votes), ...(others > 0 ? [others] : [])],
    (i, k) => {
      const x = cands[k];
      if (!x) return 1;
      const c = list[i];
      // em cidade pequena, o filho da terra leva quase tudo; na capital, a vantagem de morar lá é menor
      const home = x.home && canonicalGeo(x.home) === c.id ? 1 + (single ? 9 : 2.4) * (1 - Math.min(0.85, (c.electorate / state) * 3)) : 1;
      return noise(seed, `${race}:${x.id}:${c.id}`, single ? 0.75 : 0.3) * strong[i](x.party) * home * baseFactor(x.bases?.[c.id]) ** (single ? 1.6 : 1);
    },
  );
}

/** Votos por estado da disputa pela Presidência. `territory`: força de cada partido por estado. */
export function votesByState(seed: string, race: string, electorates: ReadonlyArray<{ code: string; electorate: number }>, cands: VoteCandidate[], territory: (party: string, uf: string) => number): VotePlace[] {
  return spread(
    electorates.map((u) => ({ id: u.code, name: UF_BY_CODE[u.code]?.name ?? u.code, weight: u.electorate })),
    cands.map((c) => c.votes),
    (i, k) => {
      const uf = electorates[i].code;
      const x = cands[k];
      return noise(seed, `${race}:${x.id}:${uf}`, 0.22) * (0.75 + 1.4 * Math.min(0.6, territory(x.party, uf))) * (x.uf === uf ? 1.5 : 1);
    },
  );
}

/** Votos por bairro de uma disputa na cidade. */
export function votesByBairro(seed: string, race: string, housing: CityHousing, cands: VoteCandidate[], others = 0): VotePlace[] {
  const list = housing.bairros.filter((b) => b.pop > 0);
  if (!list.length) return [];
  const mean = housing.income || list.reduce((s, b) => s + b.income * b.pop, 0) / list.reduce((s, b) => s + b.pop, 0) || 1;
  return spread(
    list.map((b) => ({ id: b.name, name: b.name, weight: b.pop })),
    [...cands.map((c) => c.votes), ...(others > 0 ? [others] : [])],
    (i, k) => {
      const x = cands[k];
      if (!x) return 1;
      const b = list[i];
      const rich = b.income ? clamp(Math.log(b.income / mean) / 0.6, -2, 2) : 0;
      return noise(seed, `${race}:${x.id}:${b.name}`, others > 0 ? 0.6 : 0.22) * Math.exp(0.35 * ((x.economy ?? 0) / 100) * rich) * baseFactor(x.bases?.[`b:${b.name}`]) ** (others > 0 ? 1.6 : 1);
    },
  );
}

// ---------------------------------------------------------------------------
// Bases do jogador: onde ele levou recurso, obra ou presença
// ---------------------------------------------------------------------------

/** Soma base política numa cidade (emenda, obra, visita, palanque). */
export function addBase(st: PersonStateRow, city: string, points: number): void {
  if (!st.story || !isMunicipality(city)) return;
  const b = (st.story.redutos ??= {});
  b[city] = Math.round(Math.min(6, (b[city] ?? 0) + points) * 100) / 100;
}

/** Bases de quem disputa, no dia da votação: guardadas na candidatura para a tela de onde saíram os votos. */
export function snapshotBases(ctx: Ctx, e: ElectionRow): void {
  for (const c of ctx.t.candidacies.values()) {
    if (c.election_id !== e.id || c.status !== "HOMOLOGADA" || !c.is_player) continue;
    const p = ctx.person(c.person_id);
    const st = ctx.pstate(c.person_id);
    if (!p || !st) continue;
    const out: Record<string, number> = { ...(st.story?.redutos ?? {}) };
    // quem governou ou representou uma cidade é lembrado nela
    for (const m of ctx.t.mandates.values()) {
      if (m.person_id !== p.id || (m.office_code !== "PREFEITO" && m.office_code !== "VEREADOR")) continue;
      const city = canonicalGeo(m.geo);
      out[city] = Math.min(6, (out[city] ?? 0) + (m.office_code === "PREFEITO" ? 2 : 1));
    }
    const bairro = st.story?.home?.bairro;
    if (OFFICES[c.office_code].scope === "MUNICIPIO" && bairro && canonicalGeo(homeCityOf(p)) === canonicalGeo(c.geo)) out[`b:${bairro}`] = 1.5;
    if (Object.keys(out).length) c.campaign.redutos = out;
    ctx.save("candidacies", c);
  }
}

/** Posição na economia, para o voto por renda do bairro. */
export const economyOf = (ideology: Ideology | null | undefined): number => ideology?.economy ?? 0;

/** Como a votação é repartida: por estado, por cidade ou por bairro. */
export function voteScope(office: OfficeCode): "BR" | "UF" | "CIDADE" {
  const s = OFFICES[office].scope;
  return s === "BR" ? "BR" : s === "UF" ? "UF" : "CIDADE";
}
