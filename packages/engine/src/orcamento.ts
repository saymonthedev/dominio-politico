import type { ActionDef } from "./actions";
import { bumpApproval } from "./approval";
import { formatDatePt, type ISODate } from "./calendar";
import { boostLocal, bumpLocalDebt, improveIndicator, wealthFactor, type IndicatorArea } from "./economia-local";
import { priceLevelAt } from "./finance";
import { UFS } from "./geo";
import { executiveMandate } from "./plenario";
import type { Ctx, WorldState } from "./state";
import { storyOf } from "./story/state";
import type { MandateRow, PersonRow, PersonStateRow } from "./types";

/**
 * Orçamento do Executivo (sugestão do jogador Rian Andrade, 23/11): quem governa recebe uma verba
 * de investimento por ano, proporcional ao eleitorado da cidade, do estado ou do país, e escolhe
 * onde investir. Cada área rende aprovação e nome (com retorno menor quando se insiste na mesma
 * área). Gastar acima do orçamento põe as contas no vermelho: a aprovação cai todo mês e, no fim do
 * ano, o Tribunal de Contas julga as contas; rejeitadas, viram motivo de impeachment.
 */

export type BudgetArea = "saude" | "educacao" | "obras" | "seguranca" | "social" | "cultura";

export const BUDGET_AREAS: Record<BudgetArea, { label: string; approval: number; reach: number }> = {
  saude: { label: "Saúde", approval: 1.2, reach: 0.004 },
  educacao: { label: "Educação", approval: 1.1, reach: 0.004 },
  obras: { label: "Obras e infraestrutura", approval: 0.9, reach: 0.008 },
  seguranca: { label: "Segurança", approval: 1.0, reach: 0.005 },
  social: { label: "Assistência social", approval: 1.0, reach: 0.004 },
  cultura: { label: "Cultura, esporte e lazer", approval: 0.6, reach: 0.003 },
};

/** Área do orçamento → indicador do lugar que ela melhora (economia-local.ts). */
export const AREA_INDICATOR: Partial<Record<BudgetArea, IndicatorArea>> = { saude: "saude", educacao: "educacao", obras: "infra" };

export interface BudgetState {
  year: number;
  /** verba de investimento do ano (R$ do ano), com o que veio de fora */
  total: number;
  /** emendas e repasses do estado que chegaram no ano, já carimbados */
  extra?: number;
  /** investido em cada área (inclui o que passou do orçamento) */
  spent: Partial<Record<BudgetArea, number>>;
  /** quanto passou do orçamento */
  over: number;
  /** o Tribunal de Contas já alertou neste ano */
  alerted?: boolean;
}

type ExecOffice = "PREFEITO" | "GOVERNADOR" | "PRESIDENTE";
/** R$ de 2026 por eleitor, por ano */
const PER_VOTER: Record<ExecOffice, number> = { PREFEITO: 120, GOVERNADOR: 150, PRESIDENTE: 300 };

const spentOf = (b: BudgetState) => Object.values(b.spent).reduce((s, v) => s + (v ?? 0), 0);
export const fmtBudget = (v: number) => (v >= 1e9 ? `R$ ${(v / 1e9).toFixed(1).replace(".", ",")} bi` : v >= 1e6 ? `R$ ${(v / 1e6).toFixed(1).replace(".", ",")} mi` : `R$ ${Math.round(v).toLocaleString("pt-BR")}`);

function electorateOf(s: Pick<WorldState, "cities">, m: Pick<MandateRow, "office_code" | "geo">): number {
  if (m.office_code === "PREFEITO") return s.cities?.get(m.geo)?.electorate ?? 100_000;
  if (m.office_code === "GOVERNADOR") return UFS.find((u) => u.code === m.geo)?.electorate ?? 3_000_000;
  return UFS.reduce((sum, u) => sum + u.electorate, 0);
}

/** A verba do ano para o mandato (R$ do ano): eleitorado, preços e a riqueza do lugar (economia-local.ts). */
export function yearlyBudget(ctx: Ctx, m: Pick<MandateRow, "office_code" | "geo">, date: ISODate = ctx.date): number {
  const per = PER_VOTER[m.office_code as ExecOffice];
  if (!per) return 0;
  return Math.round((electorateOf(ctx.s, m) * per * priceLevelAt(ctx, date) * wealthFactor(ctx.s, m.geo)) / 1000) * 1000;
}

/** O orçamento do ano de quem governa (cria o do ano novo e julga as contas do ano que passou). */
export function budgetOf(ctx: Ctx, p: PersonRow, st: PersonStateRow): BudgetState | null {
  const m = executiveMandate(ctx, p.id);
  if (!m) return null;
  const y = Number(ctx.date.slice(0, 4));
  const story = storyOf(st, p, ctx.date);
  const prev = story.orcamento;
  if (prev && prev.year === y) return prev;
  if (prev && prev.year < y) judgeAccounts(ctx, p, st, prev);
  const b: BudgetState = { year: y, total: yearlyBudget(ctx, m), spent: {}, over: 0 };
  story.orcamento = b;
  return b;
}

