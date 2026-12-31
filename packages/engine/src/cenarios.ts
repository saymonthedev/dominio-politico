import { ageAt, type ISODate } from "./calendar";
import { contenderFor, checkEligibility, emptyCampaign, geoName, nationalName, raceElectorate, segmentsOf, ufOfGeo } from "./elections";
import { canonicalGeo, getUF, hasMunicipalElections, isCapital, isMunicipality, UFS } from "./geo";
import { POLL_INSTITUTES } from "./news/outlets";
import { raceGeoFor } from "./partycampaign";
import { inaugurationDate, OFFICES, type OfficeCode } from "./ruleset";
import type { Ctx } from "./state";
import { storyOf } from "./story/state";
import { isExecutive } from "./sucessao";
import { ufShares, type Contender } from "./support";
import type { CandidacyRow, ElectionRow, MandateRow, PartyRow, PersonRow, PersonStateRow } from "./types";

/**
 * Pesquisa de cenário (sugestão do jogador Daniel Correa): antes de lançar a pré-candidatura, o jogador
 * encomenda uma pesquisa que testa o nome dele para cada cargo majoritário das próximas eleições
 * (prefeito, governador, senador, presidente) contra quem já está na disputa e os nomes mais fortes dos
 * partidos. É a mesma conta das pesquisas da campanha, com as candidaturas de hipótese só na memória:
 * nada muda na eleição. O resultado fica guardado para comparar os cargos lado a lado.
 */

/** Cada disputa testada, pelo nome do cargo que se ocupa. */
const SEAT: Partial<Record<OfficeCode, string>> = { PREFEITO: "prefeitura", GOVERNADOR: "governo do estado", SENADOR: "Senado", PRESIDENTE: "Presidência da República" };
const LIVE = ["PRE", "HOMOLOGADA", "SEGUNDO_TURNO"];
/** Adversários em cada cenário (fora quem já é pré-candidato ou candidato). */
const RIVALS = 4;
const SAMPLE = 1200;
const KEEP = 3;

export interface ScenarioRow {
  id: string;
  name: string;
  party: string;
  pct: number;
  me?: boolean;
  /** já tem pré-candidatura ou candidatura nesta disputa */
  live?: boolean;
}

export interface ScenarioResult {
  office: OfficeCode;
  geo: string;
  year: number;
  rows: ScenarioRow[];
  /** o que impede o jogador de disputar este cargo hoje (idade, domicílio, mandato) */
  note?: string;
}

export interface ScenarioPoll {
  on: ISODate;
  institute: string;
  sample: number;
  margin: number;
  undecided: number;
  results: ScenarioResult[];
}

/** Os cargos testados: os majoritários da próxima eleição de cada tipo. */
function offices(ctx: Ctx, me: PersonRow): Array<{ e: ElectionRow; office: OfficeCode; geo: string }> {
  const next = (kind: ElectionRow["kind"]) => [...ctx.t.elections.values()].filter((e) => e.kind === kind && e.status !== "ENCERRADA" && ctx.date < e.first_round).sort((a, b) => a.year - b.year)[0];
  const out: Array<{ e: ElectionRow; office: OfficeCode; geo: string }> = [];
  const city = next("MUNICIPAL");
  if (city && hasMunicipalElections(me.uf)) out.push({ e: city, office: "PREFEITO", geo: raceGeoFor(me, "PREFEITO") });
  const general = next("GERAL");
  if (general) for (const office of ["GOVERNADOR", "SENADOR", "PRESIDENTE"] as const) out.push({ e: general, office, geo: raceGeoFor(me, office) });
  return out;
}

const partyWeight = (p: PartyRow, geo: string) => (geo === "BR" ? UFS.reduce((s, u) => s + (p.territory[u.code] ?? 0) * u.electorate, 0) / UFS.reduce((s, u) => s + u.electorate, 0) : p.territory[ufOfGeo(geo)] ?? 0) * (0.6 + p.reputation / 125);

/** O nome mais forte do partido para o cargo hoje (null: ninguém conhecido na região). */
function bestName(ctx: Ctx, party: PartyRow, e: ElectionRow, office: OfficeCode, geo: string, taken: ReadonlySet<string>, busy: Map<string, MandateRow[]>): PersonRow | null {
  const uf = ufOfGeo(geo);
  const posse = inaugurationDate(office, e.year);
  const local = isMunicipality(geo) && !isCapital(geo);
  return (
    [...ctx.t.persons.values()]
      .filter((p) => p.party_id === party.id && p.kind !== "PLAYER" && p.status === "ACTIVE" && !taken.has(p.id) && (geo === "BR" ? nationalName(p) : local ? canonicalGeo(p.municipality) === geo : p.uf === uf))
      .filter((p) => !(busy.get(p.id) ?? []).some((m) => OFFICES[m.office_code].rank >= OFFICES[office].rank && m.end_on > posse))
      .map((p) => ({ p, s: p.reputation * 0.4 + (geo === "BR" ? p.visibility / 100 : ctx.pstate(p.id)?.reach[uf] ?? 0) * 45 + (p.tier === 1 ? 20 : p.tier === 2 ? 8 : 0) + (p.office_code === office ? 12 : 0) }))
      .sort((a, b) => b.s - a.s || a.p.id.localeCompare(b.p.id))
      .slice(0, 12)
      .find((x) => checkEligibility(ctx, x.p, office, geo, e).ok)?.p ?? null
  );
}

