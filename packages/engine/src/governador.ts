import type { ActionDef, ActionResult } from "./actions";
import { nudgeRelationship } from "./affiliation";
import { bumpApproval } from "./approval";
import { addDays, formatDatePt, type ISODate } from "./calendar";
import { cityName, cityNow, type CityNow } from "./cities";
import { boostLocal, cityIndicators, improveIndicator, INDICATOR_AREAS, type IndicatorArea } from "./economia-local";
import { cityChoices } from "./forca";
import { canonicalGeo, isMunicipality, ufOfMunicipality } from "./geo";
import { ideologyAffinity } from "./ideology";
import { AREA_INDICATOR, BUDGET_AREAS, budgetOf, budgetView, fmtBudget, receiveEarmark, spendBudget, type BudgetArea } from "./orcamento";
import { executiveMandate } from "./plenario";
import type { Ctx } from "./state";
import { scheduleStory, storyOf } from "./story/state";
import { canAct } from "./story/world";
import type { PersonRow, PersonStateRow } from "./types";
import { addBase } from "./votacao";

/**
 * O governador nas cidades (sugestão do jogador Carlos guth 2.0): visita oficial para ver de perto a
 * infraestrutura, a saúde e a educação de cada município, reunião com os prefeitos e anúncio de
 * investimentos do estado. Tudo isso muda a relação do governo com cada prefeitura, e a relação muda o
 * voto na cidade, a força política e a aprovação.
 *
 * A prefeitura entra como instituição. Quando quem governa a cidade é um jogador ou um político fictício,
 * a relação pessoal também muda; pessoas reais no cargo nunca falam nem agem.
 */

export interface CityTie {
  /** relação da prefeitura com o governo do estado (-100 a 100) */
  rel: number;
  /** última visita oficial */
  visited?: ISODate;
  /** quando o governo levantou os problemas da cidade */
  known?: ISODate;
  /** quanto o estado já investiu ali (R$) */
  invested?: number;
  /** o que a prefeitura pede */
  ask?: IndicatorArea;
  /** promessa feita na visita */
  promise?: { area: IndicatorArea; until: ISODate };
}

/** Cidades guardadas por personagem (as que o governo não procura há mais tempo saem). */
const KEEP_TIES = 60;
const VISIT_WAIT = 45;
const MEETING_WAIT = 60;

/** Indicador → área do orçamento que o melhora. */
export const INDICATOR_AREA: Record<IndicatorArea, BudgetArea> = { infra: "obras", saude: "saude", educacao: "educacao" };

export type InvestSize = "PEQUENO" | "MEDIO" | "GRANDE";
export const INVEST_SIZES: Record<InvestSize, { label: string; share: number; rel: number; improve: number; approval: number; base: number; boost: number }> = {
  PEQUENO: { label: "Pequeno", share: 0.01, rel: 8, improve: 3, approval: 0.5, base: 0.6, boost: 0.3 },
  MEDIO: { label: "Médio", share: 0.03, rel: 14, improve: 6, approval: 1, base: 1.2, boost: 0.6 },
  GRANDE: { label: "Grande", share: 0.06, rel: 22, improve: 10, approval: 1.7, base: 2, boost: 1 },
};

