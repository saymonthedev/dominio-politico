import type { ActionDef, ActionResult } from "./actions";
import { bumpApproval } from "./approval";
import { addDays, formatDatePt } from "./calendar";
import { cityName } from "./cities";
import { boostLocal, improveIndicator } from "./economia-local";
import { cityChoices } from "./forca";
import { activeProposals, newProposal, PROPOSAL_BY_ID } from "./gabinete";
import { isMunicipality, UF_BY_CODE, UFS } from "./geo";
import { cityHousing } from "./housing";
import { moderateText } from "./news/moderation";
import { AREA_INDICATOR, BUDGET_AREAS, budgetOf, budgetView, fmtBudget, spendBudget, type BudgetArea } from "./orcamento";
import { executiveMandate } from "./plenario";
import type { Ctx } from "./state";
import { scheduleStory } from "./story/state";
import type { Proposal } from "./story/types";
import type { MandateRow, PersonRow, PersonStateRow } from "./types";
import { addBase } from "./votacao";

/**
 * Obras que o próprio governo inventa (sugestão do jogador Pietro Brasil): prefeito, governador ou
 * presidente dá o nome da obra, escolhe a área, o tamanho e o lugar. O dinheiro sai da verba do ano e a
 * obra anda pelas mesmas etapas das que chegam ao gabinete: projeto, licitação, canteiro e entrega.
 *
 * Toda obra entregue (inventada ou pedida) também mexe no lugar: o indicador da área melhora, a economia
 * local cresce mais por alguns meses e quem governa ganha base na cidade.
 */

export type WorkSize = "PEQUENA" | "MEDIA" | "GRANDE";

export const WORK_SIZES: Record<WorkSize, { label: string; share: number; impact: number; difficulty: number; scale: number }> = {
  PEQUENA: { label: "Pequena", share: 0.03, impact: 2.5, difficulty: 0.35, scale: 0.7 },
  MEDIA: { label: "Média", share: 0.08, impact: 4.5, difficulty: 0.5, scale: 1 },
  GRANDE: { label: "Grande", share: 0.18, impact: 7, difficulty: 0.65, scale: 1.6 },
};

/** Quantas obras próprias podem andar ao mesmo tempo. */
export const MAX_OWN_WORKS = 3;

const AREA_SEGMENT: Record<BudgetArea, string> = { saude: "aposentados", educacao: "trabalhadores_formais", obras: "trabalhadores_formais", seguranca: "classe_media", social: "informais", cultura: "jovens_urbanos" };
/** Tema do pedido que chegou ao gabinete → área. */
const THEME_AREA: Record<string, BudgetArea> = { infraestrutura: "obras", transporte: "obras", "economia local": "obras", saúde: "saude", educação: "educacao", segurança: "seguranca", moradia: "social" };

const OWN = "obra_livre:";
export const ownWorks = (st: PersonStateRow): Proposal[] => activeProposals(st).filter((x) => x.own);

/** Área de uma obra: a escolhida por quem propôs ou a do tema do pedido. */
export function workArea(prop: Pick<Proposal, "tpl">): BudgetArea {
  if (prop.tpl.startsWith(OWN)) return prop.tpl.slice(OWN.length) as BudgetArea;
  return THEME_AREA[PROPOSAL_BY_ID[prop.tpl]?.theme ?? ""] ?? "obras";
}

/** Onde a obra fica: o lugar gravado nela, a cidade do nome (governo do estado) ou o lugar do mandato. */
function workGeo(ctx: Ctx, m: Pick<MandateRow, "office_code" | "geo">, prop: Proposal): string {
  if (prop.geo) return prop.geo;
  if (m.office_code === "GOVERNADOR" && prop.bairro) for (const c of ctx.s.cities?.values() ?? []) if (c.uf === m.geo && c.name === prop.bairro) return c.id;
  return m.geo;
}

/** Obra entregue: melhora o indicador da área, movimenta a economia do lugar e deixa base na cidade. */
export function deliverWork(ctx: Ctx, p: PersonRow, st: PersonStateRow, prop: Proposal): void {
  const m = executiveMandate(ctx, p.id);
  if (!m) return;
  const geo = workGeo(ctx, m, prop);
  const indicator = AREA_INDICATOR[workArea(prop)];
  if (indicator) improveIndicator(ctx, geo, indicator, prop.impact * 1.1);
  boostLocal(ctx, geo, prop.impact * 0.09);
  if (isMunicipality(geo)) {
    addBase(st, geo, prop.impact * 0.25);
    if (m.office_code === "GOVERNADOR") boostLocal(ctx, m.geo, prop.impact * 0.03);
  }
}

