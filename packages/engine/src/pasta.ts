import type { ActionDef, ActionResult } from "./actions";
import { nudgeRelationship, relationshipScore } from "./affiliation";
import { addDays, diffDays, formatDatePt, type ISODate } from "./calendar";
import { boostLocal, improveIndicator, type IndicatorArea } from "./economia-local";
import type { SecretariaState } from "./entre-eleicoes";
import { genderOf } from "./gender";
import { moderateText } from "./news/moderation";
import { basePostId } from "./secretariado";
import type { Ctx } from "./state";
import { scheduleStory, storyOf } from "./story/state";
import type { PersonRow, PersonStateRow } from "./types";

/**
 * O trabalho de quem comanda uma secretaria ou um ministério (sugestão do jogador khyu Araújo): cada pasta
 * tem os próprios programas, o jogador pode levar um projeto seu ao governante, brigar por verba e cuidar
 * do dia a dia. O desempenho da pasta (0 a 100) sobe com entregas e cai sozinho: quem entrega ganha nome e
 * espaço; quem some é demitido.
 */

export type PastaTheme =
  | "saude" | "educacao" | "obras" | "fazenda" | "social" | "administracao" | "casa_civil" | "seguranca" | "planejamento"
  | "justica" | "defesa" | "exteriores" | "agricultura" | "trabalho" | "energia" | "transportes" | "ambiente";

export interface PastaProgram {
  id: string;
  /** programa do catálogo, ou "proprio" */
  tpl: string;
  title: string;
  on: ISODate;
  due: ISODate;
  /** dificuldade 0-1 */
  hard: number;
  /** quanto o público gosta (aprovação para o governo, nome para quem comanda) */
  pop: number;
  area?: IndicatorArea;
  /** quantas vezes o prazo já mudou */
  late?: number;
}

interface ProgramTpl {
  id: string;
  title: string;
  text: string;
  days: [number, number];
  hard: number;
  pop: number;
  area?: IndicatorArea;
}

const t = (id: string, title: string, text: string, days: [number, number], hard: number, pop: number, area?: IndicatorArea): ProgramTpl => ({ id, title, text, days, hard, pop, area });

