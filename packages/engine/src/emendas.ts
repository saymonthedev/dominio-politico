import type { ActionDef, ActionResult } from "./actions";
import { nudgeRelationship, relationshipScore } from "./affiliation";
import { bumpApproval } from "./approval";
import { addDays, formatDatePt, type ISODate } from "./calendar";
import { cityName } from "./cities";
import { worldPriceLevel } from "./finance";
import { genderOf, officeTitle } from "./gender";
import { ufOfMunicipality } from "./geo";
import { ideologyAffinity } from "./ideology";
import { BUDGET_AREAS, fmtBudget, receiveEarmark, type BudgetArea } from "./orcamento";
import { chamberSeats, executiveMandate } from "./plenario";
import type { OfficeCode } from "./ruleset";
import type { Ctx } from "./state";
import { scheduleStory, storyOf } from "./story/state";
import { canAct } from "./story/world";
import type { PartyRow, PersonRow, PersonStateRow } from "./types";
import { addBase } from "./votacao";

/**
 * Emendas parlamentares. Quem tem mandato no Legislativo destina uma cota por ano (sugestão do jogador
 * Rian Andrade) e quem governa a cidade pode pedir (sugestão do jogador Pietro Brasil): a deputados e
 * senadores do estado que sejam jogadores ou personagens fictícios, ou à bancada de um partido, como
 * instituição. Pessoas reais nunca recebem nem respondem a pedidos: para elas, vale a bancada.
 */

/** Emendas por ano de cada mandato parlamentar. */
export const EMENDA_COTA: Partial<Record<OfficeCode, number>> = { DEP_FEDERAL: 8, SENADOR: 8, DEP_ESTADUAL: 6, VEREADOR: 4 };
export const emendaKey = (date: ISODate) => `emendas_${date.slice(0, 4)}`;

/** Tamanho médio de uma emenda (R$ de 2026) de cada mandato ou bancada. */
const VALUE: Record<string, number> = { VEREADOR: 150_000, DEP_ESTADUAL: 600_000, DEP_FEDERAL: 2_000_000, SENADOR: 2_500_000, CAMARA: 3_000_000, ASSEMBLEIA: 1_000_000 };

export interface AmendmentAsk {
  id: string;
  on: ISODate;
  /** a quem foi pedido: id da pessoa ou "bancada:<CAMARA|ASSEMBLEIA>:<partido>" */
  to: string;
  toName: string;
  area: BudgetArea;
  status: "ABERTO" | "ACEITO" | "NEGADO" | "EXPIRADO";
  /** prazo para a resposta */
  until: ISODate;
  value?: number;
  done?: ISODate;
}

export interface AmendmentTarget {
  id: string;
  name: string;
  kind: "JOGADOR" | "FICTICIO" | "BANCADA";
  /** chave do valor (cargo ou bancada) */
  level: string;
  party: PartyRow | null;
  label: string;
}

const LEGIS: ReadonlySet<string> = new Set(["DEP_FEDERAL", "SENADOR", "DEP_ESTADUAL"]);
const MAX_OPEN = 3;
const WAIT_DAYS = 60;

/** Proximidade entre o partido de quem governa a cidade e o de quem recebe o pedido (0 a 1). */
function closeness(mine: PartyRow | undefined, theirs: PartyRow | null): number {
  if (!mine || !theirs) return 0.3;
  return mine.id === theirs.id ? 1 : Math.max(0, Math.min(0.9, (ideologyAffinity(mine.ideology, theirs.ideology) - 0.55) / 0.42));
}

