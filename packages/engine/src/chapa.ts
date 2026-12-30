import { pickWeight, nudgeInternal, supportIn } from "./apoio-interno";
import { relKey } from "./affiliation";
import { formatDatePt } from "./calendar";
import { checkEligibility, ensureRace, geoName } from "./elections";
import { canonicalGeo, hasMunicipalElections, isMunicipality, ufOfMunicipality } from "./geo";
import { homeCityOf } from "./housing";
import { isReal } from "./news/policy";
import { indicateCandidate, indicationElection, raceGeoFor } from "./partycampaign";
import { isPlayerLed } from "./partyfounding";
import { indicationNote, indicationOffice, isPresident, partyMembersInScope, partyPostOf, type PartyPostLevel } from "./partypost";
import { OFFICES, type OfficeCode } from "./ruleset";
import type { Ctx, WorldState } from "./state";
import { storyOf } from "./story/state";
import type { CandidacyRow, ElectionRow, PartyRow, PersonRow, PersonStateRow } from "./types";

/**
 * A chapa do partido (sugestão do jogador Khyu Araújo). Quem preside um diretório fecha nomes para
 * todos os cargos do seu alcance, senador e deputados incluídos, e a convenção pesa a indicação
 * conforme o apoio que a presidência tem ali dentro. As indicações ficam na história de quem preside:
 *  - cargo majoritário: um nome por disputa (`indicacao:<lugar>`; no Senado, `indicacao:<lugar>:SENADOR`);
 *  - vereador e deputados: uma lista de nomes (`indicacao:<lugar>:<CARGO>`), que viram pré-candidatura
 *    assim que a pré-campanha abre.
 */

/** Nomes por lista de vereador ou deputado. */
export const SLATE_MAX = 10;
/** Cidades em que uma presidência estadual ou nacional fecha o nome para prefeito, por eleição. */
export const SLATE_CITIES = 12;

const MAIN: readonly OfficeCode[] = ["PRESIDENTE", "GOVERNADOR", "PREFEITO"];

export const slateKey = (geo: string, office: OfficeCode) => (MAIN.includes(office) ? `indicacao:${geo}` : `indicacao:${geo}:${office}`);

/** Cargos que cada presidência indica, do maior para o menor. */
export function slateOffices(level: PartyPostLevel | null | undefined): OfficeCode[] {
  if (level === "PRES_MUNICIPAL") return ["PREFEITO", "VEREADOR"];
  const state: OfficeCode[] = ["GOVERNADOR", "SENADOR", "DEP_FEDERAL", "DEP_ESTADUAL", "PREFEITO", "VEREADOR"];
  return level === "PRES_NACIONAL" ? ["PRESIDENTE", ...state] : level === "PRES_ESTADUAL" ? state : [];
}

/** O cargo como se fala na chapa: "deputado estadual", "senador", "prefeito". */
export function officeWord(office: OfficeCode, uf?: string | null): string {
  const word: Record<OfficeCode, string> = { PRESIDENTE: "presidente da República", GOVERNADOR: "governador", SENADOR: "senador", DEP_FEDERAL: "deputado federal", DEP_ESTADUAL: uf === "DF" ? "deputado distrital" : "deputado estadual", PREFEITO: "prefeito", VEREADOR: "vereador" };
  return word[office];
}

/** O diretório que a pessoa preside alcança este lugar? */
export function directoryCovers(p: PersonRow, level: PartyPostLevel | null | undefined, geo: string): boolean {
  if (level === "PRES_NACIONAL") return true;
  const g = canonicalGeo(geo);
  const uf = geo === "BR" ? "" : isMunicipality(g) ? ufOfMunicipality(g) : g;
  if (level === "PRES_ESTADUAL") return uf === p.uf;
  return level === "PRES_MUNICIPAL" && g === homeCityOf(p);
}