/** Lugares para a obra: bairros (prefeitura), cidades (governo do estado) ou estados (Presidência). */
export function workPlaces(ctx: Ctx, p: PersonRow): Array<{ value: string; label: string }> {
  const m = executiveMandate(ctx, p.id);
  if (!m) return [];
  if (m.office_code === "PREFEITO") return [{ value: "todo", label: "A cidade inteira" }, ...cityHousing(ctx.s, m.geo).bairros.slice(0, 60).map((b) => ({ value: b.name, label: b.name }))];
  if (m.office_code === "GOVERNADOR") return [{ value: "todo", label: "O estado inteiro" }, ...cityChoices(ctx.s, m.geo, { limit: 80 })];
  return [{ value: "todo", label: "O país inteiro" }, ...UFS.map((u) => ({ value: u.code, label: u.name }))];
}

/** Tamanhos com o custo de cada um, para a tela. */
export function workSizeOptions(ctx: Ctx, p: PersonRow, st: PersonStateRow): Array<{ value: string; label: string }> {
  const total = budgetView(ctx, p, st)?.total ?? 0;
  return (Object.keys(WORK_SIZES) as WorkSize[]).map((k) => ({ value: k, label: `${WORK_SIZES[k].label}: ${fmtBudget(total * WORK_SIZES[k].share)} (${Math.round(WORK_SIZES[k].share * 100)}% da verba do ano)` }));
}

const proporObra: ActionDef = {
  id: "propor_obra",
  label: "Propor uma obra do seu jeito",
  description: "Dê o nome da obra que você quiser, escolha a área, o tamanho e o lugar. O dinheiro sai da verba do ano e a obra passa por projeto, licitação e canteiro até a entrega (sugestão do jogador Pietro Brasil).",
  category: "MANDATO",
  energy: 12,
  params: [
    { name: "titulo", label: "Nome da obra (ex.: Ponte sobre o rio, Hospital da Criança)", type: "text" },
    { name: "area", label: "Área", type: "choice", options: (Object.keys(BUDGET_AREAS) as BudgetArea[]).map((id) => ({ value: id, label: BUDGET_AREAS[id].label })) },
    { name: "porte", label: "Tamanho", type: "work_size" },
    { name: "lugar", label: "Onde", type: "work_place" },
  ],
  available: (ctx, p, st) => {
    if (!executiveMandate(ctx, p.id)) return "Disponível para prefeito, governador e presidente.";
    return ownWorks(st).length >= MAX_OWN_WORKS ? `Já há ${MAX_OWN_WORKS} obras suas em andamento: entregue uma antes.` : null;
  },
  run: ({ ctx, p, st, params, rng }): ActionResult => {
    const m = executiveMandate(ctx, p.id)!;
    const area = params.area as BudgetArea;
    const size = WORK_SIZES[params.porte as WorkSize];
    const place = workPlaces(ctx, p).find((x) => x.value === params.lugar);
    if (!BUDGET_AREAS[area] || !size || !place) return { ok: false, message: "Escolha a área, o tamanho e o lugar da obra." };
    const name = (params.titulo ?? "").trim().replace(/\s+/g, " ");
    const mod = moderateText(name, { minLength: 5, maxLength: 80 });
    if (!mod.ok) return { ok: false, message: `Nome da obra recusado: ${mod.reason}` };
    const all = place.value === "todo";
    const geo = m.office_code === "PREFEITO" || all ? m.geo : place.value;
    const where = all ? null : m.office_code === "GOVERNADOR" ? cityName(ctx.s, place.value) : m.office_code === "PRESIDENTE" ? UF_BY_CODE[place.value]?.name : place.value;
    const b = budgetOf(ctx, p, st)!;
    const amount = Math.round((b.total * size.share) / 1000) * 1000;
    const { over } = spendBudget(b, area, amount);
    const title = `${name.replace(/^./, (x) => x.toUpperCase())}${where && !name.toLowerCase().includes(where.toLowerCase()) ? ` (${where})` : ""}`;
    const prop = newProposal(ctx, p, st, { tpl: `${OWN}${area}`, title, kind: "OBRA", from: "Sua equipe", place: where ?? null, segment: AREA_SEGMENT[area], impact: size.impact, difficulty: size.difficulty }, "ESTUDO", Math.round(rng.int(18, 32) * size.scale));
    prop.own = true;
    prop.scale = size.scale;
    prop.geo = geo;
    scheduleStory(st, "gab_licitacao", prop.next!, { pid: prop.id });
    bumpApproval(p, st, ctx.date, 0.4, `Anunciou a obra: ${title}`);
    const days = Math.round((25 + 105 + 20) * size.scale);
    return {
      ok: true,
      message: `${title}: projeto encomendado por ${fmtBudget(amount)}. A licitação começa em ${formatDatePt(prop.next!)} e a entrega é esperada por volta de ${formatDatePt(addDays(ctx.date, days))}.${over > 0 ? ` Atenção: ${fmtBudget(over)} passaram do orçamento do ano.` : ""}`,
    };
  },
};

export const WORK_ACTIONS: ActionDef[] = [proporObra];
