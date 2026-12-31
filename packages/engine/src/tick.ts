import { clockTarget, usesRounds } from "./clock";
import { monthlyFamily } from "./family";
import { partyInvitations, processAffiliationRequests } from "./affiliation";
import { addDays, day, diffDays, formatDatePt, month, weekday } from "./calendar";
import { dailyCrime, monthlyCrime } from "./crime";
import { weeklyScandal } from "./crise";
import { copomMeeting, isCopomDay, monthlyEconomy } from "./economy";
import {
  createRaces,
  dailyCampaign,
  processMandates,
  closeStalePre,
  runConventions,
  runDebates,
  runFirstRound,
  runPolls,
  runRunoff,
  scheduleDebates,
  updateTerritoryFromResults,
} from "./elections";
import { dailyPolicies, monthlyBills, monthlyFiscalStance } from "./government";
import { dailyVotes, monthlyImpeachments } from "./plenario";
import { monthlyLocalBills } from "./camara";
import { monthlyAmendments } from "./emendas";
import { monthlyGovernor } from "./governador";
import { monthlyCabinets } from "./secretariado";
import { dailyBetween, monthlyBetween } from "./entre-eleicoes";
import { monthlyBudgets } from "./orcamento";
import { monthlyFinances, monthlyPartyFinances } from "./finance";
import { monthlyApproval } from "./approval";
import { energyRecovery } from "./wellbeing";
import { dailyPartyFormation, playerPartyRecruitment, processPartyInvites } from "./partyfounding";
import { dedupeNames, ensureState } from "./npc";
import { electHousePresidents, isSuccessionDay, mendExecutive } from "./sucessao";
import { fillVacancies } from "./vacancies";
import { settleEndorsements, weeklySupportRequests } from "./apoio";
import { relativesAfterConvention, relativesAfterVote, weeklyRelatives } from "./parentes";
import { partySwitchWindow, weeklyAgenda, yearlyRenewal } from "./npclife";
import { creditPartyFunds, returnUnusedFunds } from "./partycampaign";
import { monthlyInternal } from "./apoio-interno";
import { registerSlate, settleSlate, slatePicks } from "./chapa";
import { checkAchievements } from "./achievements";
import { eraRules } from "./ruleset";
import { scheduledElection } from "./bootstrap";
import { afterPolls, rivalsDaily } from "./story/campaign";
import { dailyStory } from "./story/director";
import { afterConventions, afterVote, campaignKickoff, scheduleLiveDebates } from "./story/hooks";
import { Ctx, type WorldState } from "./state";
import type { ElectionRow } from "./types";

/** Calendário eleitoral do dia. */
function electionCalendarDay(ctx: Ctx, e: ElectionRow): void {
  const d = ctx.date;
  const cal = e.calendar;
  if (e.status === "AGENDADA" && d >= cal.preCampaignStart) {
    e.status = "PRE_CAMPANHA";
    ctx.save("elections", e);
    createRaces(ctx, e);
    registerSlate(ctx, e);
    const era = eraRules(e.year);
    ctx.publish("ELECTION_CALENDAR", {
      facts: {
        title: `Começa o ano eleitoral de ${e.year}`,
        body: `${e.kind === "GERAL" ? "Eleições gerais (Presidência, governos, Senado, Câmara e Assembleias)" : "Eleições municipais (prefeituras e câmaras)"} em ${formatDatePt(e.first_round)}. Prazo de filiação: ${formatDatePt(cal.filiationDeadline)}. ${era.notes.join(" ")}`,
      },
      importance: 3,
    });
    // garante a eleição seguinte agendada
    for (const y of [e.year + 2, e.year + 4]) {
      if (!ctx.t.elections.has(`e${y}`)) ctx.save("elections", scheduledElection(ctx.world.id, y));
    }
  }
  if (d === cal.filiationDeadline) {
    ctx.publish("ELECTION_CALENDAR", { facts: { title: `Termina hoje o prazo de filiação para ${e.year}`, body: "Quem quiser disputar a eleição precisa estar filiado(a) até hoje." } });
  }
  if (eraRules(e.year).partySwitchWindow ? d >= cal.partySwitchWindowStart && d <= cal.partySwitchWindowEnd : d.slice(5) === "09-15") {
    partySwitchWindow(ctx, e);
  }
  if (d === cal.conventionStart && e.status === "PRE_CAMPANHA") {
    e.status = "CONVENCOES";
    ctx.save("elections", e);
    ctx.publish("ELECTION_CALENDAR", { facts: { title: "Começa o período de convenções partidárias", body: `Até ${formatDatePt(cal.conventionEnd)}, os partidos definem candidaturas e coligações.` } });
  }
  if (d === cal.conventionEnd) {
    registerSlate(ctx, e);
    const picks = slatePicks(ctx, e.kind);
    runConventions(ctx, e);
    settleSlate(ctx, e, picks);
    creditPartyFunds(ctx, e);
    afterConventions(ctx, e);
    relativesAfterConvention(ctx, e);
  }
  if (d === cal.campaignStart && (e.status === "CONVENCOES" || e.status === "PRE_CAMPANHA")) {
    e.status = "CAMPANHA";
    ctx.save("elections", e);
    scheduleDebates(ctx, e, 1);
    campaignKickoff(ctx, e);
    ctx.publish("ELECTION_CALENDAR", { facts: { title: "Começa a campanha eleitoral oficial", body: `Propaganda nas ruas e na internet está liberada. Primeiro turno em ${formatDatePt(e.first_round)}.` }, importance: 2 });
  }
  if (e.status === "CAMPANHA" || e.status === "SEGUNDO_TURNO") {
    dailyCampaign(ctx, e);
    rivalsDaily(ctx, e.id);
    const target = e.status === "SEGUNDO_TURNO" ? e.runoff : e.first_round;
    const left = diffDays(target, d);
    if (left > 0 && left <= 60 && weekday(d) === 5) afterPolls(ctx, runPolls(ctx, e, true));
    if (left > 0 && left <= 60 && weekday(d) === 2 && left % 14 < 7) afterPolls(ctx, runPolls(ctx, e, false));
  }
  if (e.status === "PRE_CAMPANHA" && day(d) === 15 && [3, 5, 6].includes(month(d))) runPolls(ctx, e, true);
  if (d === e.first_round && e.status === "CAMPANHA") {
    returnUnusedFunds(ctx, e);
    runFirstRound(ctx, e);
    updateTerritoryFromResults(ctx, e);
    afterVote(ctx, e, 1);
    settleEndorsements(ctx, e);
    relativesAfterVote(ctx, e, 1);
  }
  if (d === e.runoff && e.status === "SEGUNDO_TURNO") {
    runRunoff(ctx, e);
    afterVote(ctx, e, 2);
    settleEndorsements(ctx, e);
    relativesAfterVote(ctx, e, 2);
  }
}