/** Lugar e cargo de uma marca de indicação ("indicacao:CE:SENADOR"). */
function parseKey(key: string): { geo: string; office: OfficeCode } | null {
  if (!key.startsWith("indicacao:")) return null;
  // lugar pode ter dois-pontos (cidade: "M:2304400"): o cargo, quando há, é sempre o último pedaço
  const rest = key.slice("indicacao:".length);
  const cut = rest.lastIndexOf(":");
  const tail = cut >= 0 ? rest.slice(cut + 1) : "";
  if (tail && tail in OFFICES) return { geo: rest.slice(0, cut), office: tail as OfficeCode };
  if (rest === "BR") return { geo: rest, office: "PRESIDENTE" };
  return { geo: rest, office: isMunicipality(canonicalGeo(rest)) ? "PREFEITO" : "GOVERNADOR" };
}

const idsOf = (v: unknown): string[] => (typeof v === "string" ? v.split(",").filter(Boolean) : []);

export interface SlatePick {
  id: string;
  office: OfficeCode;
  geo: string;
  party: string;
  /** peso na convenção (majoritários) */
  weight: number;
  /** apoio de quem indicou, no lugar da disputa */
  support: number;
  /** quem indicou */
  by: string;
}

/** Todas as indicações em aberto de quem preside diretórios, para os cargos desta eleição. */
export function slatePicks(ctx: Ctx, kind: ElectionRow["kind"]): SlatePick[] {
  const out: SlatePick[] = [];
  for (const p of ctx.t.persons.values()) {
    if (p.kind !== "PLAYER" || p.status !== "ACTIVE" || !p.party_id) continue;
    const st = ctx.pstate(p.id);
    const post = st ? partyPostOf(ctx.s, p, st) : null;
    if (!st || !isPresident(post?.level)) continue;
    for (const [key, v] of Object.entries(st.story?.flags ?? {})) {
      const at = parseKey(key);
      if (!at || OFFICES[at.office].election !== kind || !directoryCovers(p, post!.level, at.geo)) continue;
      const support = supportIn(ctx.s, p, st, at.geo);
      for (const id of idsOf(v)) out.push({ id, office: at.office, geo: at.geo, party: p.party_id, weight: pickWeight(support), support, by: p.id });
    }
  }
  return out;
}

/** Nome indicado para uma disputa majoritária, com o peso na convenção (o maior, se dois diretórios indicaram). */
export function directoryPick(picks: SlatePick[], party: PartyRow, geo: string, office: OfficeCode): SlatePick[] {
  return picks.filter((x) => x.party === party.id && x.office === office && x.geo === geo).sort((a, b) => b.weight - a.weight);
}

/** Pessoas do partido que podem entrar na chapa (o próprio presidente primeiro). */
function reachable(ctx: Ctx, p: PersonRow, level: PartyPostLevel, who: PersonRow): boolean {
  return who.id === p.id || partyMembersInScope(ctx.s, p, level).some((x) => x.id === who.id);
}