/** A quem o prefeito pode pedir: parlamentares do estado (jogadores e fictícios) e as bancadas dos partidos. */
export function amendmentTargets(ctx: Ctx, p: PersonRow): AmendmentTarget[] {
  const m = executiveMandate(ctx, p.id);
  if (!m || m.office_code !== "PREFEITO") return [];
  const uf = ufOfMunicipality(m.geo);
  const mine = p.party_id ? ctx.t.parties.get(p.party_id) : undefined;
  const people: AmendmentTarget[] = [];
  for (const x of ctx.t.persons.values()) {
    if (x.id === p.id || x.status !== "ACTIVE" || !x.office_code || !LEGIS.has(x.office_code) || x.uf !== uf) continue;
    const player = x.kind === "PLAYER";
    if (!player && !canAct(x)) continue;
    const party = (x.party_id && ctx.t.parties.get(x.party_id)) || null;
    people.push({ id: x.id, name: x.name, kind: player ? "JOGADOR" : "FICTICIO", level: x.office_code, party, label: `${x.name}: ${officeTitle(x.office_code, genderOf(x)).toLowerCase()}${party ? ` · ${party.acronym}` : ""}${player ? " · jogador" : ""}` });
  }
  const close = (t: AmendmentTarget) => closeness(mine, t.party) + Math.max(-1, Math.min(1, relationshipScore(ctx, p.id, t.id) / 80)) + (t.kind === "JOGADOR" ? 3 : 0);
  people.sort((a, b) => close(b) - close(a) || a.name.localeCompare(b.name));
  const benches: AmendmentTarget[] = [];
  const bench = (party: PartyRow, level: "CAMARA" | "ASSEMBLEIA", seats: number) => {
    const name = `do ${party.acronym} na ${level === "CAMARA" ? "Câmara dos Deputados" : "Assembleia"}`;
    benches.push({ id: `bancada:${level}:${party.id}`, name: `a bancada ${name}`, kind: "BANCADA", level, party, label: `Bancada ${name} (${seats} ${seats === 1 ? "cadeira" : "cadeiras"})` });
  };
  for (const { party, seats } of [...chamberSeats(ctx, `ASSEMBLEIA:${uf}`)].sort((a, b) => b.seats - a.seats || a.party.acronym.localeCompare(b.party.acronym)).slice(0, 7)) bench(party, "ASSEMBLEIA", seats);
  for (const party of [...ctx.t.parties.values()].filter((x) => x.status === "ATIVO" && (x.seats.camara ?? 0) > 0 && (x.territory[uf] ?? 0) >= 0.03).sort((a, b) => (b.territory[uf] ?? 0) - (a.territory[uf] ?? 0) || a.acronym.localeCompare(b.acronym)).slice(0, 7)) bench(party, "CAMARA", party.seats.camara ?? 0);
  return [...people.slice(0, 40), ...benches];
}

/** Chance de o pedido sair (0 a 1), para a conta e para a tela. */
export function amendmentOdds(ctx: Ctx, p: PersonRow, st: PersonStateRow, t: AmendmentTarget): number {
  const mine = p.party_id ? ctx.t.parties.get(p.party_id) : undefined;
  const lately = (st.story?.emendas_pedidas ?? []).some((x) => x.to === t.id && x.status === "ACEITO" && x.on > addDays(ctx.date, -365));
  const personal = t.kind === "BANCADA" ? -0.05 : relationshipScore(ctx, p.id, t.id) / 180;
  return Math.max(0.08, Math.min(0.92, 0.12 + closeness(mine, t.party) * 0.42 + personal + p.reputation / 420 + st.political_capital / 900 - (lately ? 0.3 : 0)));
}

/** Pedido que o jogador ainda não respondeu (parlamentar jogador): quem pediu, a cidade e a área. */
export interface AskForMe {
  ask: AmendmentAsk;
  mayor: PersonRow;
  city: string;
  cityName: string;
}

/** Pedidos de emenda à espera da resposta deste jogador. */
export function asksFor(ctx: Ctx, p: PersonRow): AskForMe[] {
  if (!p.office_code || !LEGIS.has(p.office_code)) return [];
  const out: AskForMe[] = [];
  for (const mayor of ctx.t.persons.values()) {
    if (mayor.kind !== "PLAYER" || mayor.status !== "ACTIVE" || mayor.id === p.id) continue;
    for (const ask of ctx.pstate(mayor.id)?.story?.emendas_pedidas ?? []) {
      if (ask.status !== "ABERTO" || ask.to !== p.id || ask.until < ctx.date) continue;
      const m = executiveMandate(ctx, mayor.id);
      if (m?.office_code === "PREFEITO") out.push({ ask, mayor, city: m.geo, cityName: cityName(ctx.s, m.geo) ?? "sua cidade" });
    }
  }
  return out.sort((a, b) => a.ask.until.localeCompare(b.ask.until));
}

/** Valor sorteado de uma emenda, no nível de preços do dia. */
export function amendmentValue(ctx: Ctx, level: string, key: string): number {
  const v = (VALUE[level] ?? VALUE.DEP_ESTADUAL) * worldPriceLevel(ctx.world) * ctx.rng("emenda-valor", key).range(0.6, 1.4);
  const step = v >= 1_000_000 ? 50_000 : 10_000;
  return Math.max(10_000, Math.round(v / step) * step);
}

/** "a Fulana de Tal", "à bancada do X na Assembleia". */
const toWho = (t: Pick<AmendmentTarget, "kind" | "name">) => (t.kind === "BANCADA" ? t.name.replace(/^a /, "à ") : `a ${t.name}`);