/** Avança o mundo um dia. */
/**
 * Uma etapa do dia com nome: se quebrar, o erro diz qual etapa e em que data
 * (em produção o motor roda minificado e a pilha sozinha não diz onde foi).
 */
let current: Ctx | null = null;
function step(name: string, date: string, fn: () => void): void {
  try {
    fn();
  } catch (e) {
    const err = new Error(`[${name} · ${date}] ${e instanceof Error ? e.message : String(e)}`, { cause: e });
    // produção: a etapa fica para o dia seguinte e o erro vai para o registro; o mundo não trava
    if (current?.tolerant) current.faults.push({ step: name, date, error: err });
    else throw err;
  }
}

/**
 * Quem saiu da vida pública (morte, aposentadoria, condenação) não segue candidato nem
 * filiado. A pessoa nem fica na memória do mundo, então uma candidatura esquecida aberta
 * quebrava as pesquisas e a apuração e travava o dia. Roda antes de tudo: também cura
 * mundos em que isso ficou para trás.
 */
export function tidyRetired(ctx: Ctx): void {
  const gone = (id: string) => ctx.t.persons.get(id)?.status !== "ACTIVE";
  for (const c of ctx.t.candidacies.values()) {
    if (!(c.status === "PRE" || c.status === "HOMOLOGADA" || c.status === "SEGUNDO_TURNO") || !gone(c.person_id)) continue;
    c.status = "DESISTENTE";
    c.note = "Candidatura encerrada: deixou a vida pública.";
    ctx.save("candidacies", c);
  }
  for (const m of ctx.t.memberships.values()) {
    if (m.status !== "ATIVA" || !gone(m.person_id)) continue;
    m.status = "ENCERRADA";
    m.left_on = ctx.date;
    ctx.save("memberships", m);
  }
}

/**
 * Personagens ativos sem a ficha interna (a gravação de um dia cortada no meio, no incidente de
 * 18 e 19/11, gravou a pessoa e não a ficha). Na janela partidária, a troca de partido de um deles
 * quebrava e o dia inteiro do calendário eleitoral era pulado. Roda no começo do dia: as etapas
 * seguintes já encontram todo mundo com ficha, e a ficha nova é gravada no banco.
 */
export function tidyStates(ctx: Ctx): number {
  let n = 0;
  for (const p of ctx.t.persons.values()) {
    if (p.kind === "PLAYER" || p.status !== "ACTIVE" || ctx.t.person_states.has(p.id)) continue;
    ensureState(ctx, p);
    n++;
  }
  return n;
}

/**
 * Números do mundo para o painel /admin, guardados no próprio mundo: o banco não precisa mais
 * contar pessoas, crimes e investigações linha por linha a cada abertura (levava 4 a 5 s).
 */
