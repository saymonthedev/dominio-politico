import { ageAt, diffDays, formatDatePt, weekday, year, type ISODate } from "./calendar";
import { geoName, ufOfGeo } from "./elections";
import { genderOf, officeTitle, type Gender } from "./gender";
import { ofState } from "./geo";
import { ideologyAffinity } from "./ideology";
import { freshName } from "./names";
import { isReal } from "./news/policy";
import { ensureState, namesInUse, spawnProceduralCadre } from "./npc";
import type { Rng } from "./rng";
import { electionKindForYear, inaugurationDate, OFFICES, termEnd, type OfficeCode } from "./ruleset";
import type { Ctx, WorldState } from "./state";
import { scheduleStory } from "./story/state";
import { WITH_VICE } from "./ticket";
import type { ElectionRow, HousePresident, MandateRow, PartyRow, PersonRow } from "./types";

/**
 * Sucessão no Executivo (relato do jogador Tiberio Lima: "o vice não assume", mundo de 2010).
 *
 * Só o impeachment e a renúncia davam posse ao vice. A condenação, a morte, a aposentadoria e a posse em
 * outro cargo deixavam a Presidência, o governo ou a prefeitura sem ninguém (ou com quem já tinha saído
 * da vida pública) até a eleição seguinte. Agora toda chapa eleita tem vice conhecido e, quando quem
 * governa sai, vale a ordem da Constituição (arts. 79 e 80): o vice; sem ele, quem preside a Câmara dos
 * Deputados; depois, quem preside o Senado. Nos estados e nas cidades: o vice e, sem ele, quem preside a
 * Assembleia ou a Câmara Municipal. Jogador que venceu a eleição da Mesa Diretora está nessa fila.
 *
 * Também acaba com o acúmulo: quem toma posse num cargo deixa o outro (o suplente ou o vice assume).
 */

/** Vice da chapa vencedora, guardado com o resultado. Sem `id`, a pessoa só entra no mundo se um dia assumir. */
export interface StoredVice {
  id: string | null;
  name: string;
  party_id: string | null;
}

export type FederalHouse = "DEP_FEDERAL" | "SENADOR";

const EXECUTIVE = new Set<string>(WITH_VICE);
/** Prefixo do mandato de quem assumiu no lugar do titular (vale até o fim do mandato original). */
const HEIR = "mvice";
/** Faltando menos que isso para o fim do mandato, ninguém é chamado: a posse do próximo já está marcada. */
const TOO_LATE = 10;

export const isExecutive = (office: string | null | undefined): boolean => !!office && EXECUTIVE.has(office);
/** Mandato de quem assumiu no lugar do titular (vice ou presidente de uma casa)? */
export const isSuccessor = (m: MandateRow): boolean => m.id.startsWith(HEIR);
const seatKey = (office: string, geo: string) => `${office}:${geo}`;

/** "a Presidência da República", "o governo do Ceará", "a prefeitura de Natal (RN)". */
export function seatPlace(office: OfficeCode, geo: string, cities?: WorldState["cities"]): string {
  if (office === "PRESIDENTE") return "a Presidência da República";
  if (office === "GOVERNADOR") return `o governo ${ofState(geo)}`;
  return `a prefeitura de ${geoName(geo, { cities })}`;
}

/** "Vice-presidente", "Vice-governadora", "Vice-prefeito(a)". */
export function viceTitle(office: OfficeCode, g: Gender | null = null): string {
  if (office === "PRESIDENTE") return "Vice-presidente";
  return `Vice-${officeTitle(office, g).toLowerCase()}`;
}

/** Período do mandato do Executivo em curso numa data. */
export function currentTerm(office: OfficeCode, date: ISODate): { year: number; start: ISODate; end: ISODate } {
  const kind = OFFICES[office].election;
  let y = year(date);
  while (electionKindForYear(y) !== kind || inaugurationDate(office, y) > date) y--;
  return { year: y, start: inaugurationDate(office, y), end: termEnd(office, y) };
}

// ------------------------------------------------------------------ vices

function vicesOf(e: ElectionRow | undefined): Record<string, StoredVice> | undefined {
  return e?.summary.vices as Record<string, StoredVice> | undefined;
}