/** Os programas de cada pasta. */
export const PROGRAMS: Record<PastaTheme, ProgramTpl[]> = {
  saude: [
    t("mutirao", "Mutirão de cirurgias", "Centros cirúrgicos abertos à noite e no fim de semana para reduzir a fila.", [60, 90], 0.45, 2.2, "saude"),
    t("noite", "Postos abertos até as 22h", "Quem trabalha o dia inteiro consegue consulta sem faltar ao serviço.", [45, 70], 0.3, 1.6, "saude"),
    t("remedio", "Remédio na porta de casa", "Idosos e doentes crônicos recebem em casa os remédios de uso contínuo.", [50, 80], 0.35, 1.7, "saude"),
  ],
  educacao: [
    t("ler", "Toda criança lendo aos 7 anos", "Reforço no contraturno e material para quem ficou para trás.", [80, 120], 0.45, 1.8, "educacao"),
    t("volta", "De volta à escola", "Equipes vão de casa em casa atrás de quem largou os estudos.", [50, 80], 0.3, 1.4, "educacao"),
    t("merenda", "Merenda comprada do pequeno produtor", "Comida fresca na escola e renda para quem planta na região.", [45, 70], 0.25, 1.5, "educacao"),
  ],
  obras: [
    t("asfalto", "Operação asfalto novo", "Recapeamento das vias com mais acidentes e linhas de ônibus.", [45, 75], 0.3, 1.7, "infra"),
    t("esgoto", "Esgoto ligado de graça", "Obra e ligação sem custo para famílias de baixa renda.", [80, 120], 0.5, 1.8, "infra"),
    t("chuva", "Plano contra alagamentos", "Limpeza de canais e bocas de lobo antes do período de chuvas.", [60, 90], 0.4, 1.5, "infra"),
  ],
  fazenda: [
    t("acordo", "Acordo de dívidas com desconto", "Famílias e empresas acertam os impostos atrasados em parcelas.", [45, 70], 0.3, 1.3),
    t("nota", "Nota fiscal premiada", "Quem pede a nota concorre a prêmios e ajuda a combater a sonegação.", [50, 80], 0.3, 1.1),
    t("raiox", "Raio-x dos gastos", "Revisão de contratos e aluguéis para sobrar dinheiro para os serviços.", [60, 100], 0.45, 0.9),
  ],
  social: [
    t("cozinha", "Cozinhas comunitárias", "Refeição pronta todo dia nos bairros com mais fome.", [45, 70], 0.3, 1.8),
    t("rua", "Casa primeiro", "Quem vive na rua recebe moradia e acompanhamento antes de qualquer exigência.", [70, 110], 0.5, 1.3),
    t("idosos", "Centros de convivência para idosos", "Atividade física, oficinas e atendimento durante o dia.", [50, 80], 0.3, 1.5, "saude"),
  ],
  administracao: [
    t("balcao", "Balcão único de serviços", "Um endereço e um aplicativo para resolver tudo sem fila.", [60, 90], 0.4, 1.6),
    t("concurso", "Concurso no lugar de indicação", "Vagas de chefia técnica passam a ter prova e entrevista.", [70, 110], 0.45, 1.2),
    t("papel", "Processo sem papel", "Pedidos andam pela internet, com prazo para a resposta.", [50, 80], 0.35, 1.1),
  ],
  casa_civil: [
    t("paradas", "Força-tarefa das obras paradas", "Uma equipe destrava contrato por contrato e publica o andamento.", [70, 110], 0.5, 1.8, "infra"),
    t("metas", "Sala de metas", "Cada pasta responde por três entregas, com data e cobrança semanal.", [45, 70], 0.3, 1),
    t("dialogo", "Mesa permanente de negociação", "Greves e conflitos passam por conversa antes de virar crise.", [50, 80], 0.4, 1.1),
  ],
  seguranca: [
    t("escolar", "Patrulha nas escolas", "Viaturas na entrada e na saída das aulas, com contato direto dos diretores.", [45, 70], 0.3, 1.6),
    t("luz", "Luz e câmeras nos pontos críticos", "Os endereços com mais assaltos ganham iluminação e monitoramento.", [55, 85], 0.35, 1.7),
    t("mulher", "Atendimento 24 horas para mulheres", "Equipe preparada e medida protetiva pedida na hora.", [60, 90], 0.4, 1.6),
  ],
  planejamento: [
    t("claro", "Orçamento em linguagem simples", "Para onde vai cada real, explicado em uma página por área.", [45, 70], 0.3, 1.1),
    t("prazo", "Plano de metas com prazo", "Compromissos de quatro anos, com placar público.", [60, 90], 0.35, 1),
    t("avalia", "Avaliação dos programas", "O que funciona cresce; o que não funciona é redesenhado.", [70, 110], 0.5, 0.9),
  ],
  justica: [
    t("integra", "Polícias trabalhando juntas", "Um centro só para investigar o crime organizado entre estados.", [80, 120], 0.5, 1.9),
    t("mutirao", "Mutirão de acesso à Justiça", "Defensores e juízes atendem nas periferias e no interior.", [50, 80], 0.3, 1.4),
    t("fronteira", "Fronteira vigiada", "Mais equipes e tecnologia contra o tráfico de armas.", [70, 110], 0.5, 1.6),
  ],
  defesa: [
    t("calamidade", "Tropa de apoio a calamidades", "Batalhões prontos para chegar em 24 horas a enchentes e incêndios.", [60, 90], 0.35, 1.7),
    t("norte", "Vigilância da Amazônia", "Mais postos e voos nas áreas de fronteira.", [80, 120], 0.5, 1.4),
    t("oficio", "Quartel que ensina ofício", "Quem presta o serviço militar sai com curso técnico.", [60, 90], 0.3, 1.5),
  ],
  exteriores: [
    t("comercio", "Missão comercial", "Empresas brasileiras de todos os tamanhos em busca de novos mercados.", [45, 75], 0.35, 1.2),
    t("exterior", "Consulado sem fila", "Documento pela internet para brasileiros que vivem fora.", [50, 80], 0.3, 1.1),
    t("vizinhos", "Acordo com os vizinhos", "Obras e energia compartilhadas na América do Sul.", [80, 120], 0.55, 1.3),
  ],
  agricultura: [
    t("credito", "Crédito para o pequeno produtor", "Juro menor e menos papel para quem planta comida.", [45, 75], 0.3, 1.6),
    t("tecnico", "Técnico no campo", "Agrônomos visitam as propriedades e acompanham a safra.", [60, 100], 0.35, 1.4),
    t("estrada", "Estradas da colheita", "Recuperação das vicinais por onde a produção escoa.", [70, 110], 0.45, 1.6, "infra"),
  ],
  trabalho: [
    t("primeiro", "Primeiro emprego", "Incentivo para empresas que contratam quem nunca teve carteira assinada.", [50, 80], 0.35, 1.8),
    t("curso", "Curso rápido com vaga garantida", "Empresas dizem o que falta e a formação sai em oito semanas.", [60, 90], 0.4, 1.6),
    t("resgate", "Combate ao trabalho escravo", "Mais fiscais em campo e apoio a quem é resgatado.", [60, 100], 0.4, 1.4),
  ],
  energia: [
    t("isoladas", "Luz para quem ainda não tem", "Energia solar em comunidades longe da rede.", [70, 110], 0.4, 1.7, "infra"),
    t("telhado", "Painel solar em prédio público", "Escolas e hospitais produzem a própria energia.", [60, 90], 0.35, 1.4),
    t("conta", "Conta de luz com desconto social", "Cadastro automático de quem tem direito e não sabe.", [45, 70], 0.3, 1.9),
  ],
  transportes: [
    t("rodovia", "Rodovia recuperada", "Os trechos com mais mortes recebem obra primeiro.", [80, 120], 0.5, 1.9, "infra"),
    t("curva", "Fim das curvas da morte", "Sinalização, radar educativo e barreiras nos pontos críticos.", [50, 80], 0.3, 1.5),
    t("trilhos", "Trem de passageiros", "Projeto e primeira etapa de uma ligação regional.", [90, 120], 0.6, 1.8, "infra"),
  ],
  ambiente: [
    t("fogo", "Brigada contra queimadas", "Equipes treinadas e aviões prontos antes da seca.", [50, 80], 0.35, 1.6),
    t("nascente", "Nascentes protegidas", "Produtor que preserva a água recebe por isso.", [70, 110], 0.4, 1.4),
    t("parque", "Parques de portas abertas", "Trilhas, segurança e visita de escolas o ano inteiro.", [45, 70], 0.25, 1.4),
  ],
};