const askOf = (st: PersonStateRow, id: string) => (st.story?.emendas_pedidas ?? []).find((x) => x.id === id);

/** O dinheiro chega: soma no orçamento da cidade, na área pedida, e o pedido fica registrado. */
export function creditAsk(ctx: Ctx, mayor: PersonRow, st: PersonStateRow, id: string, value: number, approve?: (delta: number, cause: string) => void): AmendmentAsk | null {
  const ask = askOf(st, id);
  if (!ask) return null;
  ask.status = "ACEITO";
  ask.value = value;
  ask.done = ctx.date;
  receiveEarmark(ctx, mayor, st, ask.area, value, `Emenda de ${fmtBudget(value)} para ${BUDGET_AREAS[ask.area].label.toLowerCase()}`, approve);
  return ask;
}

export function denyAsk(ctx: Ctx, st: PersonStateRow, id: string): AmendmentAsk | null {
  const ask = askOf(st, id);
  if (!ask) return null;
  ask.status = "NEGADO";
  ask.done = ctx.date;
  ctx.save("person_states", st);
  return ask;
}

/** Quem governa a cidade, se for um jogador (para o dinheiro cair no orçamento dele). */
function playerMayor(ctx: Ctx, city: string): { person: PersonRow; st: PersonStateRow } | null {
  for (const m of ctx.t.mandates.values()) {
    if (m.status !== "ATIVO" || m.office_code !== "PREFEITO" || m.geo !== city) continue;
    const person = ctx.person(m.person_id);
    const st = person?.kind === "PLAYER" && person.status === "ACTIVE" ? ctx.pstate(person.id) : undefined;
    if (person && st) return { person, st };
  }
  return null;
}

/**
 * Uma emenda sai do gabinete do jogador para uma cidade: gasta uma da cota do ano e 5 de capital político,
 * deixa base na cidade, rende aprovação e nome, e a prefeitura agradece. Se quem governa a cidade é um
 * jogador, o dinheiro cai no orçamento dele.
 */
export function grantAmendment(ctx: Ctx, p: PersonRow, st: PersonStateRow, city: string, f: number, asked?: AskForMe): { used: number; quota: number; name: string; value: number } {
  const quota = EMENDA_COTA[p.office_code!]!;
  const story = storyOf(st, p, ctx.date);
  const used = Number(story.flags[emendaKey(ctx.date)] ?? 0) + 1;
  story.flags[emendaKey(ctx.date)] = used;
  st.political_capital = Math.max(0, st.political_capital - 5);
  st.reach[p.uf] = Math.min(0.98, (st.reach[p.uf] ?? 0) + 0.02 * f * (1 - (st.reach[p.uf] ?? 0) * 0.6));
  p.reputation = Math.max(0, Math.min(100, p.reputation + 1.5 * f));
  const name = cityName(ctx.s, city) ?? "a cidade";
  addBase(st, city, f);
  // "a próxima vai para lá" (story/catalog/consequencias.ts): promessa cumprida, ninguém volta para cobrar
  if (story.flags.emenda_prometida === city) {
    delete story.flags.emenda_prometida;
    p.reputation = Math.min(100, p.reputation + 1);
    bumpApproval(p, st, ctx.date, 1.5, `Cumpriu a promessa de emenda para ${name}`);
    ctx.notify(p.id, "Promessa cumprida", `A emenda que você tinha prometido para ${name} saiu. Quem ia cobrar agradeceu.`, "/jogo/governo");
  }
  bumpApproval(p, st, ctx.date, 1.5 * f, `Emenda destinada a ${name}`);
  const value = amendmentValue(ctx, p.office_code!, `${p.id}:${used}:${ctx.date}`);
  const mayor = playerMayor(ctx, city);
  if (mayor && mayor.person.id !== p.id) {
    nudgeRelationship(ctx, p.id, mayor.person.id, 6 * f);
    nudgeRelationship(ctx, mayor.person.id, p.id, 6 * f);
    if (asked) creditAsk(ctx, mayor.person, mayor.st, asked.ask.id, value);
    else receiveEarmark(ctx, mayor.person, mayor.st, "obras", value, `Emenda de ${fmtBudget(value)} para obras`);
    ctx.notify(mayor.person.id, asked ? "Seu pedido de emenda foi atendido" : "Emenda para a sua cidade", `${p.name} destinou ${fmtBudget(value)} para ${BUDGET_AREAS[asked?.ask.area ?? "obras"].label.toLowerCase()} em ${name}. O dinheiro já está no orçamento.`, "/jogo/governo");
  } else {
    // em troca, a prefeitura (quem a ocupa no mundo) passa a ver você com bons olhos
    const m = [...ctx.t.mandates.values()].find((x) => x.status === "ATIVO" && x.office_code === "PREFEITO" && x.geo === city);
    if (m && m.person_id !== p.id) nudgeRelationship(ctx, p.id, m.person_id, 6 * f);
  }
  return { used, quota, name, value };
}

