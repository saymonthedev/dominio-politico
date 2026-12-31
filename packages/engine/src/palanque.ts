import { endorserPopularity, onStage, stageOf } from "./apoio";
import { diffDays, formatDatePt } from "./calendar";
import { isJailed } from "./crime";
import { ensureRace, geoName, runConventions, ufOfGeo } from "./elections";
import { canonicalGeo, UF_CODES } from "./geo";
import { relKey } from "./affiliation";
import { genderOf, officeTitle } from "./gender";
import { OFFICES } from "./ruleset";
import type { Ctx } from "./state";
import { storyOf } from "./story/state";
import type { CandidacyRow, ElectionRow, PersonRow, PersonStateRow, RaceRow } from "./types";
import { addBase } from "./votacao";

/**
 * Palanque (sugestão do jogador Khyu Araújo): quem tem o estado entra na eleição das cidades dele. O
 * governador, o presidente, os senadores, os deputados e quem preside o diretório estadual ou nacional
 * escolhem cidades para acompanhar: a cidade ganha disputa completa (com candidato do partido dele),
 * dá para declarar apoio (apoio.ts) e subir no palanque de quem apoia. O evento vale para qualquer
 * candidatura apoiada, em qualquer eleição. Pessoas reais não recebem apoio nem participam de evento.
 */

const LIVE = ["PRE", "HOMOLOGADA", "SEGUNDO_TURNO"];
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
/** Depois disso, não dá mais tempo de montar uma disputa nova. */
const LAST_DAYS = 14;

/** Eleição municipal aberta em que ainda dá para entrar numa cidade. */
export function cityElection(ctx: Ctx): ElectionRow | undefined {
  return [...ctx.t.elections.values()].find((e) => e.kind === "MUNICIPAL" && (e.status === "PRE_CAMPANHA" || e.status === "CONVENCOES" || e.status === "CAMPANHA") && ctx.date < e.first_round);
}

/** Cidades que o jogador acompanha nesta eleição. */
export function followedCities(st: Pick<PersonStateRow, "story"> | undefined, electionId: string | undefined): string[] {
  const c = st?.story?.cidades;
  return c && c.e === electionId ? c.ids : [];
}

/** Partidos de quem acompanha a cidade: a convenção dela sempre avalia um nome deles. */
export function followingParties(ctx: Ctx, race: RaceRow): string[] {
  if (race.office_code !== "PREFEITO") return [];
  const out = new Set<string>();
  for (const p of ctx.t.persons.values()) {
    if (p.kind !== "PLAYER" || p.status !== "ACTIVE" || !p.party_id) continue;
    if (followedCities(ctx.pstate(p.id), race.election_id).includes(canonicalGeo(race.geo))) out.add(p.party_id);
  }
  return [...out].sort();
}

/** Por que o jogador não pode entrar na eleição de uma cidade agora (null = pode). */
export function followBlocked(ctx: Ctx, me: PersonRow, st: PersonStateRow): string | null {
  const stage = stageOf(ctx, me);
  if (!stage) return "Só quem governa o estado ou o país, senadores, deputados e presidentes de diretório estadual ou nacional entram na eleição de outras cidades.";
  if (isJailed(st, ctx.date)) return "Preso(a), você não faz campanha para ninguém.";
  const e = cityElection(ctx);
  if (!e) {
    const next = [...ctx.t.elections.values()].filter((x) => x.kind === "MUNICIPAL" && x.status === "AGENDADA").sort((a, b) => a.year - b.year)[0];
    return next ? `As cidades votam em ${next.year}: a pré-campanha começa em ${formatDatePt(next.calendar.preCampaignStart)}.` : "Nenhuma eleição municipal aberta agora.";
  }
  if (diffDays(e.first_round, ctx.date) < LAST_DAYS) return "Falta pouco para a votação: não dá mais tempo de entrar na disputa de outra cidade.";
  if (followedCities(st, e.id).length >= stage.cities) return `Você já acompanha ${stage.cities} cidades nesta eleição, o limite do seu cargo.`;
  return null;
}

export function followOptions(ctx: Ctx, me: PersonRow, st: PersonStateRow): Array<{ value: string; label: string }> {
  const stage = stageOf(ctx, me);
  const e = cityElection(ctx);
  if (!stage || !e) return [];
  const mine = new Set([...followedCities(st, e.id), canonicalGeo(me.municipality)]);
  return [...(ctx.s.cities?.values() ?? [])]
    .filter((c) => !mine.has(c.id) && onStage(stage, c.id))
    .sort((a, b) => b.electorate - a.electorate)
    .slice(0, 80)
    .map((c) => ({ value: c.id, label: `${c.name}${stage.geo === "BR" ? ` (${c.uf})` : ""} · ${c.electorate.toLocaleString("pt-BR")} eleitores` }));
}