export function worldCounts(ctx: Ctx): void {
  let persons = 0;
  for (const p of ctx.t.persons.values()) if (p.status === "ACTIVE") persons++;
  let found = 0;
  for (const a of ctx.t.illicit_acts.values()) if (a.discovered) found++;
  let open = 0;
  let closed = 0;
  let convicted = 0;
  for (const i of ctx.t.investigations.values()) {
    if (i.outcome == null) open++;
    else closed++;
    if (i.outcome === "CONDENADO") convicted++;
  }
  let own = 0;
  for (const p of ctx.t.parties.values()) if (p.founder_id && p.status !== "EXTINTO") own++;
  const w = ctx.world;
  w.stats = {
    ...w.stats,
    n_persons: persons,
    n_acts: ctx.t.illicit_acts.size,
    n_acts_found: found,
    n_inv_open: open,
    n_inv_closed: closed,
    n_convictions: convicted,
    n_parties_player: own,
  };
}

export function advanceDay(ctx: Ctx): void {
  current = ctx;
  const w = ctx.world;
  w.tick += 1;
  w.game_date = addDays(w.game_date, 1);
  ctx.beginTick();
  const d = w.game_date;
  step("coerência de candidaturas e filiações", d, () => tidyRetired(ctx));
  step("fichas que faltavam", d, () => tidyStates(ctx));
  step("pré-candidaturas sem convenção", d, () => closeStalePre(ctx));
  // uma vez por mundo: desfaz nomes repetidos entre pessoas fictícias e os iguais aos de uma pessoa real
  if (!w.stats?.names_v2)
    step("nomes repetidos", d, () => {
      dedupeNames(ctx);
      w.stats = { ...w.stats, names_v2: 1 };
    });

  // Energia e renda dos jogadores
  step("energia dos jogadores", d, () => {
    const rounds = usesRounds(w);
    for (const p of ctx.t.persons.values()) {
      if (p.kind !== "PLAYER" || p.status !== "ACTIVE") continue;
      const st = ctx.pstate(p.id);
      if (!st) continue;
      // nas rodadas, quem já viveu este dia no próprio ritmo não recebe o dia de novo
      if (rounds && (st.story?.personal?.tick ?? -1) >= w.tick) continue;
      const before = st.energy;
      // muito cansaço, lesão ou falta de casa devolvem menos energia
      st.energy = Math.min(100, st.energy + energyRecovery(st, d));
      st.offers = st.offers.filter((o) => o.expires_tick > w.tick);
      if (st.jailed_until && st.jailed_until <= d) {
        st.jailed_until = null;
        ctx.notify(p.id, "Você deixou o regime fechado", "A pena progrediu de regime. Você volta a poder agir, mas a condenação continua na sua ficha.", "/jogo/investigacoes");
      }
      if (st.energy !== before) ctx.save("person_states", st);
    }
  });
  if (day(d) === 1) {
    step("finanças do mês", d, () => monthlyFinances(ctx));
    step("família do mês", d, () => monthlyFamily(ctx));
    step("aprovação do mês", d, () => monthlyApproval(ctx));
  }

  step("mandatos", d, () => processMandates(ctx));
  step("pedidos de filiação", d, () => processAffiliationRequests(ctx));
  step("convites de partido", d, () => processPartyInvites(ctx));
  step("partidos em formação", d, () => dailyPartyFormation(ctx));
  for (const e of [...ctx.t.elections.values()].sort((a, b) => a.year - b.year)) {
    if (e.status === "ENCERRADA") continue;
    step(`calendário da eleição ${e.year} (${e.status})`, d, () => electionCalendarDay(ctx, e));
  }
  step("debates", d, () => scheduleLiveDebates(ctx, runDebates(ctx)));
  step("crimes do dia", d, () => dailyCrime(ctx));
  step("políticas públicas", d, () => dailyPolicies(ctx));
  step("votações", d, () => dailyVotes(ctx));
  step("conselho tutelar e cargos de confiança", d, () => dailyBetween(ctx));
  if (isCopomDay(d)) step("Copom", d, () => copomMeeting(ctx));

  if (weekday(d) === 1) {
    step("convites da semana", d, () => partyInvitations(ctx));
    step("recrutamento de jogadores", d, () => playerPartyRecruitment(ctx));
    step("agenda da semana", d, () => weeklyAgenda(ctx));
    step("pedidos de apoio", d, () => weeklySupportRequests(ctx));
    step("campanha dos parentes", d, () => weeklyRelatives(ctx));
    step("exposição dos escândalos", d, () => weeklyScandal(ctx));
  }
  if (day(d) === 1) {
    step("economia do mês", d, () => monthlyEconomy(ctx));
    step("postura fiscal", d, () => monthlyFiscalStance(ctx));
    step("projetos do mês", d, () => monthlyBills(ctx));
    step("projetos dos vereadores e deputados", d, () => monthlyLocalBills(ctx));
    step("pedidos de emenda", d, () => monthlyAmendments(ctx));
    step("governador e prefeituras", d, () => monthlyGovernor(ctx));
    step("crimes do mês", d, () => monthlyCrime(ctx));
    step("pedidos de impeachment", d, () => monthlyImpeachments(ctx));
    step("secretariados", d, () => monthlyCabinets(ctx));
    step("conselho e cargos de confiança do mês", d, () => monthlyBetween(ctx));
    step("orçamentos de quem governa", d, () => monthlyBudgets(ctx));
    step("apoio dentro dos partidos", d, () => monthlyInternal(ctx));
    step("finanças dos partidos", d, () => monthlyPartyFinances(ctx));
  }
  if (month(d) === 1 && day(d) === 2) step("renovação do ano", d, () => yearlyRenewal(ctx));
  // a vida de cada jogador: saúde, prazos, continuações e (para quem está vivendo os dias) o acaso
  step("vida dos jogadores", d, () => dailyStory(ctx));
  // Presidência, governos e prefeituras sem ninguém: assume o vice ou o próximo da linha de sucessão; e
  // a Câmara e o Senado escolhem quem os preside (toda segunda e nos dias de posse)
  if (isSuccessionDay(d)) {
    step("sucessão no Executivo", d, () => mendExecutive(ctx));
    step("presidência da Câmara e do Senado", d, () => electHousePresidents(ctx));
  }
  // cadeiras do Legislativo de quem saiu (cassação, condenação, aposentadoria, morte): assume o suplente.
  // Uma vez por semana e nos dias de posse (a conta passa por todos os mandatos do mundo)
  if (weekday(d) === 1 || d.endsWith("-01-01") || d.endsWith("-02-01")) step("suplentes", d, () => fillVacancies(ctx));
  step("conquistas", d, () => {
    for (const p of ctx.t.persons.values()) if (p.kind === "PLAYER" && p.status === "ACTIVE") checkAchievements(ctx, p);
  });
  // números do painel: uma vez por semana do jogo (e logo no primeiro dia, se ainda não há)
  if (weekday(d) === 1 || w.stats?.n_persons === undefined) step("números do painel", d, () => worldCounts(ctx));
  ctx.saveWorld();
}