/** Para as telas: o orçamento do ano sem mexer em nada. */
export function budgetView(ctx: Ctx, p: PersonRow, st: PersonStateRow) {
  const m = executiveMandate(ctx, p.id);
  if (!m) return null;
  const y = Number(ctx.date.slice(0, 4));
  const b = st.story?.orcamento?.year === y ? st.story.orcamento : { year: y, total: yearlyBudget(ctx, m), spent: {}, over: 0 };
  const spent = spentOf(b);
  return {
    year: y,
    total: b.total,
    spent,
    left: Math.max(0, b.total - spent),
    over: b.over,
    areas: (Object.keys(BUDGET_AREAS) as BudgetArea[]).map((id) => ({ id, label: BUDGET_AREAS[id].label, amount: b.spent[id] ?? 0 })),
    rejectedYear: typeof st.story?.flags?.contas_rejeitadas === "number" ? (st.story.flags.contas_rejeitadas as number) : null,
    extra: b.extra ?? 0,
    fmt: fmtBudget,
  };
}

/** Gasta da verba do ano numa área; o que passa do que havia fica no vermelho. */
export function spendBudget(b: BudgetState, area: BudgetArea, amount: number): { over: number; before: number } {
  const before = b.spent[area] ?? 0;
  const left = Math.max(0, b.total - spentOf(b));
  const over = Math.max(0, amount - left);
  b.spent[area] = before + amount;
  b.over += over;
  return { over, before };
}

/**
 * Dinheiro carimbado que chega de fora (emenda parlamentar ou repasse do estado): soma no orçamento já
 * investido na área, melhora o indicador do lugar e rende aprovação conforme o tamanho perto da verba do ano.
 */
export function receiveEarmark(
  ctx: Ctx,
  p: PersonRow,
  st: PersonStateRow,
  area: BudgetArea,
  value: number,
  cause: string,
  approve: (delta: number, cause: string) => void = (delta, why) => void bumpApproval(p, st, ctx.date, delta, why),
): number {
  const m = executiveMandate(ctx, p.id);
  const b = budgetOf(ctx, p, st);
  if (!m || !b || value <= 0) return 0;
  const share = value / Math.max(1, b.total - (b.extra ?? 0));
  b.total += value;
  b.extra = (b.extra ?? 0) + value;
  b.spent[area] = (b.spent[area] ?? 0) + value;
  const gain = Math.max(0.6, Math.min(2.2, 0.5 + share * 4));
  approve(gain, cause);
  const indicator = AREA_INDICATOR[area];
  if (indicator) improveIndicator(ctx, m.geo, indicator, Math.min(5, 1 + share * 8));
  boostLocal(ctx, m.geo, Math.min(0.5, 0.05 + share));
  ctx.save("person_states", st);
  return gain;
}

/** Fim do ano: o Tribunal de Contas julga as contas do orçamento que passou. */
function judgeAccounts(ctx: Ctx, p: PersonRow, st: PersonStateRow, b: BudgetState): void {
  const spent = spentOf(b);
  const story = storyOf(st, p, ctx.date);
  // o que passou do orçamento vira dívida do lugar; ano fechado no azul abate um pouco
  const geo = executiveMandate(ctx, p.id)?.geo;
  if (geo && b.total > 0) bumpLocalDebt(ctx, geo, b.over > 0 ? Math.min(25, (b.over / b.total) * 30) : -1.5);
  let title: string;
  let body: string;
  if (b.total > 0 && b.over > b.total * 0.25) {
    story.flags.contas_rejeitadas = b.year;
    bumpApproval(p, st, ctx.date, -4, `Contas de ${b.year} rejeitadas`);
    title = `Contas de ${b.year} rejeitadas`;
    body = `O Tribunal de Contas rejeitou as contas de ${b.year}: o governo gastou ${fmtBudget(b.over)} acima do orçamento. A aprovação caiu, e a oposição pode usar isso num pedido de impeachment.`;
  } else if (b.over > 0) {
    bumpApproval(p, st, ctx.date, -1.5, `Contas de ${b.year} aprovadas com ressalvas`);
    title = `Contas de ${b.year} aprovadas com ressalvas`;
    body = `O Tribunal de Contas aprovou as contas de ${b.year} com ressalvas: o governo gastou ${fmtBudget(b.over)} acima do orçamento.`;
  } else if (spent >= b.total * 0.7) {
    bumpApproval(p, st, ctx.date, 1, `Contas de ${b.year} aprovadas, com obras entregues`);
    title = `Contas de ${b.year} aprovadas`;
    body = `O Tribunal de Contas aprovou as contas de ${b.year}: ${fmtBudget(spent)} investidos, dentro do orçamento.`;
  } else if (spent < b.total * 0.3) {
    bumpApproval(p, st, ctx.date, -1, `Governo parado em ${b.year}`);
    title = `Governo parado em ${b.year}`;
    body = `O ano terminou com só ${fmtBudget(spent)} investidos de ${fmtBudget(b.total)}: o dinheiro ficou na gaveta, e a população percebeu.`;
  } else {
    title = `Contas de ${b.year} aprovadas`;
    body = `O Tribunal de Contas aprovou as contas de ${b.year}: ${fmtBudget(spent)} investidos de ${fmtBudget(b.total)}.`;
  }
  ctx.notify(p.id, title, body, "/jogo/governo");
}