/** Uma candidatura de hipótese: a mesma ficha de uma candidatura de verdade, sem entrar na eleição. */
function hypothetical(ctx: Ctx, e: ElectionRow, office: OfficeCode, geo: string, x: PersonRow): CandidacyRow {
  return { id: `cenario:${x.id}`, world_id: ctx.world.id, election_id: e.id, race_id: `${e.id}:${office}:${geo}`, person_id: x.id, party_id: x.party_id ?? "", office_code: office, geo, status: "PRE", is_player: x.kind === "PLAYER", ballot_number: 0, campaign: emptyCampaign(), votes: 0, vote_share: 0, note: null };
}

/** Fatias de voto do cenário (0 a 1), pela mesma conta da votação. */
function tally(ctx: Ctx, geo: string, contenders: Array<{ id: string; at: (uf: string) => Contender }>): Map<string, number> {
  const votes = new Map<string, number>(contenders.map((c) => [c.id, 0]));
  for (const uf of geo === "BR" ? UFS.map((u) => u.code) : [ufOfGeo(geo)]) {
    const res = ufShares(segmentsOf(ctx, uf), contenders.map((c) => c.at(uf)), ctx.world.gov.approval, ctx.s.economy.gdp_growth / 4 - (ctx.s.economy.unemployment - 7) / 10);
    const weight = (geo === "BR" ? getUF(uf).electorate : raceElectorate(ctx, geo)) * res.turnout * (1 - res.invalidShare);
    for (const [id, share] of res.shares) votes.set(id, (votes.get(id) ?? 0) + weight * share);
  }
  const total = [...votes.values()].reduce((a, b) => a + b, 0) || 1;
  for (const [id, v] of votes) votes.set(id, v / total);
  return votes;
}

/** Por que não dá para encomendar agora (null = dá). */
export function scenarioBlocked(ctx: Ctx, me: PersonRow): string | null {
  const running = [...ctx.t.candidacies.values()].some((c) => c.person_id === me.id && (c.status === "HOMOLOGADA" || c.status === "SEGUNDO_TURNO") && ctx.t.elections.get(c.election_id)?.status !== "ENCERRADA");
  if (running) return "Você já é candidato(a): acompanhe as pesquisas da sua disputa.";
  if (!offices(ctx, me).length) return "Nenhuma eleição à vista para testar.";
  return null;
}