/** O problema típico de cada pasta (para a crise da semana e a cobrança do chefe). */
export const PASTA_TROUBLE: Record<PastaTheme, string> = {
  saude: "um hospital ficou sem anestesista e adiou cirurgias",
  educacao: "faltou professor em dezenas de escolas",
  obras: "uma obra entregue há poucos meses rachou",
  fazenda: "o sistema de cobrança mandou boletos errados",
  social: "o cadastro dos benefícios travou e famílias ficaram sem receber",
  administracao: "o sistema de atendimento caiu por três dias",
  casa_civil: "duas pastas brigaram em público pela mesma obra",
  seguranca: "uma onda de assaltos assustou o comércio",
  planejamento: "um erro na conta das metas foi parar nos jornais",
  justica: "uma fuga expôs falhas na segurança dos presídios",
  defesa: "faltou combustível para uma operação de resgate",
  exteriores: "brasileiros ficaram presos em um aeroporto fora do país",
  agricultura: "uma praga atingiu lavouras e o preço da comida subiu",
  trabalho: "o pagamento do seguro-desemprego atrasou",
  energia: "um apagão deixou bairros inteiros no escuro",
  transportes: "um trecho de estrada cedeu com a chuva",
  ambiente: "um vazamento sujou o rio que abastece a região",
};

const THEME_OF: Record<string, PastaTheme> = { infraestrutura: "obras" };