const nameOf = (ctx: Ctx, c: CandidacyRow) => `${ctx.person(c.person_id)?.name ?? "?"} (${ctx.t.parties.get(c.party_id)?.acronym ?? "sem partido"})`;

/** Entrar na eleição de uma cidade: ela ganha disputa completa e aparece na tela de Eleições. */
export function followCity(ctx: Ctx, me: PersonRow, st: PersonStateRow, city: string): { ok: boolean; message: string } {
  const blocked = followBlocked(ctx, me, st);
  if (blocked) return { ok: false, message: blocked };
  if (!followOptions(ctx, me, st).some((o) => o.value === city)) return { ok: false, message: "Escolha uma cidade do seu território." };
  const e = cityElection(ctx)!;
  const s = storyOf(st, me, ctx.date);
  s.cidades = { e: e.id, ids: [...followedCities(st, e.id), city] };
  st.political_capital = clamp(st.political_capital - 1);
  ctx.save("person_states", st);
  const race = ensureRace(ctx, e, "PREFEITO", city);
  // as convenções já passaram: a desta cidade acontece agora, com um nome do partido do jogador
  const held = [...ctx.t.candidacies.values()].some((c) => c.election_id === e.id && c.status === "HOMOLOGADA");
  if (held && ![...ctx.t.candidacies.values()].some((c) => c.race_id === race.id && LIVE.includes(c.status))) runConventions(ctx, e, new Set([race.id]));
  const cands = [...ctx.t.candidacies.values()].filter((c) => c.race_id === race.id && LIVE.includes(c.status));
  const name = geoName(city, ctx.s);
  if (!held) return { ok: true, message: `Você entrou na eleição de ${name}. Os candidatos saem das convenções, até ${formatDatePt(e.calendar.conventionEnd)}; depois, declare apoio a um deles e suba no palanque na tela Eleições.` };
  return { ok: true, message: `Você entrou na eleição de ${name}. Disputam a prefeitura: ${cands.map((c) => nameOf(ctx, c)).join(", ")}. Declare apoio a um deles e suba no palanque na tela Eleições.` };
}

// ---------------------------------------------------------------------------
// Subir no palanque de quem o jogador apoia
// ---------------------------------------------------------------------------

/** Candidaturas com o apoio declarado do jogador e campanha na rua. */
export function rallyTargets(ctx: Ctx, me: PersonRow): CandidacyRow[] {
  return [...ctx.t.candidacies.values()].filter((c) => {
    if ((c.status !== "HOMOLOGADA" && c.status !== "SEGUNDO_TURNO") || !(c.campaign.apoios ?? []).some((a) => a.id === me.id)) return false;
    const e = ctx.t.elections.get(c.election_id);
    return !!e && e.status !== "ENCERRADA" && ctx.date >= e.calendar.campaignStart && ctx.date < (c.status === "SEGUNDO_TURNO" ? e.runoff : e.first_round);
  });
}

export function rallyOptions(ctx: Ctx, me: PersonRow): Array<{ value: string; label: string }> {
  return rallyTargets(ctx, me).map((c) => ({ value: c.id, label: `${nameOf(ctx, c)} · ${officeTitle(c.office_code, genderOf(ctx.person(c.person_id))).toLowerCase()}${c.geo === "BR" ? "" : ` (${geoName(c.geo, ctx.s)})`}` }));
}

export function rallyBlocked(ctx: Ctx, me: PersonRow, st: PersonStateRow): string | null {
  if (isJailed(st, ctx.date)) return "Preso(a), você não faz campanha para ninguém.";
  if (rallyTargets(ctx, me).length) return null;
  const backed = [...ctx.t.candidacies.values()].some((c) => LIVE.includes(c.status) && (c.campaign.apoios ?? []).some((a) => a.id === me.id));
  return backed ? "A campanha de quem você apoia ainda não foi para a rua." : "Declare apoio a uma candidatura primeiro: o palanque é de quem você apoia.";
}

const EVENTS = ["um comício na praça central", "uma caminhada no centro", "uma carreata pelos bairros", "uma reunião com lideranças de bairro", "um encontro com produtores e comerciantes"];