/** O mandato de governador em exercício do personagem. */
export const governorMandate = (ctx: Ctx, personId: string) => {
  const m = executiveMandate(ctx, personId);
  return m?.office_code === "GOVERNADOR" ? m : undefined;
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Relação de partida: prefeitura do mesmo partido começa perto; de partido distante, longe. */
function startRel(ctx: Ctx, p: PersonRow, now: CityNow | null): number {
  const mine = p.party_id ? ctx.t.parties.get(p.party_id) : undefined;
  const theirs = now?.mayor?.partyId ? ctx.t.parties.get(now.mayor.partyId) : undefined;
  if (!mine || !theirs) return 0;
  return mine.id === theirs.id ? 30 : Math.round(clamp((ideologyAffinity(mine.ideology, theirs.ideology) - 0.76) * 120, -20, 20));
}

/** A relação com a prefeitura, criada na primeira vez que o governo a procura. */
export function tieOf(ctx: Ctx, p: PersonRow, st: PersonStateRow, city: string): CityTie {
  const story = storyOf(st, p, ctx.date);
  const all = (story.municipios ??= {});
  if (all[city]) return all[city];
  const tie: CityTie = { rel: startRel(ctx, p, cityNow(ctx.s, city)) };
  all[city] = tie;
  const ids = Object.keys(all);
  if (ids.length > KEEP_TIES) {
    const last = (t: CityTie) => t.visited ?? t.known ?? "";
    // nunca esquece quem tem promessa em aberto nem a cidade de agora
    const drop = ids.filter((id) => id !== city && !all[id].promise).sort((a, b) => last(all[a]).localeCompare(last(all[b])) || Math.abs(all[a].rel) - Math.abs(all[b].rel))[0];
    if (drop) delete all[drop];
  }
  return tie;
}

/** Muda a relação com a prefeitura e, se quem a ocupa pode agir na história, a relação pessoal também. */
export function bumpTie(ctx: Ctx, p: PersonRow, st: PersonStateRow, city: string, delta: number): number {
  const tie = tieOf(ctx, p, st, city);
  const before = tie.rel;
  // perto do topo cada gesto vale menos
  const step = delta > 0 ? delta * clamp(1.15 - Math.max(0, before) / 110, 0.25, 1) : delta;
  tie.rel = r1(clamp(before + step, -100, 100));
  const mayorId = cityNow(ctx.s, city)?.mayor?.personId;
  const mayor = mayorId ? ctx.person(mayorId) : undefined;
  if (mayor && mayor.id !== p.id && (mayor.kind === "PLAYER" || canAct(mayor))) {
    nudgeRelationship(ctx, p.id, mayor.id, delta * 0.6);
    nudgeRelationship(ctx, mayor.id, p.id, delta * 0.6);
  }
  ctx.save("person_states", st);
  return r1(tie.rel - before);
}

export function tieLabel(rel: number): string {
  if (rel >= 50) return "aliada do governo";
  if (rel >= 18) return "próxima do governo";
  if (rel > -18) return "neutra";
  if (rel > -50) return "distante do governo";
  return "rompida com o governo";
}

/** O ponto mais fraco da cidade: é o que a prefeitura pede. */
export function weakestArea(ctx: Ctx, city: string): IndicatorArea {
  const i = cityIndicators(ctx.s, city);
  return (Object.keys(INDICATOR_AREAS) as IndicatorArea[]).sort((a, b) => i[a] - i[b])[0];
}

/** Cidades do estado para escolher (as maiores e as que o governo já procurou). */
export function stateCityOptions(ctx: Ctx, p: PersonRow, st: PersonStateRow): Array<{ value: string; label: string }> {
  const m = governorMandate(ctx, p.id);
  if (!m) return [];
  const list = cityChoices(ctx.s, m.geo, { limit: 120 });
  const have = new Set(list.map((x) => x.value));
  for (const id of Object.keys(st.story?.municipios ?? {})) if (!have.has(id) && ufOfMunicipality(id) === m.geo) list.push({ value: id, label: cityName(ctx.s, id) ?? id });
  return list;
}

/** Tamanhos do investimento com o valor de cada um. */
export function investOptions(ctx: Ctx, p: PersonRow, st: PersonStateRow): Array<{ value: string; label: string }> {
  const total = budgetView(ctx, p, st)?.total ?? 0;
  return (Object.keys(INVEST_SIZES) as InvestSize[]).map((k) => ({ value: k, label: `${INVEST_SIZES[k].label}: ${fmtBudget(total * INVEST_SIZES[k].share)} (${Math.round(INVEST_SIZES[k].share * 100)}% da verba do ano)` }));
}

const cityOfState = (ctx: Ctx, p: PersonRow, raw: string | undefined): string | null => {
  const m = governorMandate(ctx, p.id);
  const city = canonicalGeo(raw ?? "");
  return m && isMunicipality(city) && ufOfMunicipality(city) === m.geo ? city : null;
};

const ONLY_GOVERNOR = "Disponível para quem governa um estado.";

const visita: ActionDef = {
  id: "visita_oficial",
  label: "Fazer visita oficial a uma cidade",
  description: "Vá ao município com a equipe: você vê de perto a infraestrutura, a saúde e a educação, ouve o que a prefeitura pede e aproxima o governo da cidade (sugestão do jogador Carlos guth 2.0).",
  category: "MANDATO",
  energy: 16,
  params: [{ name: "cidade", label: "Cidade", type: "state_city" }],
  available: (ctx, p) => (governorMandate(ctx, p.id) ? null : ONLY_GOVERNOR),
  run: ({ ctx, p, st, params, dr }): ActionResult => {
    const city = cityOfState(ctx, p, params.cidade);
    if (!city) return { ok: false, message: "Escolha uma cidade do seu estado." };
    const tie = tieOf(ctx, p, st, city);
    const name = cityName(ctx.s, city) ?? "a cidade";
    if (tie.visited && tie.visited > addDays(ctx.date, -VISIT_WAIT)) return { ok: false, message: `Você esteve em ${name} em ${formatDatePt(tie.visited)}. Volte depois de ${formatDatePt(addDays(tie.visited, VISIT_WAIT))} ou vá a outra cidade.` };
    const f = dr("visita_oficial");
    const ind = cityIndicators(ctx.s, city);
    const area = weakestArea(ctx, city);
    tie.visited = ctx.date;
    tie.known = ctx.date;
    tie.ask = area;
    const rel = bumpTie(ctx, p, st, city, 7);
    addBase(st, city, 0.5);
    st.reach[p.uf] = Math.min(0.98, (st.reach[p.uf] ?? 0) + 0.008 * f);
    p.visibility = clamp(p.visibility + 1.5 * f, 0, 100);
    bumpApproval(p, st, ctx.date, 0.6 * f, `Visita oficial a ${name}`);
    scheduleStory(st, "gov_visita", ctx.date, { city, area });
    return {
      ok: true,
      message: `Visita oficial a ${name}: infraestrutura ${ind.infra}, saúde ${ind.saude} e educação ${ind.educacao} (de 0 a 100). A prefeitura, ${tieLabel(tie.rel)} (${rel >= 0 ? "+" : ""}${Math.round(rel)} de relação), pede investimento em ${INDICATOR_AREAS[area].toLowerCase()}.`,
    };
  },
};

type Agenda = "OUVIR" | "APOIO" | "CONTAS";
const AGENDAS: Array<{ value: Agenda; label: string }> = [
  { value: "OUVIR", label: "Ouvir os problemas das cidades (saúde, educação e infraestrutura)" },
  { value: "CONTAS", label: "Explicar as contas do estado e o que dá para liberar" },
  { value: "APOIO", label: "Pedir apoio político ao governo" },
];

const reuniao: ActionDef = {
  id: "reuniao_prefeitos",
  label: "Reunir os prefeitos do estado",
  description: "Chame as prefeituras ao palácio. Ouvir revela os problemas de várias cidades; explicar as contas acalma quem está distante; pedir apoio rende força política a quem já tem boa relação.",
  category: "MANDATO",
  energy: 14,
  params: [{ name: "pauta", label: "Pauta", type: "choice", options: AGENDAS }],
  available: (ctx, p, st) => {
    if (!governorMandate(ctx, p.id)) return ONLY_GOVERNOR;
    const last = st.story?.flags.reuniao_prefeitos;
    return typeof last === "string" && last > addDays(ctx.date, -MEETING_WAIT) ? `A última reunião foi em ${formatDatePt(last)}. A próxima pode ser a partir de ${formatDatePt(addDays(last, MEETING_WAIT))}.` : null;
  },
  run: ({ ctx, p, st, params, rng }): ActionResult => {
    const m = governorMandate(ctx, p.id)!;
    const pauta = AGENDAS.find((x) => x.value === params.pauta)?.value;
    if (!pauta) return { ok: false, message: "Escolha a pauta da reunião." };
    const story = storyOf(st, p, ctx.date);
    story.flags.reuniao_prefeitos = ctx.date;
    const ties = () => Object.entries(story.municipios ?? {}).filter(([id]) => ufOfMunicipality(id) === m.geo);
    if (pauta === "OUVIR") {
      // as maiores cidades que o governo ainda não conhece de perto
      const fresh = cityChoices(ctx.s, m.geo, { limit: 40 })
        .map((x) => x.value)
        .filter((id) => !story.municipios?.[id]?.known)
        .slice(0, 14);
      const heard = rng.shuffle(fresh).slice(0, 5);
      for (const id of heard) {
        const tie = tieOf(ctx, p, st, id);
        tie.known = ctx.date;
        tie.ask = weakestArea(ctx, id);
      }
      for (const [id] of ties()) bumpTie(ctx, p, st, id, 4);
      bumpApproval(p, st, ctx.date, 0.5, "Ouviu os prefeitos do estado");
      const names = heard.map((id) => `${cityName(ctx.s, id)} (${INDICATOR_AREAS[story.municipios![id].ask!].toLowerCase()})`);
      return { ok: true, message: names.length ? `Os prefeitos falaram, e você anotou. O que mais aperta: ${names.join(", ")}. A relação com as prefeituras melhorou.` : "Os prefeitos falaram, e você anotou. A relação com as prefeituras melhorou." };
    }
    if (pauta === "CONTAS") {
      let calmed = 0;
      for (const [id, tie] of ties()) {
        const d = bumpTie(ctx, p, st, id, tie.rel < 0 ? 9 : 2);
        if (tie.rel < 18 && d > 4) calmed++;
      }
      st.political_capital = clamp(st.political_capital + 2, 0, 100);
      p.reputation = clamp(p.reputation + 0.5, 0, 100);
      return { ok: true, message: `Você abriu os números do estado e disse o que dá e o que não dá. ${calmed ? `${calmed} ${calmed === 1 ? "prefeitura distante baixou" : "prefeituras distantes baixaram"} o tom.` : "Ninguém saiu com dinheiro, mas todos saíram com clareza."}` };
    }
    // apoio político: só vem de quem já tem boa relação
    const allies = ties().filter(([, t]) => t.rel >= 18);
    for (const [id] of allies) addBase(st, id, 0.7);
    for (const [id, t] of ties()) if (t.rel < 0) bumpTie(ctx, p, st, id, -3);
    if (allies.length < 3) {
      st.political_capital = clamp(st.political_capital - 1, 0, 100);
      return { ok: true, message: `Pouca gente se comprometeu: ${allies.length ? `só ${allies.length} ${allies.length === 1 ? "prefeitura" : "prefeituras"}` : "nenhuma prefeitura"} fechou com o governo. Visite as cidades e invista nelas antes de pedir.` };
    }
    const gain = Math.min(9, 2 + allies.length * 0.8);
    st.political_capital = clamp(st.political_capital + gain, 0, 100);
    st.party_standing = clamp(st.party_standing + Math.min(3, allies.length * 0.3), 0, 100);
    return { ok: true, message: `${allies.length} prefeituras fecharam com o governo: +${Math.round(gain)} de capital político e mais base em cada uma dessas cidades.` };
  },
};

/**
 * Dinheiro do estado numa cidade: sai da verba do ano, melhora o indicador, movimenta a economia local e
 * a relação com a prefeitura. Se quem governa a cidade é um jogador, o repasse cai no orçamento dele.
 */
export function investInCity(ctx: Ctx, p: PersonRow, st: PersonStateRow, city: string, area: BudgetArea, size: InvestSize, approve?: (delta: number, cause: string) => void): { amount: number; over: number; name: string; answered: boolean; kept: boolean } {
  const s = INVEST_SIZES[size];
  const b = budgetOf(ctx, p, st)!;
  const amount = Math.max(1000, Math.round((b.total * s.share) / 1000) * 1000);
  const { over } = spendBudget(b, area, amount);
  const tie = tieOf(ctx, p, st, city);
  const name = cityName(ctx.s, city) ?? "a cidade";
  const indicator = AREA_INDICATOR[area];
  const answered = !!indicator && tie.ask === indicator;
  const kept = !!tie.promise && indicator === tie.promise.area && tie.promise.until >= ctx.date;
  tie.invested = Math.round((tie.invested ?? 0) + amount);
  if (answered) tie.ask = undefined;
  if (kept) tie.promise = undefined;
  bumpTie(ctx, p, st, city, s.rel * (answered ? 1.3 : 0.85) + (kept ? 6 : 0));
  addBase(st, city, s.base);
  const gain = s.approval * (answered ? 1.2 : 0.8) + (kept ? 0.8 : 0);
  const cause = kept ? `Cumpriu a promessa e investiu em ${name}` : `Investimento do estado em ${name}`;
  if (approve) approve(gain, cause);
  else bumpApproval(p, st, ctx.date, gain, cause);
  const mayorId = cityNow(ctx.s, city)?.mayor?.personId;
  const mayor = mayorId ? ctx.person(mayorId) : undefined;
  const mst = mayor?.kind === "PLAYER" && mayor.status === "ACTIVE" && mayor.id !== p.id ? ctx.pstate(mayor.id) : undefined;
  if (mayor && mst) {
    // o repasse entra no orçamento de quem governa a cidade (que já melhora o indicador e a economia dela)
    receiveEarmark(ctx, mayor, mst, area, amount, `Repasse do estado de ${fmtBudget(amount)} para ${BUDGET_AREAS[area].label.toLowerCase()}`);
    ctx.notify(mayor.id, "O estado investe na sua cidade", `${p.name} anunciou ${fmtBudget(amount)} para ${BUDGET_AREAS[area].label.toLowerCase()} em ${name}. O dinheiro já está no orçamento da prefeitura.`, "/jogo/governo");
  } else {
    if (indicator) improveIndicator(ctx, city, indicator, s.improve);
    boostLocal(ctx, city, s.boost);
  }
  boostLocal(ctx, p.uf, s.boost * 0.12);
  ctx.save("person_states", st);
  return { amount, over, name, answered, kept };
}

const investimento: ActionDef = {
  id: "anunciar_investimento",
  label: "Anunciar investimento do estado",
  description: "Libere verba do estado para uma cidade. Atender o que a prefeitura pede rende mais, e o indicador da área melhora de verdade.",
  category: "MANDATO",
  energy: 8,
  params: [
    { name: "cidade", label: "Cidade", type: "state_city" },
    { name: "area", label: "Área", type: "choice", options: (Object.keys(BUDGET_AREAS) as BudgetArea[]).map((id) => ({ value: id, label: BUDGET_AREAS[id].label })) },
    { name: "porte", label: "Tamanho", type: "invest_size" },
  ],
  available: (ctx, p) => (governorMandate(ctx, p.id) ? null : ONLY_GOVERNOR),
  run: ({ ctx, p, st, params }): ActionResult => {
    const city = cityOfState(ctx, p, params.cidade);
    const area = params.area as BudgetArea;
    const size = params.porte as InvestSize;
    if (!city || !BUDGET_AREAS[area] || !INVEST_SIZES[size]) return { ok: false, message: "Escolha a cidade, a área e o tamanho do investimento." };
    const r = investInCity(ctx, p, st, city, area, size);
    p.visibility = clamp(p.visibility + 1, 0, 100);
    const tie = tieOf(ctx, p, st, city);
    return {
      ok: true,
      message: `${fmtBudget(r.amount)} do estado para ${BUDGET_AREAS[area].label.toLowerCase()} em ${r.name}. ${r.kept ? "Promessa cumprida: a cidade viu. " : r.answered ? "Era exatamente o que a prefeitura pedia. " : ""}A prefeitura está ${tieLabel(tie.rel)}.${r.over > 0 ? ` Atenção: ${fmtBudget(r.over)} passaram do orçamento do ano.` : ""}`,
    };
  },
};

export const GOVERNOR_ACTIONS: ActionDef[] = [visita, reuniao, investimento];

export function governorParamOptions(ctx: Ctx, p: PersonRow, st: PersonStateRow, type: string): Array<{ value: string; label: string }> | undefined {
  if (type === "state_city") return stateCityOptions(ctx, p, st);
  if (type === "invest_size") return investOptions(ctx, p, st);
  return undefined;
}

/** Dia 1: promessa esquecida custa caro, relações esfriam e o conjunto das prefeituras pesa na aprovação. */
export function monthlyGovernor(ctx: Ctx): void {
  for (const p of ctx.t.persons.values()) {
    if (p.kind !== "PLAYER" || p.status !== "ACTIVE") continue;
    const st = ctx.pstate(p.id);
    const all = st?.story?.municipios;
    if (!st || !all) continue;
    const m = governorMandate(ctx, p.id);
    if (!m) {
      // o mandato acabou: a relação com as prefeituras fica na base política de cada cidade
      delete st.story!.municipios;
      ctx.save("person_states", st);
      continue;
    }
    for (const [city, tie] of Object.entries(all)) {
      if (tie.promise && tie.promise.until < ctx.date) {
        const area = INDICATOR_AREAS[tie.promise.area].toLowerCase();
        tie.promise = undefined;
        bumpTie(ctx, p, st, city, -18);
        const name = cityName(ctx.s, city) ?? "uma cidade";
        bumpApproval(p, st, ctx.date, -1.4, `Promessa não cumprida em ${name}`);
        ctx.notify(p.id, "Promessa cobrada", `O prazo para investir em ${area} em ${name} passou. A prefeitura reclama, e a imprensa da região também.`, "/jogo/governo#cidades");
      }
      // sem contato há mais de meio ano, a relação esfria aos poucos
      const last = [tie.visited, tie.known].filter(Boolean).sort().pop() ?? "";
      if (last < addDays(ctx.date, -180) && Math.abs(tie.rel) > 4) tie.rel = r1(tie.rel * 0.96);
    }
    const rels = Object.values(all).map((t) => t.rel);
    if (rels.length >= 4) {
      const avg = rels.reduce((a, v) => a + v, 0) / rels.length;
      const delta = clamp(avg / 80, -0.8, 0.8);
      if (Math.abs(delta) >= 0.3) bumpApproval(p, st, ctx.date, delta, delta > 0 ? "Boa relação com as prefeituras" : "Prefeituras reclamam do governo do estado");
    }
    ctx.save("person_states", st);
  }
}

export interface GovernorCity {
  id: string;
  name: string;
  tie: CityTie;
  label: string;
}

/** O que a tela mostra: as cidades que o governo já procurou, da mais próxima à mais distante. */
export function governorCities(ctx: Ctx, p: PersonRow, st: PersonStateRow): GovernorCity[] {
  const m = governorMandate(ctx, p.id);
  if (!m) return [];
  return Object.entries(st.story?.municipios ?? {})
    .filter(([id]) => ufOfMunicipality(id) === m.geo)
    .map(([id, tie]) => ({ id, name: cityName(ctx.s, id) ?? id, tie, label: tieLabel(tie.rel) }))
    .sort((a, b) => b.tie.rel - a.tie.rel || a.name.localeCompare(b.name, "pt-BR"));
}

/** Uma cidade do estado na tela do governador: prefeitura, relação e problemas (só depois de conhecer). */
export function governorCityView(ctx: Ctx, p: PersonRow, st: PersonStateRow, raw: string) {
  const city = cityOfState(ctx, p, raw);
  const now = city ? cityNow(ctx.s, city) : null;
  if (!city || !now) return null;
  const tie = st.story?.municipios?.[city] ?? null;
  const mayor = now.mayor?.personId ? ctx.person(now.mayor.personId) : undefined;
  // o nome de quem governa só aparece quando é jogador ou personagem fictício
  const name = mayor ? (mayor.kind === "PLAYER" || canAct(mayor) ? mayor.name : null) : now.mayor?.simulated ? now.mayor.name : null;
  const rel = tie?.rel ?? startRel(ctx, p, now);
  return {
    id: city,
    name: now.name,
    electorate: now.electorate,
    mayor: name,
    party: now.mayor?.partyLabel ?? null,
    player: mayor?.kind === "PLAYER",
    rel,
    label: tieLabel(rel),
    tie,
    indicators: tie?.known ? cityIndicators(ctx.s, city) : null,
    /** até quando vale a visita mais recente (null: já dá para voltar) */
    visitAgain: tie?.visited && tie.visited > addDays(ctx.date, -VISIT_WAIT) ? addDays(tie.visited, VISIT_WAIT) : null,
  };
}