export function addToSlate(ctx: Ctx, p: PersonRow, st: PersonStateRow, who: PersonRow, office: OfficeCode): { ok: boolean; message: string } {
  const post = partyPostOf(ctx.s, p, st);
  if (!isPresident(post?.level) || !slateOffices(post!.level).includes(office)) return { ok: false, message: "Seu cargo no partido não indica nomes para essa disputa." };
  const party = ctx.t.parties.get(p.party_id!)!;
  if (who.party_id !== party.id || who.status !== "ACTIVE") return { ok: false, message: "Essa pessoa não é do partido." };
  if (isReal(who.kind)) return { ok: false, message: "Pessoas reais não entram nas disputas internas do jogo: só personagens fictícios e outros jogadores." };
  if (!reachable(ctx, p, post!.level, who)) return { ok: false, message: `${who.name} está fora do alcance do seu diretório.` };
  const rule = OFFICES[office];
  if (rule.election === "MUNICIPAL" && !hasMunicipalElections(who.uf)) return { ok: false, message: "O Distrito Federal não tem eleições municipais." };
  const geo = who.id === p.id && rule.scope === "MUNICIPIO" ? homeCityOf(p) : raceGeoFor(who, office);
  if (!directoryCovers(p, post!.level, geo)) return { ok: false, message: `${who.name} disputaria em ${geoName(geo, ctx.s)}, fora do alcance do seu diretório.` };
  const flags = storyOf(st, p, ctx.date).flags;
  const key = slateKey(geo, office);
  const self = who.id === p.id;
  const word = officeWord(office, who.uf);
  const place = geo === "BR" ? "" : ` em ${geoName(geo, ctx.s)}`;
  if (rule.system === "PROPORCIONAL") {
    const list = idsOf(flags[key]);
    if (list.includes(who.id)) return { ok: false, message: `${who.name} já está na lista de ${word}${place}.` };
    if (list.length >= SLATE_MAX) return { ok: false, message: `A lista de ${word}${place} já tem ${SLATE_MAX} nomes indicados por você. Retire um antes.` };
    const e = indicationElection(ctx);
    if (e && e.kind === rule.election && !self && who.kind === "FICTIONAL_GENERATED") {
      const done = indicateCandidate(ctx, party, who, office);
      if (!done.ok) return done;
    }
    flags[key] = [...list, who.id].join(",");
  } else {
    if (office === "PREFEITO" && post!.level !== "PRES_MUNICIPAL" && !flags[key]) {
      const cities = Object.keys(flags).filter((k) => parseKey(k)?.office === "PREFEITO").length;
      if (cities >= SLATE_CITIES) return { ok: false, message: `Você já fechou nomes em ${SLATE_CITIES} cidades para a próxima eleição. Retire um antes.` };
    }
    flags[key] = who.id;
  }
  if (!self) {
    const id = relKey(p.id, who.id);
    const rel = ctx.t.relationships.get(id) ?? { id, world_id: ctx.world.id, a_id: p.id, b_id: who.id, score: 0, interactions: 0, last_on: ctx.date };
    rel.score = Math.max(-100, Math.min(100, rel.score + 12));
    rel.interactions += 1;
    rel.last_on = ctx.date;
    ctx.save("relationships", rel);
  }
  const support = Math.round(supportIn(ctx.s, p, st, geo));
  const force = support >= 60 ? "Com o apoio que você tem ali, a convenção tende a seguir." : support >= 42 ? "Seu apoio ali é médio: a convenção pode escolher outro nome." : "Seu apoio ali é baixo: a oposição interna deve brigar por outro nome.";
  const what = rule.system === "PROPORCIONAL" ? `${self ? "Você entrou" : `${who.name} entrou`} na lista de ${word}${place}` : `${self ? "Você será" : `${who.name} é`} o nome do partido para ${word}${place}`;
  return { ok: true, message: `${what}. ${indicationNote(ctx, office, who, self)} ${force}` };
}

export interface SlateEntry {
  /** valor para retirar da chapa: marca|pessoa */
  value: string;
  id: string;
  name: string;
  office: OfficeCode;
  geo: string;
  place: string;
  status: "INDICADO" | "PRE" | "HOMOLOGADA" | "BARRADO";
  note: string;
  self: boolean;
}

/** A chapa montada por quem preside: cada nome, o cargo, o lugar e em que pé está. */
export function slateView(ctx: Ctx, p: PersonRow, st: PersonStateRow | undefined): SlateEntry[] {
  const post = st ? partyPostOf(ctx.s, p, st) : null;
  if (!st || !isPresident(post?.level)) return [];
  const out: SlateEntry[] = [];
  for (const [key, v] of Object.entries(st.story?.flags ?? {})) {
    const at = parseKey(key);
    if (!at || !directoryCovers(p, post!.level, at.geo)) continue;
    const e = [...ctx.t.elections.values()].filter((x) => x.kind === OFFICES[at.office].election && x.status !== "ENCERRADA").sort((a, b) => a.year - b.year)[0];
    for (const id of idsOf(v)) {
      const who = ctx.person(id);
      if (!who || who.party_id !== p.party_id || who.status !== "ACTIVE") continue;
      const cand = e ? [...ctx.t.candidacies.values()].find((c) => c.person_id === id && c.election_id === e.id && c.office_code === at.office) : undefined;
      const elig = e ? checkEligibility(ctx, who, at.office, at.geo, e) : { ok: true, reasons: [] };
      const status = cand?.status === "PRE" ? "PRE" : cand?.status === "HOMOLOGADA" ? "HOMOLOGADA" : cand || !elig.ok ? "BARRADO" : "INDICADO";
      out.push({
        value: `${key}|${id}`,
        id,
        name: who.name,
        office: at.office,
        geo: at.geo,
        place: at.geo === "BR" ? "Brasil" : geoName(at.geo, ctx.s),
        status,
        note: status === "PRE" ? `pré-candidatura registrada para ${e!.year}` : status === "HOMOLOGADA" ? "candidatura confirmada" : status === "BARRADO" ? cand?.note ?? elig.reasons.join(" ") : e ? `espera a convenção de ${e.year}` : "espera a próxima eleição",
        self: id === p.id,
      });
    }
  }
  return out.sort((a, b) => OFFICES[b.office].rank - OFFICES[a.office].rank || a.place.localeCompare(b.place, "pt-BR") || a.name.localeCompare(b.name, "pt-BR"));
}