/** Motivo de não poder destinar emenda agora (cargo, capital político ou cota do ano), ou null. */
export function amendmentBlocked(ctx: Ctx, p: PersonRow, st: PersonStateRow): string | null {
  const quota = p.office_code ? EMENDA_COTA[p.office_code] : undefined;
  if (!quota) return "Disponível para parlamentares.";
  if (st.political_capital < 5) return "Capital político insuficiente.";
  const used = Number(st.story?.flags?.[emendaKey(ctx.date)] ?? 0);
  return used >= quota ? `Você já destinou as ${quota} emendas de ${ctx.date.slice(0, 4)}. Novas emendas em janeiro.` : null;
}

const solicitar: ActionDef = {
  id: "solicitar_emenda",
  label: "Pedir emenda parlamentar",
  description: "Procure deputados e senadores do estado, ou a bancada de um partido, e peça dinheiro para a cidade na área que mais precisa. Partido próximo e boa relação ajudam; a resposta chega em algumas semanas (sugestão do jogador Pietro Brasil).",
  category: "MANDATO",
  energy: 12,
  params: [
    { name: "alvo", label: "A quem pedir", type: "amendment_target" },
    { name: "area", label: "Para qual área", type: "choice", options: (Object.keys(BUDGET_AREAS) as BudgetArea[]).map((id) => ({ value: id, label: BUDGET_AREAS[id].label })) },
  ],
  available: (ctx, p, st) => {
    if (executiveMandate(ctx, p.id)?.office_code !== "PREFEITO") return "Disponível para quem governa uma cidade.";
    return (st.story?.emendas_pedidas ?? []).filter((x) => x.status === "ABERTO" && x.until >= ctx.date).length >= MAX_OPEN ? `Você já tem ${MAX_OPEN} pedidos esperando resposta.` : null;
  },
  run: ({ ctx, p, st, params, rng }): ActionResult => {
    const target = amendmentTargets(ctx, p).find((t) => t.id === params.alvo);
    const area = params.area as BudgetArea;
    if (!target || !BUDGET_AREAS[area]) return { ok: false, message: "Escolha a quem pedir e para qual área." };
    const story = storyOf(st, p, ctx.date);
    const list = story.emendas_pedidas ?? [];
    const last = list.find((x) => x.to === target.id);
    if (last && last.on > addDays(ctx.date, -WAIT_DAYS)) return { ok: false, message: `Você já pediu ${toWho(target)} em ${formatDatePt(last.on)}. Espere ${WAIT_DAYS} dias para voltar lá.` };
    const player = target.kind === "JOGADOR";
    const days = player ? 20 : rng.int(7, 20);
    const ask: AmendmentAsk = { id: ctx.id("emenda", p.id), on: ctx.date, to: target.id, toName: target.name, area, status: "ABERTO", until: addDays(ctx.date, player ? days : days + 10) };
    story.emendas_pedidas = [ask, ...list].slice(0, 14);
    const label = BUDGET_AREAS[area].label.toLowerCase();
    const city = cityName(ctx.s, executiveMandate(ctx, p.id)!.geo) ?? "a cidade";
    if (player) {
      ctx.notify(target.id, "Pedido de emenda", `${p.name}, que governa ${city}, pede uma emenda para ${label}. Responda na tela Mandato até ${formatDatePt(ask.until)}.`, "/jogo/governo#emendas");
      return { ok: true, message: `Pedido entregue a ${target.name}, que é jogador e tem até ${formatDatePt(ask.until)} para responder.` };
    }
    // a decisão já está tomada; a resposta chega no dia (e só vale se o mandato continuar)
    const odds = amendmentOdds(ctx, p, st, target);
    const r = rng.float();
    const res = r < odds * 0.72 ? "emenda_aceita" : r < odds ? "emenda_troca" : "emenda_negada";
    scheduleStory(st, res, addDays(ctx.date, days), { ask: ask.id, value: amendmentValue(ctx, target.level, ask.id) });
    return { ok: true, message: `Você levou o projeto de ${label} de ${city} ${toWho(target)}. A resposta deve chegar nas próximas semanas.` };
  },
};