export function scenarioPoll(ctx: Ctx, me: PersonRow, st: PersonStateRow): { ok: boolean; message: string } {
  const blocked = scenarioBlocked(ctx, me);
  if (blocked) return { ok: false, message: blocked };
  const rng = ctx.rng("cenario", me.id);
  const institute = rng.pick(POLL_INSTITUTES);
  const margin = Math.round(196 * Math.sqrt(0.25 / SAMPLE) * 10) / 10;
  const undecided = Math.round(Math.max(8, Math.min(32, 20 + rng.normal(0, 3))));
  const busy = new Map<string, MandateRow[]>();
  for (const m of ctx.t.mandates.values()) {
    if ((m.status !== "ATIVO" && m.status !== "FUTURO") || (m.office_code !== "SENADOR" && !isExecutive(m.office_code))) continue;
    busy.set(m.person_id, [...(busy.get(m.person_id) ?? []), m]);
  }
  const results: ScenarioResult[] = offices(ctx, me).map(({ e, office, geo }) => {
    const race = `${e.id}:${office}:${geo}`;
    const live = [...ctx.t.candidacies.values()].filter((c) => c.race_id === race && LIVE.includes(c.status));
    const mine = live.find((c) => c.person_id === me.id) ?? hypothetical(ctx, e, office, geo, me);
    const rivals = live.filter((c) => c.person_id !== me.id);
    const taken = new Set([me.id, ...[...ctx.t.candidacies.values()].filter((c) => c.election_id === e.id && LIVE.includes(c.status)).map((c) => c.person_id)]);
    const here = new Set([me.party_id ?? "", ...rivals.map((c) => c.party_id)]);
    const entries: Array<{ id: string; name: string; party: string; live?: boolean; me?: boolean; at: (uf: string) => Contender }> = [
      { id: mine.id, name: me.name, party: ctx.t.parties.get(mine.party_id)?.acronym ?? "sem partido", me: true, live: live.includes(mine) || undefined, at: (uf) => contenderFor(ctx, mine, uf) },
      ...rivals.map((c) => ({ id: c.id, name: ctx.person(c.person_id)?.name ?? "?", party: ctx.t.parties.get(c.party_id)?.acronym ?? "", live: true, at: (uf: string) => contenderFor(ctx, c, uf) })),
    ];
    const parties = [...ctx.t.parties.values()].filter((p) => p.status === "ATIVO" && !here.has(p.id)).sort((a, b) => partyWeight(b, geo) - partyWeight(a, geo) || a.id.localeCompare(b.id));
    for (const party of parties.slice(0, Math.max(0, RIVALS - rivals.length))) {
      const x = bestName(ctx, party, e, office, geo, taken, busy);
      if (x) {
        taken.add(x.id);
        const c = hypothetical(ctx, e, office, geo, x);
        entries.push({ id: c.id, name: x.name, party: party.acronym, at: (uf) => contenderFor(ctx, c, uf) });
      } else {
        // o partido ainda não tem um nome conhecido na região: a pesquisa testa a legenda
        entries.push({
          id: `cenario:${party.id}`,
          name: `Candidato(a) do ${party.acronym}`,
          party: party.acronym,
          at: (uf) => ({ id: `cenario:${party.id}`, ideology: party.ideology, reputation: 48, recognition: 0.25, partyStrength: Math.min(0.7, party.territory[uf] ?? 0), govAlignment: party.gov_alignment, incumbent: false, momentum: 0, scandal: 0, noise: 0 }),
        });
      }
    }
    const shares = tally(ctx, geo, entries);
    const rows = entries
      .map((x): ScenarioRow => {
        const p = shares.get(x.id) ?? 0;
        const pct = Math.max(0, (p + rng.normal(0, Math.sqrt((p * (1 - p)) / SAMPLE))) * (100 - undecided));
        return { id: x.id, name: x.name, party: x.party, pct: Math.round(pct * 10) / 10, ...(x.me ? { me: true } : {}), ...(x.live ? { live: true } : {}) };
      })
      .sort((a, b) => b.pct - a.pct);
    // o que falta para poder disputar (a filiação e o prazo dela a tela da pré-candidatura já cobra)
    const age = ageAt(me.birth_year, inaugurationDate(office, e.year));
    const held = (busy.get(me.id) ?? []).find((m) => OFFICES[m.office_code].rank >= OFFICES[office].rank && m.office_code !== office && m.end_on > inaugurationDate(office, e.year));
    const note = age < OFFICES[office].minAge ? `Idade mínima de ${OFFICES[office].minAge} anos: você teria ${age}.` : held ? `Seu mandato de ${OFFICES[held.office_code].name.toLowerCase()} ainda estaria em curso.` : undefined;
    return { office, geo, year: e.year, rows, ...(note ? { note } : {}) };
  });
  const s = storyOf(st, me, ctx.date);
  s.cenarios = [{ on: ctx.date, institute: institute.name, sample: SAMPLE, margin, undecided, results }, ...(s.cenarios ?? [])].slice(0, KEEP);
  ctx.save("person_states", st);
  const line = results.map((r) => `${SEAT[r.office]}, ${r.rows.find((x) => x.me)!.pct.toFixed(1).replace(".", ",")}% (${r.rows.findIndex((x) => x.me) + 1}º lugar)`).join("; ");
  const best = bestScenario(results);
  return {
    ok: true,
    message: `${institute.name} ouviu ${SAMPLE.toLocaleString("pt-BR")} pessoas e testou o seu nome: ${line}.${best ? ` O melhor cenário hoje é ${SEAT[best.office]}${best.geo === "BR" ? "" : ` (${geoName(best.geo, ctx.s)})`}.` : ""} A comparação completa está na tela Campanha.`,
  };
}

/** O cenário em que o jogador está mais perto de quem lidera (ou mais à frente). */
export function bestScenario(results: ScenarioResult[]): ScenarioResult | null {
  let best: ScenarioResult | null = null;
  let score = -Infinity;
  for (const r of results) {
    if (r.note) continue;
    const mine = r.rows.find((x) => x.me)?.pct ?? 0;
    const rival = r.rows.find((x) => !x.me)?.pct ?? 0;
    if (mine - rival > score) {
      score = mine - rival;
      best = r;
    }
  }
  return best;
}