/** Tira um nome da chapa (e a pré-candidatura que saiu da indicação). */
export function removeFromSlate(ctx: Ctx, p: PersonRow, st: PersonStateRow, value: string): { ok: boolean; message: string } {
  const [key, id] = [value.slice(0, value.lastIndexOf("|")), value.slice(value.lastIndexOf("|") + 1)];
  const at = parseKey(key);
  const flags = storyOf(st, p, ctx.date).flags;
  const list = idsOf(flags[key]);
  if (!at || !list.includes(id)) return { ok: false, message: "Esse nome não está na sua chapa." };
  const rest = list.filter((x) => x !== id);
  if (rest.length) flags[key] = rest.join(",");
  else delete flags[key];
  const who = ctx.person(id);
  for (const c of ctx.t.candidacies.values()) {
    if (c.person_id !== id || c.is_player || c.status !== "PRE" || c.office_code !== at.office) continue;
    c.status = "DESISTENTE";
    c.note = "Indicação retirada pela presidência do partido";
    ctx.save("candidacies", c);
    if (who && who.stage === "PRE_CANDIDATO") {
      who.stage = who.office_code ? "MANDATO" : "QUADRO";
      ctx.save("persons", who);
    }
  }
  return { ok: true, message: `${id === p.id ? "Seu nome saiu" : `${who?.name ?? "O nome"} saiu`} da chapa para ${officeWord(at.office, who?.uf)}.` };
}

/**
 * Abertura da pré-campanha e véspera das convenções: as listas de vereador e deputado indicadas por
 * quem preside viram pré-candidaturas, e as cidades com nome fechado para prefeito ganham a disputa.
 */
export function registerSlate(ctx: Ctx, e: ElectionRow): void {
  for (const pick of slatePicks(ctx, e.kind)) {
    const who = ctx.person(pick.id);
    const party = ctx.t.parties.get(pick.party);
    if (!who || !party || who.party_id !== party.id || who.status !== "ACTIVE" || who.kind !== "FICTIONAL_GENERATED") continue;
    if (OFFICES[pick.office].scope === "MUNICIPIO") ensureRace(ctx, e, pick.office, pick.geo);
    const live = [...ctx.t.candidacies.values()].some((c) => c.person_id === who.id && c.election_id === e.id && ["PRE", "HOMOLOGADA"].includes(c.status));
    if (live || raceGeoFor(who, pick.office) !== pick.geo) continue;
    // nos majoritários a convenção escolhe entre os quadros; no partido de jogador, só entra quem foi indicado
    if (OFFICES[pick.office].system === "PROPORCIONAL" || isPlayerLed(ctx, party)) indicateCandidate(ctx, party, who, pick.office);
  }
}