/** O tema da pasta que o jogador comanda. */
export function pastaTheme(sec: Pick<SecretariaState, "office" | "post">): PastaTheme {
  const id = basePostId(sec.office, sec.post) ?? "administracao";
  const theme = THEME_OF[id] ?? id;
  return theme in PROGRAMS ? (theme as PastaTheme) : "administracao";
}

export const MAX_PROGRAMS = 2;
const PROJECT_WAIT = 45;
const BUDGET_WAIT = 75;
export const PASTA_START = 50;

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const r1 = (v: number) => Math.round(v * 10) / 10;

export const pastaOf = (st: Pick<PersonStateRow, "story"> | undefined): SecretariaState | null => st?.story?.secretaria ?? null;
export const perfOf = (sec: SecretariaState): number => sec.perf ?? PASTA_START;

export function perfLabel(v: number): string {
  if (v >= 75) return "excelente";
  if (v >= 55) return "boa";
  if (v >= 38) return "regular";
  if (v >= 22) return "fraca";
  return "em risco";
}

/** Mexe no desempenho da pasta (cada ponto vale menos perto do topo). Devolve a variação de verdade. */
export function bumpPerf(sec: SecretariaState, delta: number): number {
  const before = perfOf(sec);
  sec.perf = r1(clamp(before + (delta > 0 ? delta * clamp(1.3 - before / 100, 0.35, 1) : delta)));
  return r1(sec.perf - before);
}

/** Chance de um programa sair no prazo e funcionando. */
export function programOdds(sec: SecretariaState, prog: Pick<PastaProgram, "hard">, competence: number): number {
  return clamp(0.62 + perfOf(sec) / 260 + (sec.verba ?? 0) * 0.07 + competence * 0.12 - prog.hard * 0.55, 0.15, 0.95);
}

/** O programa ficou pronto no prazo? A mesma resposta para quem perguntar no mesmo dia. */
export function programReady(ctx: Ctx, sec: SecretariaState, prog: PastaProgram, competence: number): boolean {
  return ctx.rng("pasta-prazo", `${prog.id}:${prog.late ?? 0}`).chance(programOdds(sec, prog, competence));
}

/** Marca (ou remarca) o prazo: no dia, o programa fica pronto ou atrasa. */
export function scheduleProgram(st: PersonStateRow, prog: PastaProgram, due: ISODate): void {
  prog.due = due;
  scheduleStory(st, "pasta_entrega", due, { prog: prog.id });
  scheduleStory(st, "pasta_atraso", due, { prog: prog.id });
}

/** O programa entregue mexe no lugar que o governo comanda: indicador, economia local e aprovação de quem nomeou. */
export function programDelivered(ctx: Ctx, sec: SecretariaState, prog: PastaProgram): void {
  if (sec.geo !== "BR") {
    if (prog.area) improveIndicator(ctx, sec.geo, prog.area, prog.pop * 1.6);
    boostLocal(ctx, sec.geo, 0.1 + prog.pop * 0.08);
  }
  const m = ctx.t.mandates.get(sec.mandate);
  if (m) {
    m.approval = clamp(m.approval + prog.pop * 0.8);
    ctx.save("mandates", m);
  }
}

export interface ProgramOption {
  value: string;
  label: string;
  title: string;
  text: string;
  days: [number, number];
}

/** Programas que a pasta pode lançar agora (os em andamento e os entregues há menos de dois anos ficam fora). */
export function programOptions(sec: SecretariaState, date: ISODate): ProgramOption[] {
  const running = new Set((sec.programs ?? []).map((x) => x.tpl));
  return PROGRAMS[pastaTheme(sec)]
    .filter((x) => !running.has(x.id) && !(sec.delivered?.[x.id] && sec.delivered[x.id] > addDays(date, -730)))
    .map((x) => ({ value: x.id, label: `${x.title}: ${x.text}`, title: x.title, text: x.text, days: x.days }));
}

const NO_POST = "Disponível para quem comanda uma secretaria ou um ministério.";
const start = (ctx: Ctx, p: PersonRow, st: PersonStateRow, sec: SecretariaState, prog: Omit<PastaProgram, "id" | "on" | "due">, days: number): PastaProgram => {
  const row: PastaProgram = { ...prog, id: ctx.id("prog", p.id), on: ctx.date, due: ctx.date };
  sec.programs = [...(sec.programs ?? []), row];
  scheduleProgram(st, row, addDays(ctx.date, days));
  return row;
};