/** Partido do vice de uma chapa fictícia: quase metade das vezes, um aliado bem próximo; senão, o mesmo. */
function vicePartyFor(ctx: Ctx, party: PartyRow, uf: string, rng: Rng): PartyRow {
  if (!rng.chance(0.45)) return party;
  const near = [...ctx.t.parties.values()]
    .filter((x) => x.status === "ATIVO" && x.id !== party.id && !x.founder_id && (x.territory[uf] ?? 0) > 0.05 && ideologyAffinity(x.ideology, party.ideology) >= 0.85)
    .sort((a, b) => (b.territory[uf] ?? 0) - (a.territory[uf] ?? 0) || a.id.localeCompare(b.id))
    .slice(0, 3);
  return near.length ? rng.pick(near) : party;
}

/**
 * Guarda o vice da chapa que venceu (prefeito, governador e presidente). O jogador escolhe o dele na
 * campanha; as outras chapas ganham um nome fictício, do mesmo partido ou de um aliado próximo.
 */
export function storeVice(ctx: Ctx, e: ElectionRow, office: OfficeCode, geo: string, partyId: string | null, ticket?: StoredVice | null): void {
  if (!EXECUTIVE.has(office)) return;
  const all = vicesOf(e) ?? {};
  const key = seatKey(office, geo);
  if (ticket) all[key] = { id: ticket.id, name: ticket.name, party_id: ticket.party_id };
  else {
    const rng = ctx.rng("vice", `${e.id}:${key}`);
    const party = partyId ? ctx.t.parties.get(partyId) : undefined;
    const uf = geo === "BR" ? "DF" : ufOfGeo(geo);
    all[key] = { id: null, name: freshName(rng, namesInUse(ctx)), party_id: party ? vicePartyFor(ctx, party, uf, rng).id : null };
  }
  e.summary.vices = all;
  ctx.save("elections", e);
}

/** O mandato em exercício num cargo do Executivo (presidente: geo "BR"). */
export function seatHolder(s: Pick<WorldState, "t">, office: OfficeCode, geo: string): MandateRow | null {
  let best: MandateRow | null = null;
  for (const m of s.t.mandates.values()) if (m.status === "ATIVO" && m.office_code === office && m.geo === geo && (!best || m.start_on > best.start_on)) best = m;
  return best;
}

/** O vice de quem está no cargo; null quando ele já assumiu, saiu da vida pública ou não há registro. */
export function viceOf(s: Pick<WorldState, "t">, m: MandateRow | null | undefined): StoredVice | null {
  if (!m || isSuccessor(m) || !m.election_id) return null;
  const v = vicesOf(s.t.elections.get(m.election_id))?.[seatKey(m.office_code, m.geo)];
  if (!v?.id) return v ?? null;
  const p = s.t.persons.get(v.id);
  return p?.status === "ACTIVE" ? { id: p.id, name: p.name, party_id: p.party_id } : null;
}

// ------------------------------------------------------- quem preside as casas

const HOUSE: Record<string, { title: (geo: string, s: Pick<WorldState, "cities">) => string }> = {
  DEP_FEDERAL: { title: () => "presidente da Câmara dos Deputados" },
  SENADOR: { title: () => "presidente do Senado" },
  DEP_ESTADUAL: { title: (geo) => (geo === "DF" ? "presidente da Câmara Legislativa do Distrito Federal" : `presidente da Assembleia Legislativa ${ofState(geo)}`) },
  VEREADOR: { title: (geo, s) => `presidente da Câmara Municipal de ${geoName(geo, s)}` },
};

/** A casa que entra na fila depois do vice: Câmara e Senado; Assembleia; Câmara Municipal. */
const LINE: Partial<Record<OfficeCode, OfficeCode[]>> = { PRESIDENTE: ["DEP_FEDERAL", "SENADOR"], GOVERNADOR: ["DEP_ESTADUAL"], PREFEITO: ["VEREADOR"] };

/** O dia em que começou o biênio que termina numa data. */
const bienioStart = (until: ISODate): ISODate => `${year(until) - 2}${until.slice(4)}`;

/** Jogador que preside a casa agora (venceu a eleição da Mesa Diretora: story/catalog/mesa.ts). */
function presidingPlayer(s: Pick<WorldState, "t" | "world">, casa: OfficeCode, geo: string): { p: PersonRow; until: ISODate } | null {
  let best: { p: PersonRow; until: ISODate } | null = null;
  for (const p of s.t.persons.values()) {
    if (p.kind !== "PLAYER" || p.status !== "ACTIVE" || p.office_code !== casa) continue;
    if (OFFICES[casa].level !== "FEDERAL" && p.office_geo !== geo) continue;
    const v = s.t.person_states.get(p.id)?.story?.flags?.mesa_pres;
    if (typeof v !== "string") continue;
    const [where, until] = v.split("|");
    if (where !== casa || until <= s.world.game_date || bienioStart(until) > s.world.game_date) continue;
    if (!best || p.reputation > best.p.reputation || (p.reputation === best.p.reputation && p.id < best.p.id)) best = { p, until };
  }
  return best;
}