/** Depois das convenções: quem preside fica sabendo quais nomes passaram, e as listas usadas são encerradas. */
export function settleSlate(ctx: Ctx, e: ElectionRow, picks: SlatePick[]): void {
  const byOwner = new Map<string, SlatePick[]>();
  for (const x of picks) byOwner.set(x.by, [...(byOwner.get(x.by) ?? []), x]);
  for (const [ownerId, list] of byOwner) {
    const p = ctx.person(ownerId);
    const st = p ? ctx.pstate(p.id) : undefined;
    const post = p && st ? partyPostOf(ctx.s, p, st) : null;
    if (!p || !st || !post) continue;
    const party = ctx.t.parties.get(p.party_id!)!;
    const yes: string[] = [];
    const no: string[] = [];
    for (const x of list) {
      const who = ctx.person(x.id);
      if (!who) continue;
      const mine = [...ctx.t.candidacies.values()].find((c) => c.person_id === x.id && c.election_id === e.id && c.office_code === x.office);
      const label = `${who.id === p.id ? "você" : who.name} (${officeWord(x.office, who.uf)}${x.geo === "BR" ? "" : `, ${geoName(x.geo, ctx.s)}`})`;
      if (mine?.status === "HOMOLOGADA") yes.push(label);
      else {
        const other = OFFICES[x.office].system === "MAJORITARIO" ? [...ctx.t.candidacies.values()].find((c) => c.race_id === `${e.id}:${x.office}:${x.geo}` && c.party_id === party.id && c.status === "HOMOLOGADA") : undefined;
        const reasons = checkEligibility(ctx, who, x.office, x.geo, e).reasons;
        no.push(`${label}: ${other ? `a convenção escolheu ${ctx.person(other.person_id)?.name ?? "outro nome"}` : reasons.length ? reasons[0].replace(/\.$/, "").toLowerCase() : "a convenção não incluiu o nome"}`);
      }
    }
    const flags = storyOf(st, p, ctx.date).flags;
    for (const key of Object.keys(flags)) {
      const at = parseKey(key);
      if (!at || OFFICES[at.office].election !== e.kind) continue;
      // a indicação do cargo principal do diretório segue valendo (idade mínima só na próxima, por exemplo)
      const own = at.office === indicationOffice(post.level) && (post.level !== "PRES_NACIONAL" && post.level !== "PRES_ESTADUAL" ? at.geo === homeCityOf(p) : true);
      if (!own) delete flags[key];
    }
    if (yes.length || no.length) {
      const total = yes.length + no.length;
      nudgeInternal(ctx.s, p, st, Math.max(-4, Math.min(4, yes.length * 0.8 - no.length)), { date: ctx.date, text: `Convenções de ${e.year}: ${yes.length} de ${total} indicações confirmadas` });
      ctx.notify(
        p.id,
        `Convenções do ${party.acronym}: ${yes.length} de ${total} indicações suas passaram`,
        [yes.length ? `Confirmados: ${yes.slice(0, 12).join("; ")}.` : "", no.length ? `Ficaram de fora: ${no.slice(0, 8).join("; ")}.` : ""].filter(Boolean).join(" "),
        `/jogo/partidos/${party.id}`,
      );
    }
    ctx.save("person_states", st);
  }
}

/** Cargos que o diretório indica, para o campo "Cargo" (com o que está em disputa primeiro). */
export function slateOfficeOptions(ctx: Ctx, p: PersonRow, st: PersonStateRow): Array<{ value: string; label: string }> {
  const post = partyPostOf(ctx.s, p, st);
  const next = (office: OfficeCode) =>
    [...ctx.t.elections.values()].filter((e) => e.kind === OFFICES[office].election && e.status !== "ENCERRADA" && ctx.date <= e.calendar.conventionEnd).sort((a, b) => a.year - b.year)[0];
  return slateOffices(post?.level)
    .filter((o) => OFFICES[o].election !== "MUNICIPAL" || post!.level === "PRES_NACIONAL" || hasMunicipalElections(p.uf))
    .map((o) => ({ o, year: next(o)?.year ?? 9999 }))
    .sort((a, b) => a.year - b.year || OFFICES[b.o].rank - OFFICES[a.o].rank)
    .map(({ o, year }) => ({ value: o, label: `${OFFICES[o].name}${year < 9999 ? ` (eleição de ${year})` : ""}` }));
}

/** Prazo da próxima convenção em que a chapa ainda pode mudar. */
export function slateDeadline(s: Pick<WorldState, "t" | "world">): string | null {
  const e = [...s.t.elections.values()].filter((x) => x.status !== "ENCERRADA" && s.world.game_date <= x.calendar.conventionEnd).sort((a, b) => a.year - b.year)[0];
  return e ? `Convenções de ${e.year}: ${formatDatePt(e.calendar.conventionStart)} a ${formatDatePt(e.calendar.conventionEnd)}` : null;
}

/** A pré-candidatura nasceu da indicação de quem preside um diretório? (na convenção, o apoio interno decide) */
export function backedBy(picks: SlatePick[], c: Pick<CandidacyRow, "person_id" | "office_code">): SlatePick | undefined {
  return picks.find((x) => x.id === c.person_id && x.office === c.office_code);
}