/** O evento: a popularidade do jogador vai para a campanha apoiada, e os dois se aproximam. */
export function rally(ctx: Ctx, me: PersonRow, st: PersonStateRow, candidacyId: string, dr: (key: string) => number): { ok: boolean; message: string } {
  const c = rallyTargets(ctx, me).find((x) => x.id === candidacyId);
  const x = c ? ctx.person(c.person_id) : undefined;
  const xst = c ? ctx.pstate(c.person_id) : undefined;
  if (!c || !x || !xst) return { ok: false, message: "Essa campanha não está na rua agora, ou você ainda não declarou apoio a ela." };
  const uf = c.geo === "BR" ? me.uf : ufOfGeo(c.geo);
  const f = dr(`palanque:${c.id}`);
  const pop = endorserPopularity(ctx, me, uf);
  const k = (0.4 + 1.2 * pop) * f;
  const ufs = c.geo === "BR" ? UF_CODES : [uf];
  for (const u of ufs) {
    const now = xst.reach[u] ?? 0;
    xst.reach[u] = Math.round(Math.min(0.98, now + (u === uf ? 0.022 : 0.004) * k * (1 - 0.6 * now)) * 10_000) / 10_000;
  }
  const race = ctx.t.races.get(c.race_id);
  c.campaign.momentum = Math.min(1, c.campaign.momentum + 0.08 * k);
  c.campaign.volunteers += Math.round(Math.max(150, (race?.electorate ?? 0) / 1500) * 0.04 * k);
  ctx.save("candidacies", c);
  ctx.save("person_states", xst);
  const id = relKey(me.id, x.id);
  const row = ctx.t.relationships.get(id) ?? { id, world_id: ctx.world.id, a_id: me.id, b_id: x.id, score: 0, interactions: 0, last_on: ctx.date };
  row.score = clamp(row.score + 5 * f, -100, 100);
  row.interactions += 1;
  row.last_on = ctx.date;
  ctx.save("relationships", row);
  // aparecer ao lado de um candidato também rende para quem apoia, na primeira vez que o público vê os dois
  const fresh = f > 0.9;
  if (fresh) st.political_capital = clamp(st.political_capital + 1);
  const own = st.reach[me.uf] ?? 0;
  if (uf === me.uf) st.reach[me.uf] = Math.round(Math.min(0.98, own + 0.004 * f * (1 - own)) * 10_000) / 10_000;
  ctx.save("person_states", st);
  if (c.geo !== "BR" && c.geo.length !== 2) addBase(st, canonicalGeo(c.geo), 0.3 * f);
  const event = ctx.rng("palanque", c.id).pick(EVENTS);
  const place = c.geo === "BR" || c.geo.length === 2 ? "" : ` em ${geoName(c.geo, ctx.s)}`;
  if (x.kind === "PLAYER") ctx.notify(x.id, `${me.name} subiu no seu palanque`, `Vocês fizeram ${event}${place}. A sua campanha ganhou fôlego e nome conhecido.`, "/jogo/campanha");
  return {
    ok: true,
    message: `Você e ${x.name} fizeram ${event}${place}. ${f > 0.7 ? "O palanque encheu: a campanha ganhou fôlego, voluntários e nome conhecido." : "O público já conhecia o discurso: espace os eventos com a mesma candidatura."}${fresh ? " Capital político +1." : ""}`,
  };
}

// ---------------------------------------------------------------------------
// Tela Eleições
// ---------------------------------------------------------------------------

export interface CityRaceView {
  city: string;
  name: string;
  uf: string;
  electorate: number;
  /** candidatos, da maior intenção de voto à menor (sem pesquisa, os do seu partido primeiro) */
  cands: Array<{ id: string; person: string; name: string; party: string; partyId: string; pct: number | null; backed: boolean; canBack: boolean; canRally: boolean; mine: boolean; player: boolean; status: string }>;
}

/** As cidades que o jogador acompanha, com os candidatos e o que dá para fazer com cada um. */
export function cityRaceViews(ctx: Ctx, me: PersonRow, st: PersonStateRow, targets: ReadonlySet<string>): CityRaceView[] {
  const e = cityElection(ctx) ?? [...ctx.t.elections.values()].find((x) => x.kind === "MUNICIPAL" && x.status === "SEGUNDO_TURNO");
  if (!e) return [];
  const rally = new Set(rallyTargets(ctx, me).map((c) => c.id));
  return followedCities(st, e.id).flatMap((city) => {
    const base = ctx.s.cities?.get(city);
    const race = ctx.t.races.get(`${e.id}:PREFEITO:${city}`);
    if (!base || !race) return [];
    const cands = [...ctx.t.candidacies.values()]
      .filter((c) => c.race_id === race.id && LIVE.includes(c.status))
      .map((c) => {
        const x = ctx.person(c.person_id);
        return {
          id: c.id,
          person: c.person_id,
          name: x?.name ?? "?",
          party: ctx.t.parties.get(c.party_id)?.acronym ?? "",
          partyId: c.party_id,
          pct: race.latest_poll?.[c.id] ?? null,
          backed: (c.campaign.apoios ?? []).some((a) => a.id === me.id),
          canBack: targets.has(c.id),
          canRally: rally.has(c.id),
          mine: c.party_id === me.party_id,
          player: x?.kind === "PLAYER",
          status: c.status,
        };
      })
      .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || Number(b.mine) - Number(a.mine) || a.name.localeCompare(b.name, "pt-BR"));
    return [{ city, name: base.name, uf: base.uf, electorate: base.electorate, cands }];
  });
}