/** Quem preside a casa: o jogador que venceu a eleição da Mesa ou, no Congresso, quem a casa escolheu. */
export function housePresident(s: Pick<WorldState, "t" | "world">, casa: OfficeCode, geo = "BR"): HousePresident | null {
  const mine = presidingPlayer(s, casa, geo);
  if (mine) return { id: mine.p.id, name: mine.p.name, party_id: mine.p.party_id, since: bienioStart(mine.until), until: mine.until };
  const kept = casa === "DEP_FEDERAL" || casa === "SENADOR" ? s.world.gov.mesas?.[casa] : undefined;
  const p = kept ? s.t.persons.get(kept.id) : undefined;
  if (!kept || !p || p.status !== "ACTIVE" || p.office_code !== casa || kept.until <= s.world.game_date) return null;
  return { ...kept, name: p.name, party_id: p.party_id };
}

/** A próxima eleição da Mesa do Congresso depois de uma data (1º de fevereiro dos anos ímpares). */
function nextMesa(date: ISODate): ISODate {
  let y = year(date);
  if (y % 2 === 0) y++;
  return `${y}-02-01` > date ? `${y}-02-01` : `${y + 2}-02-01`;
}

/**
 * Câmara e Senado escolhem quem os preside em 1º de fevereiro dos anos ímpares, para dois anos; se quem
 * presidia deixa a casa, ela escolhe outro na mesma semana. Só personagens fictícios (pessoa real não
 * age no jogo). Se um jogador disputou a Mesa, vale o resultado dele: a casa espera a votação e, na
 * derrota ou no apoio, fica quem ele enfrentou ou apoiou.
 */
export function electHousePresidents(ctx: Ctx): void {
  // até a primeira eleição da Mesa neste mundo, quem preside as casas é a pessoa real daquela época
  if (ctx.date < nextMesa(ctx.world.start_game_date)) return;
  for (const casa of ["DEP_FEDERAL", "SENADOR"] as const) {
    if (housePresident(ctx.s, casa)) continue;
    const pool = new Map<string, PersonRow>();
    let waiting = false;
    let named: string | null = null;
    for (const p of ctx.t.persons.values()) {
      if (p.status !== "ACTIVE" || p.office_code !== casa) continue;
      if (p.kind === "FICTIONAL_GENERATED") pool.set(p.id, p);
      if (p.kind !== "PLAYER") continue;
      const st = ctx.pstate(p.id);
      // a votação deste jogador ainda não aconteceu no dia dele: a casa espera, por até 45 dias
      if ([...(st?.story?.pending ?? []), ...(st?.story?.queue ?? [])].some((q) => (q.def === "mesa_articulacao" || q.def === "mesa_votacao") && q.data.casa === casa && typeof q.data.d === "string" && q.data.d <= ctx.date && diffDays(ctx.date, q.data.d) < 45)) waiting = true;
      const v = st?.story?.flags?.mesa_eleito;
      if (typeof v !== "string") continue;
      const [where, until, id] = v.split("|");
      if (where === casa && until > ctx.date && bienioStart(until) <= ctx.date) named ??= id;
    }
    if (waiting || !pool.size) continue;
    const seats = casa === "DEP_FEDERAL" ? "camara" : "senado";
    const rng = ctx.rng("mesa", casa);
    const chosen =
      (named ? pool.get(named) : undefined) ??
      [...pool.values()]
        .map((p) => {
          const party = p.party_id ? ctx.t.parties.get(p.party_id) : undefined;
          return { p, score: (party?.seats[seats] ?? 0) * (casa === "DEP_FEDERAL" ? 0.4 : 2) + p.reputation + ((party?.gov_alignment ?? 0) > 0 ? 6 : 0) + rng.range(0, 25) };
        })
        .sort((a, b) => b.score - a.score || a.p.id.localeCompare(b.p.id))[0].p;
    const until = nextMesa(ctx.date);
    ctx.world.gov.mesas = { ...ctx.world.gov.mesas, [casa]: { id: chosen.id, name: chosen.name, party_id: chosen.party_id, since: ctx.date, until } };
    ctx.saveWorld();
    const party = chosen.party_id ? ctx.t.parties.get(chosen.party_id) : undefined;
    ctx.publish("HOUSE_PRESIDENT", {
      facts: {
        name: chosen.name,
        party: party?.acronym ?? "sem partido",
        theHouse: casa === "DEP_FEDERAL" ? "a Câmara dos Deputados" : "o Senado",
        ofHouse: casa === "DEP_FEDERAL" ? "da Câmara" : "do Senado",
        place: casa === "DEP_FEDERAL" ? "logo depois do vice" : "depois do vice e de quem preside a Câmara",
        endDate: formatDatePt(until),
      },
      personIds: [chosen.id],
      geography: "BR",
    });
  }
}