/** Tick alvo segundo o relógio real do mundo (anda sozinho nos compartilhados; parado nos do jogador). */
export function targetTick(state: WorldState, nowIso: string): number {
  return clockTarget(state.world, Date.parse(nowIso));
}

export interface RunTicksOptions {
  target: number;
  maxTicks: number;
  budgetMs?: number;
  now?: () => number;
  tolerant?: boolean;
}

/** Os dias de `runTicks`, um por vez: o gerador para entre um dia e outro (quem chama decide se espera). */
function* tickSteps(state: WorldState, opts: RunTicksOptions): Generator<void, { ctx: Ctx; ticks: number }> {
  const ctx = new Ctx(state, "tick");
  ctx.tolerant = !!opts.tolerant;
  const now = opts.now ?? (() => 0);
  const start = now();
  let ticks = 0;
  while (state.world.tick < opts.target && ticks < opts.maxTicks) {
    if (ticks > 0) yield;
    advanceDay(ctx);
    ticks++;
    if (opts.budgetMs && now() - start > opts.budgetMs) break;
  }
  return { ctx, ticks };
}

/** Avança até `maxTicks` dias (ou até o alvo) e devolve as mudanças acumuladas. */
export function runTicks(state: WorldState, opts: RunTicksOptions): { ctx: Ctx; ticks: number } {
  return drain(tickSteps(state, opts));
}

/**
 * O mesmo que `runTicks`, esperando `pause()` entre um dia e outro: no servidor, as outras
 * requisições da mesma instância seguem sendo atendidas enquanto o mundo anda.
 */
export function runTicksAsync(state: WorldState, opts: RunTicksOptions, pause: () => Promise<void>): Promise<{ ctx: Ctx; ticks: number }> {
  return drainAsync(tickSteps(state, opts), pause);
}

/** Roda um gerador de dias até o fim, sem pausas. */
export function drain<T>(g: Generator<void, T>): T {
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}

/** Roda um gerador de dias até o fim, esperando `pause()` entre um passo e outro. */
export async function drainAsync<T>(g: Generator<void, T>, pause: () => Promise<void>): Promise<T> {
  let r = g.next();
  try {
    while (!r.done) {
      await pause();
      r = g.next();
    }
    return r.value;
  } finally {
    // interrompido no meio: o gerador fecha e desfaz o que marcou no estado (quem está vivendo os dias)
    if (!r.done) g.return(undefined as never);
  }
}