const programa: ActionDef = {
  id: "programa_pasta",
  label: "Lançar um programa da pasta",
  description: "Escolha um programa da sua área. Ele leva algumas semanas e chega ao fim com uma entrega, boa ou ruim, conforme o desempenho da pasta (sugestão do jogador khyu Araújo).",
  category: "PASTA",
  energy: 14,
  params: [{ name: "programa", label: "Programa", type: "portfolio_program" }],
  available: (ctx, _p, st) => {
    const sec = pastaOf(st);
    if (!sec) return NO_POST;
    if ((sec.programs?.length ?? 0) >= MAX_PROGRAMS) return `A equipe já toca ${MAX_PROGRAMS} programas: espere uma entrega.`;
    if (st.political_capital < 3) return "Capital político insuficiente (3).";
    return programOptions(sec, ctx.date).length ? null : "Todos os programas da pasta já foram lançados: leve um projeto seu ao governante.";
  },
  run: ({ ctx, p, st, params, rng }): ActionResult => {
    const sec = pastaOf(st)!;
    const tpl = PROGRAMS[pastaTheme(sec)].find((x) => x.id === params.programa);
    if (!tpl || !programOptions(sec, ctx.date).some((x) => x.value === tpl.id)) return { ok: false, message: "Escolha um programa da lista." };
    st.political_capital = clamp(st.political_capital - 3);
    const row = start(ctx, p, st, sec, { tpl: tpl.id, title: tpl.title, hard: tpl.hard, pop: tpl.pop, area: tpl.area }, rng.int(tpl.days[0], tpl.days[1]));
    bumpPerf(sec, 2);
    return { ok: true, message: `${tpl.title}: programa lançado. ${tpl.text} A entrega está prevista para ${formatDatePt(row.due)}.` };
  },
};

const projeto: ActionDef = {
  id: "projeto_pasta",
  label: "Propor um projeto seu",
  description: "Crie o próprio projeto para a pasta e leve à mesa de quem nomeou você. A boa relação e o desempenho ajudam na resposta; aprovado, ele vira programa.",
  category: "PASTA",
  energy: 10,
  params: [{ name: "titulo", label: "Nome do projeto", type: "text" }],
  available: (ctx, _p, st) => {
    const sec = pastaOf(st);
    if (!sec) return NO_POST;
    if ((sec.programs?.length ?? 0) >= MAX_PROGRAMS) return `A equipe já toca ${MAX_PROGRAMS} programas: espere uma entrega.`;
    return sec.pitch && sec.pitch > addDays(ctx.date, -PROJECT_WAIT) ? `Você levou um projeto em ${formatDatePt(sec.pitch)}. O próximo, a partir de ${formatDatePt(addDays(sec.pitch, PROJECT_WAIT))}.` : null;
  },
  run: ({ ctx, p, st, params, rng }): ActionResult => {
    const sec = pastaOf(st)!;
    const name = (params.titulo ?? "").trim().replace(/\s+/g, " ").replace(/^./, (x) => x.toUpperCase());
    const mod = moderateText(name, { minLength: 5, maxLength: 80 });
    if (!mod.ok) return { ok: false, message: `Nome do projeto recusado: ${mod.reason}` };
    sec.pitch = ctx.date;
    const chance = clamp(0.4 + relationshipScore(ctx, p.id, sec.by) / 220 + perfOf(sec) / 320 + st.political_capital / 600, 0.15, 0.92);
    if (!rng.chance(chance)) {
      const why = rng.pick(["pediu números de quanto custa e quem ganha", "disse que o ano não comporta mais uma despesa", "gostou da ideia, mas quer ver a pasta andar antes"]);
      return { ok: true, message: `${name}: ${sec.byName} ouviu e ${why}. Você pode levar outro projeto em ${PROJECT_WAIT} dias.` };
    }
    const row = start(ctx, p, st, sec, { tpl: "proprio", title: name, hard: 0.45, pop: 2.1 }, rng.int(60, 100));
    st.political_capital = clamp(st.political_capital + 1);
    bumpPerf(sec, 4);
    return { ok: true, message: `${name}: ${sec.byName} aprovou. O projeto é seu, com entrega prevista para ${formatDatePt(row.due)}.` };
  },
};