// ------------------------------------------------------------------- posse de quem assume

/** Põe a pessoa na Presidência: base e oposição se ajustam ao partido dela. */
export function setPresident(ctx: Ctx, p: PersonRow, approval: number): void {
  const gov = ctx.world.gov;
  gov.president_id = p.id;
  const party = p.party_id ? ctx.t.parties.get(p.party_id) : undefined;
  if (party) {
    for (const other of ctx.t.parties.values()) {
      const aff = ideologyAffinity(other.ideology, party.ideology);
      other.gov_alignment = other.id === party.id || aff > 0.82 ? 1 : aff < 0.62 ? -1 : 0;
      ctx.save("parties", other);
    }
    gov.base_party_ids = [...ctx.t.parties.values()].filter((x) => x.gov_alignment === 1).map((x) => x.id);
  }
  gov.approval = approval;
  ctx.saveWorld();
}

function activeMandates(ctx: Ctx, personId: string): MandateRow[] {
  const out: MandateRow[] = [];
  for (const m of ctx.t.mandates.values()) if (m.person_id === personId && m.status === "ATIVO") out.push(m);
  return out;
}

/** Pode assumir agora? Ativo, solto, elegível, com a idade do cargo e sem cargo igual ou maior. */
function canAssume(ctx: Ctx, p: PersonRow | undefined, office: OfficeCode): p is PersonRow {
  if (!p || p.status !== "ACTIVE" || isReal(p.kind) || ageAt(p.birth_year, ctx.date) < OFFICES[office].minAge) return false;
  const st = ctx.pstate(p.id);
  if ((st?.jailed_until && st.jailed_until > ctx.date) || (st?.ineligible_until && st.ineligible_until > ctx.date)) return false;
  return !activeMandates(ctx, p.id).some((m) => OFFICES[m.office_code].rank >= OFFICES[office].rank);
}

/** Partido de quem entra no mundo para assumir: o pedido, se existir; senão, o mais forte do lugar. */
function partyOrStrongest(ctx: Ctx, id: string | null | undefined, uf: string): PartyRow {
  const p = id ? ctx.t.parties.get(id) : undefined;
  if (p?.status === "ATIVO") return p;
  return [...ctx.t.parties.values()].filter((x) => x.status === "ATIVO").sort((a, b) => (b.territory[uf] ?? 0) - (a.territory[uf] ?? 0) || a.id.localeCompare(b.id))[0];
}

function spawnHeir(ctx: Ctx, office: OfficeCode, geo: string, partyId: string | null | undefined, roleLabel: string, name?: string): PersonRow {
  const uf = geo === "BR" ? "DF" : ufOfGeo(geo);
  const party = partyOrStrongest(ctx, partyId, uf);
  const p = spawnProceduralCadre(ctx, {
    partyId: party.id,
    uf,
    municipality: office === "PREFEITO" ? geo : undefined,
    ideology: party.ideology,
    roleLabel,
    ageRange: [Math.max(OFFICES[office].minAge + 2, 38), 66],
    reputation: 45,
    tier: office === "PRESIDENTE" ? 1 : 2,
    name,
  });
  const st = ctx.pstate(p.id);
  if (st) {
    st.reach[uf] = Math.max(st.reach[uf] ?? 0, office === "PREFEITO" ? 0.2 : 0.35);
    ctx.save("person_states", st);
  }
  return p;
}

/** Quem deixou o cargo e por quê, para os textos. */
export interface Leaving {
  /** "após a renúncia de Fulano" (sem o nome, "com o cargo vago") */
  why: string;
  /** quem saiu, se ainda está na memória do mundo */
  person?: PersonRow | null;
  /** sem notícia (conserto de cargos vagos de antes desta versão) */
  quiet?: boolean;
}