const responder: ActionDef = {
  id: "responder_pedido_emenda",
  label: "Responder a um pedido de emenda",
  description: "Jogadores que governam cidades do seu estado pedem emendas. Atender usa uma da sua cota do ano e rende base na cidade.",
  category: "MANDATO",
  energy: 4,
  params: [
    { name: "pedido", label: "Pedido", type: "amendment_ask" },
    { name: "resposta", label: "Resposta", type: "choice", options: [{ value: "ACEITAR", label: "Destinar a emenda" }, { value: "RECUSAR", label: "Recusar" }] },
  ],
  available: (ctx, p) => (!p.office_code || !LEGIS.has(p.office_code) ? "Disponível para deputados e senadores." : asksFor(ctx, p).length ? null : "Nenhum pedido de emenda à espera."),
  run: ({ ctx, p, st, params, dr }): ActionResult => {
    const row = asksFor(ctx, p).find((x) => x.ask.id === params.pedido);
    if (!row) return { ok: false, message: "Esse pedido não está mais aberto." };
    if (params.resposta === "RECUSAR") {
      denyAsk(ctx, ctx.pstate(row.mayor.id)!, row.ask.id);
      nudgeRelationship(ctx, row.mayor.id, p.id, -5);
      ctx.notify(row.mayor.id, "Pedido de emenda recusado", `${p.name} não vai destinar a emenda para ${BUDGET_AREAS[row.ask.area].label.toLowerCase()} em ${row.cityName}.`, "/jogo/governo#emendas");
      return { ok: true, message: `Pedido recusado. ${row.mayor.name} já sabe.` };
    }
    if (params.resposta !== "ACEITAR") return { ok: false, message: "Escolha entre destinar e recusar." };
    const blocked = amendmentBlocked(ctx, p, st);
    if (blocked) return { ok: false, message: blocked };
    const r = grantAmendment(ctx, p, st, row.city, dr(`emenda:${row.city}`), row);
    return { ok: true, message: `Emenda de ${fmtBudget(r.value)} para ${BUDGET_AREAS[row.ask.area].label.toLowerCase()} em ${r.name} (${r.used} de ${r.quota} em ${ctx.date.slice(0, 4)}). ${row.mayor.name} agradece, e seu nome cresce na cidade.` };
  },
};

export const AMENDMENT_ACTIONS: ActionDef[] = [solicitar, responder];

/** Opções das ações: a quem pedir (com a chance em palavras) e os pedidos à espera. */
export function amendmentParamOptions(ctx: Ctx, p: PersonRow, st: PersonStateRow, type: string): Array<{ value: string; label: string }> | undefined {
  if (type === "amendment_target") {
    return amendmentTargets(ctx, p).map((t) => {
      const odds = amendmentOdds(ctx, p, st, t);
      return { value: t.id, label: `${t.label}${t.kind === "JOGADOR" ? "" : ` · chance ${odds >= 0.6 ? "boa" : odds >= 0.38 ? "média" : "pequena"}`}` };
    });
  }
  if (type === "amendment_ask") return asksFor(ctx, p).map((x) => ({ value: x.ask.id, label: `${x.mayor.name}, ${x.cityName}: ${BUDGET_AREAS[x.ask.area].label} (até ${formatDatePt(x.ask.until)})` }));
  return undefined;
}

/** Dia 1: pedidos sem resposta de jogador vencem, e quem pediu fica sabendo. */
export function monthlyAmendments(ctx: Ctx): void {
  for (const p of ctx.t.persons.values()) {
    if (p.kind !== "PLAYER" || p.status !== "ACTIVE") continue;
    const st = ctx.pstate(p.id);
    let touched = false;
    // resposta que já chegou (ou está a caminho) e espera a decisão de quem pediu não vence
    const answered = (id: string) => !!st?.story && [...st.story.pending, ...st.story.queue].some((x) => x.data.ask === id);
    for (const ask of st?.story?.emendas_pedidas ?? []) {
      if (ask.status !== "ABERTO" || ask.until >= ctx.date || answered(ask.id)) continue;
      ask.status = "EXPIRADO";
      touched = true;
      if (!ask.to.startsWith("bancada:") && ctx.person(ask.to)?.kind === "PLAYER") ctx.notify(p.id, "Pedido de emenda sem resposta", `${ask.toName} não respondeu ao pedido para ${BUDGET_AREAS[ask.area].label.toLowerCase()}. Você pode pedir a outra pessoa.`, "/jogo/governo#emendas");
    }
    if (touched && st) ctx.save("person_states", st);
  }
}