type Desk = "PONTA" | "EQUIPE" | "IMPRENSA" | "CHEFE";
const DESKS: Array<{ value: Desk; label: string }> = [
  { value: "PONTA", label: "Visitar quem usa e quem trabalha no serviço" },
  { value: "EQUIPE", label: "Cobrar resultados da equipe" },
  { value: "IMPRENSA", label: "Explicar o trabalho da pasta na imprensa" },
  { value: "CHEFE", label: "Despachar com quem nomeou você" },
];

const agenda: ActionDef = {
  id: "agenda_pasta",
  label: "Trabalhar na pasta",
  description: "O dia a dia de quem comanda: ir à ponta, cobrar a equipe, falar com a imprensa ou despachar com o governante.",
  category: "PASTA",
  energy: 9,
  params: [{ name: "tipo", label: "O que fazer", type: "choice", options: DESKS }],
  available: (_ctx, _p, st) => (pastaOf(st) ? null : NO_POST),
  run: ({ ctx, p, st, params, dr }): ActionResult => {
    const sec = pastaOf(st)!;
    const f = dr("agenda_pasta");
    const plus = (v: number) => `${v >= 0 ? "+" : ""}${v.toLocaleString("pt-BR")}`;
    if (params.tipo === "PONTA") {
      const d = bumpPerf(sec, 3.5 * f);
      p.reputation = clamp(p.reputation + 0.5 * f);
      st.reach[p.uf] = Math.min(0.98, (st.reach[p.uf] ?? 0) + 0.004 * f);
      return { ok: true, message: `Você passou o dia onde o serviço acontece e voltou com uma lista do que falta. Desempenho da pasta: ${plus(d)}.` };
    }
    if (params.tipo === "EQUIPE") {
      const d = bumpPerf(sec, 5 * f);
      return { ok: true, message: `Reunião de resultados com cada área, prazo por prazo. Desempenho da pasta: ${plus(d)}.` };
    }
    if (params.tipo === "IMPRENSA") {
      const good = perfOf(sec) >= 40;
      p.visibility = clamp(p.visibility + 3 * f);
      st.reach[p.uf] = Math.min(0.98, (st.reach[p.uf] ?? 0) + 0.007 * f);
      p.reputation = clamp(p.reputation + (good ? 0.4 : -0.5) * f);
      return { ok: true, message: good ? "Você mostrou os números da pasta e saiu bem na entrevista. Mais gente conhece o seu nome." : "Você falou da pasta, mas as perguntas foram sobre o que não anda. Mais gente conhece o seu nome, nem sempre pelo melhor motivo." };
    }
    if (params.tipo === "CHEFE") {
      const score = nudgeRelationship(ctx, p.id, sec.by, 4 * f);
      nudgeRelationship(ctx, sec.by, p.id, 4 * f);
      st.political_capital = clamp(st.political_capital + f);
      return { ok: true, message: `Despacho com ${sec.byName}: pendências resolvidas e confiança em alta (relação ${Math.round(score)}).` };
    }
    return { ok: false, message: "Escolha o que fazer na pasta." };
  },
};