/** Rejeição das contas nos últimos 12 meses (motivo de impeachment). */
export function accountsRejected(st: Pick<PersonStateRow, "story"> | undefined, date: ISODate): boolean {
  const y = st?.story?.flags?.contas_rejeitadas;
  return typeof y === "number" && y >= Number(date.slice(0, 4)) - 1;
}

/** Dia 1: contas no vermelho pesam na aprovação; o Tribunal de Contas alerta uma vez; ano novo, julgamento. */
export function monthlyBudgets(ctx: Ctx): void {
  for (const p of ctx.t.persons.values()) {
    if (p.kind !== "PLAYER" || p.status !== "ACTIVE" || !p.office_code) continue;
    const st = ctx.pstate(p.id);
    if (!st) continue;
    const b = budgetOf(ctx, p, st);
    if (!b) continue;
    if (b.over > 0 && b.total > 0) {
      const share = b.over / b.total;
      bumpApproval(p, st, ctx.date, -Math.min(2, share * 4), "Contas do governo no vermelho");
      if (share > 0.15 && !b.alerted) {
        b.alerted = true;
        ctx.notify(p.id, "Alerta do Tribunal de Contas", `O governo já gastou ${fmtBudget(b.over)} acima do orçamento de ${b.year}. Se passar de um quarto da verba até o fim do ano, as contas podem ser rejeitadas.`, "/jogo/governo");
      }
    }
    ctx.save("person_states", st);
  }
}

export const BUDGET_ACTIONS: ActionDef[] = [
  {
    id: "investir_orcamento",
    label: "Investir o orçamento",
    description:
      "Escolher onde vai a verba de investimento do ano: saúde, educação, obras, segurança, assistência social ou cultura. Investir rende aprovação e nome; passar do orçamento põe as contas no vermelho e o Tribunal de Contas pode rejeitá-las (sugestão do jogador Rian Andrade).",
    category: "MANDATO",
    energy: 10,
    params: [
      { name: "area", label: "Área", type: "choice", options: (Object.keys(BUDGET_AREAS) as BudgetArea[]).map((id) => ({ value: id, label: BUDGET_AREAS[id].label })) },
      {
        name: "share",
        label: "Quanto",
        type: "choice",
        options: [
          { value: "5", label: "5% da verba do ano" },
          { value: "10", label: "10% da verba do ano" },
          { value: "20", label: "20% da verba do ano" },
        ],
      },
    ],
    available: (ctx, p) => (executiveMandate(ctx, p.id) ? null : "Disponível para prefeito, governador e presidente."),
    run: ({ ctx, p, st, params }) => {
      const area = params.area as BudgetArea;
      const info = BUDGET_AREAS[area];
      const pct = Number(params.share);
      if (!info || ![5, 10, 20].includes(pct)) return { ok: false, message: "Escolha a área e quanto investir." };
      const b = budgetOf(ctx, p, st)!;
      const amount = Math.round((b.total * pct) / 100);
      const { over, before } = spendBudget(b, area, amount);
      // retorno menor quando se insiste na mesma área; o que passa do orçamento rende menos
      const repeat = 1 / (1 + (before / Math.max(1, b.total)) * 5);
      const gain = (pct / 10) * info.approval * repeat * (over > 0 ? 0.6 : 1);
      bumpApproval(p, st, ctx.date, gain, `Investimento em ${info.label.toLowerCase()}`);
      st.reach[p.uf] = Math.min(1, (st.reach[p.uf] ?? 0) + info.reach * (pct / 10) * repeat);
      // o investimento melhora o indicador da área e movimenta a economia do lugar
      const geo = executiveMandate(ctx, p.id)!.geo;
      const indicator = AREA_INDICATOR[area];
      if (indicator) improveIndicator(ctx, geo, indicator, (pct / 10) * 1.2 * repeat);
      boostLocal(ctx, geo, (pct / 10) * 0.12 * repeat);
      const rest = Math.max(0, b.total - spentOf(b));
      return {
        ok: true,
        message: `${fmtBudget(amount)} investidos em ${info.label.toLowerCase()} (${pct}% da verba de ${b.year}). ${over > 0 ? `Atenção: ${fmtBudget(over)} passaram do orçamento; as contas ficaram no vermelho e o Tribunal de Contas acompanha.` : `Ainda há ${fmtBudget(rest)} para investir até ${formatDatePt(`${b.year}-12-31`)}.`}`,
      };
    },
  },
];