interface Vacancy {
  office: OfficeCode;
  geo: string;
  end: ISODate;
  election_id: string | null;
  /** o último mandato da cadeira: se já era de quem tinha assumido, não há mais vice */
  previous: MandateRow | null;
}

/** O próximo da fila para o cargo vago. */
function nextInLine(ctx: Ctx, v: Vacancy, leaving: Leaving): { p: PersonRow; role: string } {
  const { office, geo } = v;
  const party = leaving.person?.party_id ?? null;
  // 1) o vice da chapa
  if (!v.previous || !isSuccessor(v.previous)) {
    const stored = v.election_id ? vicesOf(ctx.t.elections.get(v.election_id))?.[seatKey(office, geo)] : undefined;
    if (stored?.id) {
      const p = ctx.person(stored.id);
      if (canAssume(ctx, p, office)) return { p, role: viceTitle(office, genderOf(p)) };
    } else {
      const title = viceTitle(office).toLowerCase();
      const of = leaving.person && !isReal(leaving.person.kind) ? ` de ${leaving.person.name}` : "";
      const p = spawnHeir(ctx, office, geo, stored?.party_id ?? party, `${title} que assumiu o cargo${of}`, stored?.name);
      return { p, role: viceTitle(office, genderOf(p)) };
    }
  }
  // 2) quem preside as casas do Legislativo, na ordem da Constituição
  for (const casa of LINE[office] ?? []) {
    const pres = housePresident(ctx.s, casa, geo);
    const p = pres ? ctx.person(pres.id) : undefined;
    if (canAssume(ctx, p, office)) return { p, role: cap(HOUSE[casa].title(geo, ctx.s)) };
  }
  // 3) sem jogador nem nome conhecido na presidência da casa: ela escolhe na hora
  const casa = (LINE[office] ?? ["DEP_FEDERAL"])[0];
  const title = HOUSE[casa].title(geo, ctx.s);
  return { p: spawnHeir(ctx, office, geo, party, `${title} que assumiu o cargo`), role: cap(title) };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const uncap = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Quem assumiu e o que era antes, para os textos ("vice-prefeita", "presidente da Câmara dos Deputados"). */
export interface Heir {
  person: PersonRow;
  role: string;
}

/** Preenche um cargo do Executivo que ficou vago. null: falta pouco para a próxima posse. */
function fillSeat(ctx: Ctx, v: Vacancy, leaving: Leaving): Heir | null {
  if (diffDays(v.end, ctx.date) <= TOO_LATE) return null;
  const { p, role } = nextInLine(ctx, v, leaving);
  // quem assume deixa o que tinha (a cadeira no Legislativo fica para o suplente)
  const left = leaveOtherMandates(ctx, p, null, `depois que ${p.name} assumiu ${seatPlace(v.office, v.geo, ctx.s.cities)}`);
  ctx.save("mandates", {
    id: ctx.id(HEIR, p.id),
    world_id: ctx.world.id,
    person_id: p.id,
    office_code: v.office,
    geo: v.geo,
    start_on: ctx.date,
    end_on: v.end,
    status: "ATIVO",
    election_id: v.election_id,
    approval: 40,
  });
  p.office_code = v.office;
  p.office_geo = v.geo;
  if (p.stage !== "CANDIDATO" && p.stage !== "PRE_CANDIDATO") p.stage = "MANDATO";
  ctx.save("persons", p);
  if (v.office === "PRESIDENTE") setPresident(ctx, p, 40);
  const place = seatPlace(v.office, v.geo, ctx.s.cities);
  const until = formatDatePt(v.end);
  if (p.kind === "PLAYER") {
    const before = left.length ? ` Para assumir, você deixou o mandato de ${officeTitle(left[0].office_code, genderOf(p)).toLowerCase()}.` : "";
    ctx.notify(p.id, `Você assumiu ${place}!`, `${cap(leaving.why)}, o cargo ficou vago e você era quem vinha na fila: ${uncap(role)}. O mandato vai até ${until}.${before}`, "/jogo/governo");
  }
  if (!leaving.quiet || v.office === "PRESIDENTE" || p.kind === "PLAYER") {
    const party = p.party_id ? ctx.t.parties.get(p.party_id) : undefined;
    ctx.publish("SUCCESSION", {
      facts: { name: p.name, role, place, party: party?.acronym ?? "sem partido", why: cap(leaving.why), endDate: until },
      personIds: [p.id, ...(leaving.person ? [leaving.person.id] : [])],
      geography: ufOfGeo(v.geo),
      importance: v.office === "PRESIDENTE" ? 3 : v.office === "GOVERNADOR" ? 2 : 1,
    });
  }
  return { person: p, role: uncap(role) };
}

// --------------------------------------------------------------------- saída do cargo

/** Encerra um mandato hoje e tira o cargo do registro da pessoa. */
function closeMandate(ctx: Ctx, m: MandateRow, p: PersonRow | undefined): void {
  m.status = "ENCERRADO";
  if (m.end_on > ctx.date) m.end_on = ctx.date;
  ctx.save("mandates", m);
  if (!p || p.office_code !== m.office_code || p.office_geo !== m.geo) return;
  p.office_code = null;
  p.office_geo = null;
  if (p.stage === "MANDATO") p.stage = p.party_id ? "QUADRO" : "CIDADAO";
  ctx.save("persons", p);
}

/**
 * Quem governa sai antes do fim (impeachment, renúncia, cassação, morte, aposentadoria ou posse em outro
 * cargo) e o próximo da fila assume até o fim do mandato. Devolve quem assumiu.
 */
export function leaveExecutive(ctx: Ctx, m: MandateRow, leaving: Leaving): Heir | null {
  const end = m.end_on;
  closeMandate(ctx, m, leaving.person ?? ctx.person(m.person_id));
  return fillSeat(ctx, { office: m.office_code, geo: m.geo, end, election_id: m.election_id, previous: m }, leaving);
}

/**
 * Fecha os outros mandatos de quem tomou posse num cargo (ninguém acumula). No Executivo, o vice assume;
 * no Legislativo, o suplente entra na próxima chamada (vacancies.ts). Devolve os que foram fechados.
 */
export function leaveOtherMandates(ctx: Ctx, p: PersonRow, keep: MandateRow | null, why: string, opts: { quiet?: boolean } = {}): MandateRow[] {
  const left = activeMandates(ctx, p.id).filter((m) => m.id !== keep?.id);
  for (const m of left) {
    if (EXECUTIVE.has(m.office_code)) leaveExecutive(ctx, m, { why, person: p, quiet: opts.quiet });
    else closeMandate(ctx, m, p);
  }
  return left;
}

/** Encerra tudo o que a pessoa tinha (eleita ou em exercício): morte, aposentadoria ou cassação. */
export function leavePublicLife(ctx: Ctx, p: PersonRow, why: string): void {
  for (const m of [...ctx.t.mandates.values()]) {
    if (m.person_id !== p.id || (m.status !== "ATIVO" && m.status !== "FUTURO")) continue;
    // eleito que não chega a tomar posse: o vice assume no dia dela (mendExecutive)
    if (m.status === "ATIVO" && EXECUTIVE.has(m.office_code)) leaveExecutive(ctx, m, { why, person: p });
    else closeMandate(ctx, m, p);
  }
}

/** Dias em que a sucessão confere os cargos: toda segunda e nas posses de janeiro e fevereiro. */
export function isSuccessionDay(date: ISODate): boolean {
  return weekday(date) === 1 || ["01-01", "01-05", "01-06", "02-01"].includes(date.slice(5));
}

/**
 * Confere os cargos: nenhum do Executivo fica vago (ou com quem já saiu da vida pública) e ninguém fica
 * com dois mandatos. Conserta os mundos que ficaram assim antes desta versão e dá posse ao vice de quem
 * foi eleito e caiu antes da posse.
 */
export function mendExecutive(ctx: Ctx): void {
  const date = ctx.date;
  const seats = new Map<string, MandateRow[]>();
  for (const m of ctx.t.mandates.values()) {
    // quem assumiu no dia de um jogador que está à frente do mundo já é o titular, mesmo com a posse "no futuro"
    if (!EXECUTIVE.has(m.office_code) || (m.start_on > date && m.status !== "ATIVO")) continue;
    const key = seatKey(m.office_code, m.geo);
    const list = seats.get(key);
    if (list) list.push(m);
    else seats.set(key, [m]);
  }
  for (const list of [...seats.values()].sort((a, b) => OFFICES[b[0].office_code].rank - OFFICES[a[0].office_code].rank || a[0].geo.localeCompare(b[0].geo))) {
    const { office_code: office, geo } = list[0];
    let holder: MandateRow | null = null;
    for (const m of list) {
      if (m.status !== "ATIVO") continue;
      if (ctx.person(m.person_id)?.status === "ACTIVE") holder = m;
      else {
        // quem governava saiu da vida pública e o mandato ficou aberto
        const heir = leaveExecutive(ctx, m, { why: "com a saída do titular da vida pública", person: ctx.person(m.person_id), quiet: office !== "PRESIDENTE" });
        if (heir) holder = seatHolder(ctx.s, office, geo);
      }
    }
    if (holder) continue;
    // cargo vago: só numa cadeira que este mundo já elegeu (o ponto de partida real não muda) e no mandato em curso
    const term = currentTerm(office, date);
    const last = list.filter((m) => m.election_id && m.start_on >= term.start && m.start_on < term.end).sort((a, b) => a.start_on.localeCompare(b.start_on) || Number(isSuccessor(a)) - Number(isSuccessor(b))).pop();
    if (!last) continue;
    const gone = ctx.person(last.person_id);
    // eleito que caiu antes da posse: o mandato foi encerrado sem ter começado
    const why = last.end_on <= last.start_on ? `sem a posse de ${gone?.name ?? "quem venceu a eleição"}` : "com o cargo vago";
    fillSeat(ctx, { office, geo, end: term.end, election_id: last.election_id, previous: last }, { why, person: gone, quiet: date !== term.start && office !== "PRESIDENTE" });
  }
  mendDoubles(ctx);
  nameVices(ctx);
}

/** Dois mandatos ao mesmo tempo, ou o cargo do registro diferente do mandato em exercício. */
function mendDoubles(ctx: Ctx): void {
  const live = new Map<string, MandateRow[]>();
  for (const m of ctx.t.mandates.values()) {
    if (m.status !== "ATIVO") continue;
    const list = live.get(m.person_id);
    if (list) list.push(m);
    else live.set(m.person_id, [m]);
  }
  for (const p of [...ctx.t.persons.values()]) {
    if (p.status !== "ACTIVE") continue;
    const list = live.get(p.id);
    if (!list) {
      // o mandato acabou e o cargo ficou no registro
      if (!p.office_code) continue;
      p.office_code = null;
      p.office_geo = null;
      if (p.stage === "MANDATO") p.stage = p.party_id ? "QUADRO" : "CIDADAO";
      ctx.save("persons", p);
      continue;
    }
    const top = [...list].sort((a, b) => OFFICES[b.office_code].rank - OFFICES[a.office_code].rank || b.start_on.localeCompare(a.start_on))[0];
    if (list.length > 1) {
      const newest = [...list].sort((a, b) => b.start_on.localeCompare(a.start_on) || OFFICES[b.office_code].rank - OFFICES[a.office_code].rank)[0];
      if (p.kind === "PLAYER" && newest.id !== top.id) {
        // jogador eleito para um cargo menor que o de agora: quem escolhe com qual fica é ele
        askWhichMandate(ctx, p, newest, top);
        continue;
      }
      leaveOtherMandates(ctx, p, top, `depois que ${p.name} tomou posse em outro cargo`, { quiet: true });
    }
    if (p.office_code !== top.office_code || p.office_geo !== top.geo) {
      p.office_code = top.office_code;
      p.office_geo = top.geo;
      if (p.stage !== "CANDIDATO" && p.stage !== "PRE_CANDIDATO") p.stage = "MANDATO";
      ctx.save("persons", p);
    }
  }
}

/** Eleito para um cargo menor que o atual: a decisão chega como acontecimento (story/catalog/posse.ts). */
export function askWhichMandate(ctx: Ctx, p: PersonRow, next: MandateRow, now: MandateRow): void {
  const st = ensureState(ctx, p);
  if (st.story?.pending.some((e) => e.def === "posse_dois_mandatos")) return;
  scheduleStory(st, "posse_dois_mandatos", ctx.date, { novo: next.id, atual: now.id });
  ctx.save("person_states", st);
}

/** Quem governa sem vice registrado (eleições de antes desta versão) ganha um. Os do ponto de partida real, não. */
function nameVices(ctx: Ctx): void {
  // a eleição de dois mandatos atrás não precisa mais dos vices (o resultado fica; a lista só ocuparia espaço)
  for (const e of ctx.t.elections.values()) {
    if (!e.summary.vices || termEnd(e.kind === "GERAL" ? "GOVERNADOR" : "PREFEITO", e.year) > ctx.date) continue;
    delete e.summary.vices;
    ctx.save("elections", e);
  }
  const start = `e${year(ctx.world.start_game_date)}`;
  for (const m of ctx.t.mandates.values()) {
    if (m.status !== "ATIVO" || !EXECUTIVE.has(m.office_code) || isSuccessor(m) || !m.election_id || m.election_id === start) continue;
    const e = ctx.t.elections.get(m.election_id);
    if (!e || vicesOf(e)?.[seatKey(m.office_code, m.geo)]) continue;
    storeVice(ctx, e, m.office_code, m.geo, ctx.person(m.person_id)?.party_id ?? null);
  }
}

// ------------------------------------------------------------------------- para a tela

/**
 * Quem ocupava a linha de sucessão no ponto de partida de cada mundo (fatos públicos): o vice em exercício,
 * o vice eleito naquele ano e quem presidia a Câmara e o Senado. Só aparecem na tela, e só enquanto valem:
 * até a posse seguinte e até a primeira eleição da Mesa do mundo. Pessoa real não assume nada no jogo.
 */
const START_LINE: Record<number, { vice: [string, string] | null; elected: [string, string]; camara: [string, string]; senado: [string, string] }> = {
  2002: { vice: ["Marco Maciel", "PFL"], elected: ["José Alencar", "PL"], camara: ["Aécio Neves", "PSDB"], senado: ["Ramez Tebet", "PMDB"] },
  2006: { vice: ["José Alencar", "PRB"], elected: ["José Alencar", "PRB"], camara: ["Aldo Rebelo", "PCdoB"], senado: ["Renan Calheiros", "PMDB"] },
  2010: { vice: ["José Alencar", "PRB"], elected: ["Michel Temer", "PMDB"], camara: ["Michel Temer", "PMDB"], senado: ["José Sarney", "PMDB"] },
  2014: { vice: ["Michel Temer", "PMDB"], elected: ["Michel Temer", "PMDB"], camara: ["Henrique Eduardo Alves", "PMDB"], senado: ["Renan Calheiros", "PMDB"] },
  // em 2018 não havia vice: Michel Temer era o vice de 2014 e assumiu a Presidência em 2016
  2018: { vice: null, elected: ["Hamilton Mourão", "PRTB"], camara: ["Rodrigo Maia", "DEM"], senado: ["Eunício Oliveira", "MDB"] },
  2022: { vice: ["Hamilton Mourão", "Republicanos"], elected: ["Geraldo Alckmin", "PSB"], camara: ["Arthur Lira", "PP"], senado: ["Rodrigo Pacheco", "PSD"] },
  2026: { vice: ["Geraldo Alckmin", "PSB"], elected: ["Geraldo Alckmin", "PSB"], camara: ["Hugo Motta", "Republicanos"], senado: ["Davi Alcolumbre", "União"] },
};

export interface LineItem {
  role: string;
  name: string | null;
  /** sigla do partido */
  party: string | null;
  /** personagem do mundo (para o link); null para quem só existe como nome ou como fato histórico */
  person_id: string | null;
}

/** A linha de sucessão da Presidência hoje: vice, presidente da Câmara e presidente do Senado. */
export function presidentialLine(s: WorldState): LineItem[] {
  const m = seatHolder(s, "PRESIDENTE", "BR");
  const holder = m ? s.t.persons.get(m.person_id) : undefined;
  const startYear = year(s.world.start_game_date);
  // nos mundos fictícios (e depois que um personagem assume), nenhum nome real aparece
  const facts = holder && isReal(holder.kind) && m && !isSuccessor(m) ? START_LINE[startYear] : undefined;
  const fact = (f: [string, string] | null | undefined) => (f ? { name: f[0], party: f[1], person_id: null } : null);
  const known = (x: { id: string | null; name: string; party_id: string | null } | null) => (x ? { name: x.name, party: (x.party_id && s.t.parties.get(x.party_id)?.acronym) || null, person_id: x.id } : null);
  const none = { name: null, party: null, person_id: null };
  const beforeMesa = s.world.game_date < nextMesa(s.world.start_game_date);
  const vice = known(viceOf(s, m)) ?? fact(m?.election_id === `e${startYear}` ? facts?.elected : m && !m.election_id ? facts?.vice : null);
  return [
    { role: "Vice-presidente", ...(vice ?? none) },
    { role: "Presidente da Câmara", ...(known(housePresident(s, "DEP_FEDERAL")) ?? (beforeMesa ? fact(facts?.camara) : null) ?? none) },
    { role: "Presidente do Senado", ...(known(housePresident(s, "SENADOR")) ?? (beforeMesa ? fact(facts?.senado) : null) ?? none) },
  ];
}