const verba: ActionDef = {
  id: "verba_pasta",
  label: "Brigar por mais verba",
  description: "Dispute dinheiro com as outras pastas. Cada reforço aumenta a chance de os programas darem certo até o fim do ano (no máximo três).",
  category: "PASTA",
  energy: 10,
  available: (ctx, _p, st) => {
    const sec = pastaOf(st);
    if (!sec) return NO_POST;
    if (st.political_capital < 5) return "Capital político insuficiente (5).";
    if ((sec.verba ?? 0) >= 3) return "A pasta já tem o reforço máximo deste ano.";
    return sec.asked && sec.asked > addDays(ctx.date, -BUDGET_WAIT) ? `Você pediu verba em ${formatDatePt(sec.asked)}. Novo pedido a partir de ${formatDatePt(addDays(sec.asked, BUDGET_WAIT))}.` : null;
  },
  run: ({ ctx, p, st, rng }): ActionResult => {
    const sec = pastaOf(st)!;
    sec.asked = ctx.date;
    st.political_capital = clamp(st.political_capital - 5);
    const chance = clamp(0.35 + relationshipScore(ctx, p.id, sec.by) / 200 + perfOf(sec) / 260, 0.12, 0.9);
    if (!rng.chance(chance)) return { ok: true, message: `A área econômica bateu o pé, e ${sec.byName} não quis comprar a briga. A pasta segue com o que tem.` };
    sec.verba = (sec.verba ?? 0) + 1;
    bumpPerf(sec, 3);
    return { ok: true, message: `Verba liberada: a pasta tem ${sec.verba === 1 ? "um reforço" : `${sec.verba} reforços`} no orçamento deste ano, e os programas ficam mais seguros.` };
  },
};

export const PORTFOLIO_ACTIONS: ActionDef[] = [programa, projeto, agenda, verba];

export function portfolioParamOptions(ctx: Ctx, st: PersonStateRow, type: string): Array<{ value: string; label: string }> | undefined {
  if (type !== "portfolio_program") return undefined;
  const sec = pastaOf(st);
  return sec ? programOptions(sec, ctx.date).map(({ value, label }) => ({ value, label })) : [];
}

/**
 * Dia 1 de quem comanda uma pasta: o desempenho cai um pouco sozinho, rende (ou custa) nome e relação com
 * quem nomeou, e a pasta abandonada termina em demissão. Devolve true se o personagem foi demitido.
 */
export function monthlyPortfolio(ctx: Ctx, p: PersonRow, st: PersonStateRow): boolean {
  const story = storyOf(st, p, ctx.date);
  const sec = story.secretaria;
  if (!sec) return false;
  // a verba extra vale até o fim do ano
  if (ctx.date.slice(5, 7) === "01") sec.verba = 0;
  // o primeiro mês é de casa arrumada
  if (diffDays(ctx.date, sec.since) < 28) {
    sec.perf ??= PASTA_START;
    return false;
  }
  bumpPerf(sec, -3);
  const perf = perfOf(sec);
  if (perf >= 65) {
    p.reputation = clamp(p.reputation + 0.4);
    nudgeRelationship(ctx, p.id, sec.by, 1.5);
  } else if (perf < 30) nudgeRelationship(ctx, p.id, sec.by, -4);
  if (perf >= 15) return false;
  story.secretaria = null;
  p.reputation = clamp(p.reputation - 4);
  st.party_standing = clamp(st.party_standing - 4);
  ctx.save("persons", p);
  ctx.notify(p.id, "Você saiu do governo", `${sec.byName} trocou o comando da ${sec.post}: faltaram entregas. Você volta à profissão.`, "/jogo/carreira");
  ctx.careerNews(p.id, `${p.name} deixa a ${sec.post}`, `A troca foi decidida depois de meses sem entregas na pasta. ${genderOf(p) === "F" ? "Ela" : "Ele"} estava no cargo desde ${formatDatePt(sec.since)}.`);
  return true;
}

/** O que as telas mostram da pasta: chefe, desempenho, programas em andamento e verba. */
export function portfolioView(ctx: Ctx, p: PersonRow, st: PersonStateRow) {
  const sec = pastaOf(st);
  if (!sec) return null;
  const perf = perfOf(sec);
  const boss = ctx.person(sec.by);
  return {
    post: sec.post,
    boss: sec.byName,
    bossPerson: boss ?? null,
    since: sec.since,
    theme: pastaTheme(sec),
    perf,
    label: perfLabel(perf),
    verba: sec.verba ?? 0,
    done: sec.done ?? 0,
    relation: Math.round(relationshipScore(ctx, p.id, sec.by)),
    programs: (sec.programs ?? []).map((x) => ({ ...x, own: x.tpl === "proprio", progress: clamp((diffDays(ctx.date, x.on) / Math.max(1, diffDays(x.due, x.on))) * 100) })),
  };
}
