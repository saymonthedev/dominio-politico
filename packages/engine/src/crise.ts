import type { ActionDef } from "./actions";
import { chargeLabel } from "./crimes";
import { addDays, day, diffDays, formatDatePt, weekday, type ISODate } from "./calendar";
import { worldPriceLevel } from "./finance";
import type { Ctx } from "./state";
import { scheduleStory, storyOf } from "./story/state";
import type { InvestigationRow, PersonRow, PersonStateRow } from "./types";

/**
 * Gestão de escândalos (sugestão do jogador Silas Gabriel). Dois indicadores andam separados:
 *
 * - a EXPOSIÇÃO PÚBLICA (o número `scandal` da ficha, 0–100) sobe com reportagem, delação, operação e
 *   decisão da Justiça, e cai sozinha quando o assunto perde espaço nas manchetes;
 * - o AVANÇO DA INVESTIGAÇÃO são as provas reunidas no caso aberto (crime.ts), que seguem o próprio ritmo:
 *   um caso que parecia esquecido volta às manchetes quando aparece prova nova.
 *
 * Cada mudança guarda o motivo, para a tela dizer por que subiu. Quem está na crise pode sair dos
 * holofotes, dar entrevista (a versão fica gravada e pode ser desmentida semanas depois), pedir que um
 * aliado defenda ou tentar mudar a pauta.
 */

export type CrisisSource = "REPORTAGEM" | "DELACAO" | "INVESTIGACAO" | "JUSTICA" | "HISTORIA" | "RESPOSTA" | "TEMPO";

export interface CrisisEntry {
  on: ISODate;
  delta: number;
  source: CrisisSource;
  cause: string;
}

export type VersionKind = "EXPLICOU" | "PUBLICO" | "NEGOU";

/** Versão dada em entrevista: fica registrada e pode ser confrontada com um depoimento. */
export interface CrisisVersion {
  id: string;
  on: ISODate;
  kind: VersionKind;
  /** do que se tratava */
  topic: string;
  /** a frase que ficou gravada */
  quote: string;
  inv: string | null;
  status: "DE_PE" | "DESMENTIDA" | "MANTIDA";
  closed_on?: ISODate | null;
}

export interface CrisisState {
  /** o que mexeu na exposição, do mais recente ao mais antigo */
  log: CrisisEntry[];
  versions: CrisisVersion[];
  /** fora dos holofotes deste dia até aquele (nas rodadas, o dia do jogador pode estar à frente do mundo) */
  quiet_from?: ISODate | null;
  quiet_until?: ISODate | null;
  /** última vez que o caso ganhou força */
  last_up?: ISODate | null;
}

export const SOURCE_LABEL: Record<CrisisSource, string> = {
  REPORTAGEM: "reportagem",
  DELACAO: "delação",
  INVESTIGACAO: "investigação",
  JUSTICA: "Justiça",
  HISTORIA: "acontecimento da carreira",
  RESPOSTA: "sua resposta",
  TEMPO: "o tempo",
};

const LOG = 30;
const QUIET_DAYS = 14;
const INTERVIEW_GAP = 21;
const r1 = (v: number) => Math.round(v * 10) / 10;
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

export function crisisOf(st: PersonStateRow): CrisisState | null {
  return st.story?.crise ?? null;
}

function ensureCrisis(st: PersonStateRow, p: PersonRow, date: ISODate): CrisisState {
  const s = storyOf(st, p, date);
  s.crise ??= { log: [], versions: [] };
  s.crise.log ??= [];
  s.crise.versions ??= [];
  return s.crise;
}

/** Mexe na exposição e anota o motivo (dos jogadores; nos demais, só o número). Devolve o quanto mudou. */
export function noteScandal(p: PersonRow, st: PersonStateRow, date: ISODate, delta: number, source: CrisisSource, cause: string): number {
  if (!delta) return 0;
  const before = st.scandal;
  st.scandal = r1(clamp(before + delta));
  const real = r1(st.scandal - before);
  if (p.kind !== "PLAYER" || !real) return real;
  const c = ensureCrisis(st, p, date);
  // o caso que parecia esquecido e voltou: a tela conta a história inteira
  const back = real > 0 && before < 10 && !!c.last_up && diffDays(date, c.last_up) > 45;
  const top = c.log[0];
  if (top && top.source === source && top.cause === cause && (source === "TEMPO" || top.on === date)) {
    top.delta = r1(top.delta + real);
    top.on = date;
  } else c.log.unshift({ on: date, delta: real, source, cause: back ? `O caso voltou às manchetes: ${cause.charAt(0).toLowerCase()}${cause.slice(1)}` : cause });
  c.log.length = Math.min(c.log.length, LOG);
  if (real > 0) c.last_up = date;
  return real;
}

/** Está fora dos holofotes agora? */
export function isQuiet(st: Pick<PersonStateRow, "story">, date: ISODate): boolean {
  const c = st.story?.crise;
  return !!c?.quiet_until && c.quiet_until > date && (c.quiet_from ?? "") <= date;
}

/** Ações de quem aparece em público: paradas enquanto o personagem está fora dos holofotes. */
const PUBLIC_ACTIONS = new Set(["evento_local", "artigo", "palanque", "campanha_familiar", "crise_entrevista", "crise_pauta", "visita_oficial", "anunciar_investimento"]);
/** Dentro da campanha, o que se faz sem aparecer. */
const BACKSTAGE_CAMPAIGN = new Set(["captar_recursos", "treinar_debate", "preparar_debate", "contratar_equipe", "pesquisa_interna", "resposta_crise", "formar_coligacao", "pedir_padrinho", "escolher_vice", "escolher_suplentes", "escolher_numero"]);

export function quietBlocks(st: Pick<PersonStateRow, "story">, date: ISODate, action: { id: string; category: string }): string | null {
  if (!isQuiet(st, date)) return null;
  if (!PUBLIC_ACTIONS.has(action.id) && !(action.category === "CAMPANHA" && !BACKSTAGE_CAMPAIGN.has(action.id))) return null;
  return `Você está fora dos holofotes até ${formatDatePt(st.story!.crise!.quiet_until!)}. Para voltar antes, use "Voltar aos holofotes" em Escândalos.`;
}

const openCases = (ctx: Ctx, id: string) => [...ctx.t.investigations.values()].filter((i) => i.person_id === id && !i.outcome);
const STAGE_RANK: Record<InvestigationRow["stage"], number> = { DENUNCIA: 0, IMPRENSA: 1, INVESTIGACAO: 2, PROCESSO: 3, DESFECHO: 4 };

/** O caso que mais preocupa: o mais adiantado e, no empate, o de mais provas. */
export function mainCase(ctx: Ctx, personId: string): InvestigationRow | null {
  return openCases(ctx, personId).sort((a, b) => STAGE_RANK[b.stage] - STAGE_RANK[a.stage] || b.evidence - a.evidence)[0] ?? null;
}

/** De onde veio o caso: reportagem, alguém que falou ou os órgãos de controle. */
export function caseSource(inv: Pick<InvestigationRow, "channel">): CrisisSource {
  return inv.channel === "IMPRENSA" ? "REPORTAGEM" : inv.channel === "COLABORACAO" || inv.channel === "EX_ASSESSOR" ? "DELACAO" : "INVESTIGACAO";
}

/** Quanto a exposição cai numa semana sem novidade. */
export function weeklyFade(scandal: number, o: { quiet: boolean; sinceUp: number; trial: boolean; convicted: boolean; visibility: number }): number {
  if (scandal <= 0) return 0;
  // o assunto ainda está quente: só sai da pauta quem some
  if (o.sinceUp < 10 && !o.quiet) return 0;
  let v = 0.8 + scandal * 0.06;
  if (o.quiet) v *= 2.2;
  if (o.trial) v *= 0.6;
  if (o.convicted) v *= 0.4;
  if (o.visibility >= 60) v *= 0.85;
  return Math.min(scandal, r1(v));
}

function fadeInputs(ctx: Ctx, p: PersonRow, st: PersonStateRow, date: ISODate) {
  const up = st.story?.crise?.last_up;
  return {
    quiet: isQuiet(st, date),
    sinceUp: up ? diffDays(date, up) : 999,
    trial: openCases(ctx, p.id).some((i) => i.stage === "PROCESSO"),
    convicted: !!st.sentence,
    visibility: p.visibility,
  };
}

/** Toda segunda: o assunto perde espaço nas manchetes. Os personagens do jogo, uma vez por mês. */
export function weeklyScandal(ctx: Ctx): void {
  const firstMonday = day(ctx.date) <= 7;
  for (const st of ctx.t.person_states.values()) {
    if (!(st.scandal > 0)) continue;
    const p = ctx.t.persons.get(st.id);
    if (!p || p.status !== "ACTIVE") continue;
    if (p.kind !== "PLAYER") {
      if (!firstMonday) continue;
      st.scandal = Math.max(0, r1(st.scandal * 0.86 - 0.5));
      ctx.save("person_states", st);
      continue;
    }
    const quiet = isQuiet(st, ctx.date);
    const fade = weeklyFade(st.scandal, fadeInputs(ctx, p, st, ctx.date));
    if (fade > 0) noteScandal(p, st, ctx.date, -fade, "TEMPO", quiet ? "Longe dos holofotes, o assunto perde espaço" : "O assunto perde espaço nas manchetes");
    if (quiet) {
      p.visibility = Math.max(0, r1(p.visibility - 0.8));
      ctx.save("persons", p);
    }
    if (fade > 0 || quiet) ctx.save("person_states", st);
  }
}

/* ------------------------------------------------------------------ entrevista: do que se trata e o que se diz */

/** Há algo de verdade por trás (ato ilegal do personagem, descoberto ou não)? */
function guiltOf(ctx: Ctx, p: PersonRow, inv: InvestigationRow | null): number {
  const acts = [...ctx.t.illicit_acts.values()].filter((a) => a.person_id === p.id && a.kind !== "NEPOTISMO");
  if (inv?.act_ids.length) return 1;
  if (acts.some((a) => !a.discovered && a.witnesses > 1)) return 0.8;
  return acts.length ? 0.6 : 0;
}

/** O personagem fictício ligado ao caso (o intermediário do ato), para a versão citar alguém. */
function contactIn(ctx: Ctx, p: PersonRow, inv: InvestigationRow | null): PersonRow | null {
  const acts = inv ? inv.act_ids.map((id) => ctx.t.illicit_acts.get(id)) : [...ctx.t.illicit_acts.values()].filter((a) => a.person_id === p.id);
  for (const a of acts) for (const id of a?.partners ?? []) {
    const x = ctx.person(id);
    if (x && x.kind === "FICTIONAL_GENERATED") return x;
  }
  return null;
}

/** Do que a imprensa está falando agora. */
export function crisisTopic(ctx: Ctx, p: PersonRow, st: PersonStateRow): { topic: string; inv: InvestigationRow | null; contact: PersonRow | null } {
  const inv = mainCase(ctx, p.id);
  const contact = contactIn(ctx, p, inv);
  const year = Number(ctx.date.slice(0, 4));
  if (inv) return { topic: inv.crimes.length ? `a suspeita de ${inv.crimes.slice(0, 2).map((c) => chargeLabel(c, year).toLowerCase()).join(" e ")}` : "a denúncia contra você", inv, contact };
  const last = st.story?.crise?.log.find((e) => e.delta > 0);
  return { topic: last ? `o caso "${last.cause}"` : "as denúncias contra você", inv: null, contact };
}

const ALLY_MIN = 20;

/** Quem pode sair em defesa: contatos fictícios próximos e a direção do partido (pessoa real não fala em história). */
export function crisisAllyOptions(ctx: Ctx, p: PersonRow, st: PersonStateRow): Array<{ value: string; label: string }> {
  const out: Array<{ value: string; label: string; score: number }> = [];
  for (const r of ctx.t.relationships.values()) {
    if (r.score < ALLY_MIN || (r.a_id !== p.id && r.b_id !== p.id)) continue;
    const x = ctx.person(r.a_id === p.id ? r.b_id : r.a_id);
    if (!x || x.status !== "ACTIVE" || x.kind !== "FICTIONAL_GENERATED") continue;
    out.push({ value: x.id, label: `${x.name}${x.role_label ? `, ${x.role_label}` : ""}: relação ${Math.round(r.score)}, reputação ${Math.round(x.reputation)}`, score: r.score * 0.5 + x.reputation });
  }
  const party = p.party_id ? ctx.t.parties.get(p.party_id) : undefined;
  const list = out.sort((a, b) => b.score - a.score).slice(0, 12).map(({ value, label }) => ({ value, label }));
  if (party && st.party_standing >= 35) list.unshift({ value: "partido", label: `A direção do ${party.acronym} (custa prestígio no partido)` });
  return list;
}

/** Assuntos para tentar virar a pauta: o que já existe de concreto no mandato pesa mais que um tema solto. */
export function crisisAgendaOptions(p: PersonRow, st: PersonStateRow, ctx: Ctx): Array<{ value: string; label: string }> {
  const live = (st.story?.proposals ?? []).filter((x) => x.stage !== "FIM").slice(0, 6).map((x) => ({ value: `proposta:${x.id}`, label: `Sua proposta: ${x.title}` }));
  const bills = [...ctx.t.bills.values()].filter((b) => b.author_person_id === p.id && b.status === "TRAMITANDO").slice(0, 4).map((b) => ({ value: `projeto:${b.id}`, label: `Seu projeto: ${b.title}` }));
  return [
    ...live,
    ...bills,
    { value: "tema:saude", label: "Tema: filas na saúde" },
    { value: "tema:seguranca", label: "Tema: segurança pública" },
    { value: "tema:emprego", label: "Tema: emprego e custo de vida" },
    { value: "tema:educacao", label: "Tema: vagas em creches e escolas" },
  ];
}

const scaled = (ctx: Ctx, base: number) => {
  const v = base * worldPriceLevel(ctx.world);
  return v >= 10_000 ? Math.round(v / 1000) * 1000 : Math.round(v / 100) * 100;
};
export const agendaCost = (ctx: Ctx) => scaled(ctx, 20_000);

const NO_CRISIS = "Você não está no centro de nenhum escândalo agora.";
const inCrisis = (ctx: Ctx, p: PersonRow, st: PersonStateRow) => st.scandal >= 3 || openCases(ctx, p.id).length > 0;

const VERSIONS: Record<VersionKind, { label: string; drop: number; rep: number; risk: number; clean: number }> = {
  EXPLICOU: { label: "Explicar o que houve, com documentos", drop: 5, rep: 0.5, risk: 0, clean: 0 },
  PUBLICO: { label: "Só houve contato em reuniões públicas", drop: 8, rep: 1, risk: 0.6, clean: 0.08 },
  NEGOU: { label: "Negar tudo, sem meio-termo", drop: 11, rep: 1.5, risk: 0.8, clean: 0.1 },
};

function momentumOf(ctx: Ctx, personId: string, delta: number): void {
  for (const c of ctx.t.candidacies.values()) {
    if (c.person_id !== personId || (c.status !== "HOMOLOGADA" && c.status !== "SEGUNDO_TURNO")) continue;
    c.campaign.momentum = Math.max(-1, Math.min(1, c.campaign.momentum + delta));
    ctx.save("candidacies", c);
  }
}

function addScore(ctx: Ctx, a: string, b: string, delta: number): void {
  for (const r of ctx.t.relationships.values()) {
    if (!((r.a_id === a && r.b_id === b) || (r.a_id === b && r.b_id === a))) continue;
    r.score = Math.max(-100, Math.min(100, r.score + delta));
    r.last_on = ctx.date;
    ctx.save("relationships", r);
    return;
  }
}

const down = (v: number) => `Exposição: −${Math.abs(v).toFixed(1).replace(".", ",").replace(",0", "")}.`;

export const CRISIS_ACTIONS: ActionDef[] = [
  {
    id: "crise_silencio",
    label: "Ficar fora dos holofotes",
    description: "Duas semanas sem agenda pública. Efeito: o assunto sai das manchetes cerca de duas vezes mais rápido. Custo: nada de campanha de rua, eventos ou entrevistas no período, e a visibilidade cai um pouco.",
    category: "CRISE",
    energy: 3,
    available: (ctx, p, st) => (!inCrisis(ctx, p, st) ? NO_CRISIS : isQuiet(st, ctx.date) ? `Você já está fora dos holofotes até ${formatDatePt(st.story!.crise!.quiet_until!)}.` : null),
    run: ({ ctx, p, st }) => {
      const c = ensureCrisis(st, p, ctx.date);
      c.quiet_from = ctx.date;
      c.quiet_until = addDays(ctx.date, QUIET_DAYS);
      p.visibility = Math.max(0, p.visibility - 1);
      momentumOf(ctx, p.id, -0.05);
      const real = noteScandal(p, st, ctx.date, -Math.min(3, st.scandal * 0.08), "RESPOSTA", "Você saiu dos holofotes");
      return { ok: true, message: `Agenda pública suspensa até ${formatDatePt(c.quiet_until)}. Sem você na rua, o assunto perde combustível.${real ? ` ${down(real)}` : ""}` };
    },
  },
  {
    id: "crise_voltar",
    label: "Voltar aos holofotes",
    description: "Retoma a agenda pública antes do prazo: a campanha e os eventos voltam, e o assunto passa a esfriar no ritmo normal.",
    category: "CRISE",
    energy: 0,
    available: (ctx, _p, st) => (isQuiet(st, ctx.date) ? null : "Você não está fora dos holofotes."),
    run: ({ ctx, p, st }) => {
      ensureCrisis(st, p, ctx.date).quiet_until = null;
      return { ok: true, message: "Sua agenda pública voltou. A imprensa também." };
    },
  },
  {
    id: "crise_entrevista",
    label: "Dar uma entrevista",
    description: "Efeito: quanto mais firme a versão, mais a exposição cai (de 5 a 11 pontos). Risco: a versão fica gravada; se um depoimento disser outra coisa semanas depois, o caso volta com força e o partido cobra explicações. Explicar com documentos cai menos, mas não pode ser desmentido.",
    category: "CRISE",
    energy: 10,
    params: [{ name: "versao", label: "O que você vai dizer", type: "choice", options: (Object.keys(VERSIONS) as VersionKind[]).map((k) => ({ value: k, label: VERSIONS[k].label })) }],
    available: (ctx, p, st) => {
      if (!inCrisis(ctx, p, st)) return NO_CRISIS;
      const last = st.story?.crise?.versions[0];
      return last && diffDays(ctx.date, last.on) < INTERVIEW_GAP ? `Você falou com a imprensa em ${formatDatePt(last.on)}. Outra entrevista tão perto só alimenta o assunto.` : null;
    },
    run: ({ ctx, p, st, params, rng }) => {
      const kind = params.versao as VersionKind;
      const v = VERSIONS[kind];
      if (!v) return { ok: false, message: "Escolha o que você vai dizer." };
      const { topic, inv, contact } = crisisTopic(ctx, p, st);
      const guilt = guiltOf(ctx, p, inv);
      const who = contact ? contact.name : "essa pessoa";
      const quote =
        kind === "PUBLICO" ? `"Só tive contato com ${who} em reuniões públicas, registradas na agenda."` : kind === "NEGOU" ? `"Não conheço os fatos, não participei de nada e não há documento que diga o contrário."` : `"Está tudo nestes documentos. Respondo a cada pergunta."`;
      const c = ensureCrisis(st, p, ctx.date);
      const row: CrisisVersion = { id: ctx.id("ver", p.id), on: ctx.date, kind, topic, quote, inv: inv?.id ?? null, status: "DE_PE", closed_on: null };
      c.versions.unshift(row);
      c.versions.length = Math.min(c.versions.length, 6);
      const strength = 0.75 + st.traits.charisma * 0.5;
      const real = noteScandal(p, st, ctx.date, -Math.min(st.scandal, v.drop * strength), "RESPOSTA", `Entrevista: ${v.label.charAt(0).toLowerCase()}${v.label.slice(1)}`);
      let extra = "";
      if (kind === "EXPLICOU") {
        p.reputation += guilt ? -1.5 : 1.5;
        if (guilt && inv) {
          inv.evidence = Math.min(1, inv.evidence + 0.05);
          ctx.save("investigations", inv);
          extra = " Os investigadores também leram os documentos: as provas do caso subiram um pouco.";
        }
        row.status = "MANTIDA";
        row.closed_on = ctx.date;
      } else {
        p.reputation += v.rep;
        // o depoimento vem semanas depois; ninguém avisa quem deu a entrevista
        const risk = guilt ? v.risk * guilt : v.clean;
        scheduleStory(st, rng.chance(risk) ? "crise_testemunha" : "crise_versao_vale", addDays(ctx.date, rng.int(21, 56)), { version: row.id });
        extra = " Sua versão ficou registrada.";
      }
      p.visibility = Math.min(100, p.visibility + 1);
      return { ok: true, message: `Você falou sobre ${topic}: ${quote} ${real ? down(real) : ""}${extra}`.replace(/\s+/g, " ") };
    },
  },
  {
    id: "crise_aliado",
    label: "Pedir que um aliado defenda você",
    description: "Efeito: alguém com crédito fala por você, e a exposição cai conforme a reputação de quem fala. Custo: quem defende paga parte da conta (a relação cai 10 pontos; com a direção do partido, você perde prestígio) e você gasta 4 de capital político.",
    category: "CRISE",
    energy: 6,
    params: [{ name: "aliado", label: "Quem vai falar", type: "crisis_ally" }],
    available: (ctx, p, st) => (!inCrisis(ctx, p, st) ? NO_CRISIS : st.political_capital < 4 ? "Exige 4 de capital político." : crisisAllyOptions(ctx, p, st).length ? null : `Ninguém próximo o bastante: exige um contato com relação ${ALLY_MIN} ou mais, ou prestígio 35 no partido.`),
    run: ({ ctx, p, st, params, dr }) => {
      if (!crisisAllyOptions(ctx, p, st).some((o) => o.value === params.aliado)) return { ok: false, message: "Escolha alguém da lista." };
      const f = dr("crise_aliado");
      st.political_capital = Math.max(0, st.political_capital - 4);
      if (params.aliado === "partido") {
        const party = ctx.t.parties.get(p.party_id!)!;
        st.party_standing = Math.max(0, st.party_standing - 5);
        const real = noteScandal(p, st, ctx.date, -(4 + party.reputation * 0.05) * f, "RESPOSTA", `Nota de apoio da direção do ${party.acronym}`);
        return { ok: true, message: `A direção do ${party.acronym} divulgou uma nota de apoio a você, e cobrou por isso: −5 de prestígio no partido. ${down(real)}` };
      }
      const x = ctx.person(params.aliado)!;
      addScore(ctx, p.id, x.id, -10);
      const real = noteScandal(p, st, ctx.date, -(2 + x.reputation * 0.08) * f, "RESPOSTA", `${x.name} saiu em sua defesa`);
      return { ok: true, message: `${x.name} saiu em sua defesa e ouviu poucas e boas por isso. A relação entre vocês sentiu. ${down(real)}` };
    },
  },
  {
    id: "crise_pauta",
    label: "Mudar o foco da imprensa",
    description: "Lança outra pauta com evento e divulgação. Efeito: se pegar, a exposição cai de 6 a 10 pontos. Risco: se a imprensa perceber a manobra, o caso ganha mais um dia de manchete. Proposta ou projeto seu em andamento tem mais chance que um tema solto.",
    category: "CRISE",
    energy: 15,
    costFn: (ctx) => agendaCost(ctx),
    params: [{ name: "pauta", label: "Nova pauta", type: "crisis_agenda" }],
    available: (ctx, p, st) => (!inCrisis(ctx, p, st) ? NO_CRISIS : st.money < agendaCost(ctx) ? `Custa R$ ${agendaCost(ctx).toLocaleString("pt-BR")}.` : null),
    run: ({ ctx, p, st, params, rng, dr }) => {
      const opt = crisisAgendaOptions(p, st, ctx).find((o) => o.value === params.pauta);
      if (!opt) return { ok: false, message: "Escolha uma pauta da lista." };
      const cost = agendaCost(ctx);
      const f = dr("crise_pauta");
      st.money -= cost;
      ctx.insert("finance_transactions", { id: ctx.id("fin", p.id, "pauta"), world_id: ctx.world.id, person_id: p.id, candidacy_id: null, kind: "DESPESA", amount: -cost, declared: true, game_date: ctx.date, description: "Evento e divulgação da nova pauta" });
      const solid = !params.pauta.startsWith("tema:");
      const chance = Math.min(0.9, (0.3 + st.traits.charisma * 0.25 + p.visibility / 400 + (solid ? 0.25 : 0)) * f);
      const name = opt.label.replace(/^(Sua proposta|Seu projeto|Tema): /, "");
      if (rng.chance(chance)) {
        p.visibility = Math.min(100, p.visibility + 1);
        const real = noteScandal(p, st, ctx.date, -rng.range(6, 10), "RESPOSTA", `Nova pauta tomou o noticiário: ${name}`);
        return { ok: true, message: `Pegou: "${name}" ocupou o espaço do seu caso no noticiário. ${down(real)}` };
      }
      const real = noteScandal(p, st, ctx.date, rng.range(1.5, 3), "REPORTAGEM", "A imprensa apontou a tentativa de mudar de assunto");
      return { ok: true, message: `Não pegou: a cobertura do evento terminou em perguntas sobre o caso. Exposição: +${real.toFixed(1).replace(".", ",")}.` };
    },
  },
];

/* ------------------------------------------------------------------ para a tela */

export interface CrisisTip {
  text: string;
  /** tela do jogo em que a dica se resolve */
  href?: string;
  link?: string;
}

export interface CrisisView {
  exposure: number;
  level: string;
  /** quanto a exposição mudou nos últimos 30 dias */
  month: number;
  /** semanas até cair abaixo de 10 se nada novo aparecer (null = já está baixa) */
  weeks: number | null;
  sinceUp: number | null;
  quietUntil: ISODate | null;
  inv: InvestigationRow | null;
  cases: number;
  causes: CrisisEntry[];
  versions: CrisisVersion[];
  tips: CrisisTip[];
}

export function exposureLabel(v: number): string {
  if (v >= 60) return "crise aberta";
  if (v >= 35) return "nas manchetes";
  if (v >= 15) return "na conversa";
  if (v >= 3) return "quase esquecido";
  return "sem escândalo";
}

/** Motivos de quem já tinha exposição antes desta tela existir: do diário da carreira e dos casos. */
function pastCauses(ctx: Ctx, p: PersonRow, st: PersonStateRow): CrisisEntry[] {
  const out: CrisisEntry[] = [];
  for (const e of st.story?.log ?? []) {
    const d = e.deltas?.find((x) => x.key === "escandalo");
    if (d) out.push({ on: e.on, delta: d.value, source: e.tags.includes("IMPRENSA") ? "REPORTAGEM" : "HISTORIA", cause: e.title });
  }
  for (const inv of ctx.t.investigations.values()) {
    if (inv.person_id !== p.id) continue;
    for (const m of inv.measures) if (["QUEBRA_SIGILO", "BUSCA", "DENUNCIA_ACEITA", "SENTENCA", "PRISAO_PREVENTIVA"].includes(m.kind)) out.push({ on: m.on, delta: 0, source: m.kind === "DENUNCIA_ACEITA" || m.kind === "SENTENCA" ? "JUSTICA" : caseSource(inv), cause: m.text });
  }
  return out.sort((a, b) => b.on.localeCompare(a.on)).slice(0, 12);
}

export function crisisView(ctx: Ctx, p: PersonRow, st: PersonStateRow): CrisisView {
  const c = crisisOf(st);
  const inv = mainCase(ctx, p.id);
  const cases = openCases(ctx, p.id).length;
  const inputs = fadeInputs(ctx, p, st, ctx.date);
  let weeks: number | null = null;
  if (st.scandal >= 10) {
    let v = st.scandal;
    let since = inputs.sinceUp;
    weeks = 0;
    while (v >= 10 && weeks < 104) {
      const date = addDays(ctx.date, weeks * 7);
      v -= weeklyFade(v, { ...inputs, quiet: isQuiet(st, date), sinceUp: since });
      since += 7;
      weeks++;
    }
  }
  const monthAgo = addDays(ctx.date, -30);
  const tips: CrisisTip[] = [];
  const quiet = isQuiet(st, ctx.date);
  if (quiet) tips.push({ text: `Você está fora dos holofotes até ${formatDatePt(c!.quiet_until!)}: evite aparecer e deixe a semana virar.` });
  else if (st.scandal >= 20) tips.push({ text: inputs.sinceUp < 10 ? "O assunto ainda está quente: nos primeiros dez dias ele não cai sozinho. Sair dos holofotes ou responder agora rende mais." : "Sem novidade, o assunto cai um pouco toda segunda-feira. Fora dos holofotes, cai cerca do dobro." });
  if (inv) tips.push({ text: `A investigação anda separada das manchetes: as provas estão em ${Math.round(inv.evidence * 100)}%. Cuide da defesa enquanto a imprensa esfria.`, href: "/investigacoes", link: "Ir para a defesa" });
  const standing = c?.versions.find((v) => v.status === "DE_PE");
  if (standing) tips.push({ text: `Você tem uma versão gravada em ${formatDatePt(standing.on)}. Se surgir um depoimento, ela será confrontada.` });
  const ongoing = [...ctx.t.illicit_acts.values()].some((a) => a.person_id === p.id && a.ongoing && !a.discovered);
  if (ongoing) tips.push({ text: "Há um esquema em andamento. Enquanto ele se repete, cresce a chance de alguém perceber.", href: "/esquemas", link: "Ver esquemas" });
  if ([...ctx.t.rumors.values()].some((r) => r.target_id === p.id && r.status === "ATIVO")) tips.push({ text: "Circulam boatos sobre você. Na campanha, a resposta a ataques e boatos tira força deles.", href: "/campanha", link: "Ir para a campanha" });
  if (st.scandal >= 15 && p.party_id && st.party_standing < 45) tips.push({ text: "Com pouco prestígio no partido, ninguém sai em sua defesa. Recompor a relação com a direção também é gestão de crise.", href: "/carreira", link: "Ações no partido" });
  if (!tips.length) tips.push({ text: "Nada pesa contra você agora. Ficha limpa e contas em dia são a melhor defesa." });
  return {
    exposure: st.scandal,
    level: exposureLabel(st.scandal),
    month: r1((c?.log ?? []).filter((e) => e.on >= monthAgo).reduce((s, e) => s + e.delta, 0)),
    weeks,
    sinceUp: c?.last_up ? diffDays(ctx.date, c.last_up) : null,
    quietUntil: quiet ? c!.quiet_until! : null,
    inv,
    cases,
    causes: c?.log.length ? c.log : pastCauses(ctx, p, st),
    versions: c?.versions ?? [],
    tips: tips.slice(0, 4),
  };
}

/** A semana vira na segunda-feira (para a tela dizer quando o número muda). */
export const isFadeDay = (date: ISODate) => weekday(date) === 1;

/** Fecha uma versão gravada (o depoimento veio, ou o assunto morreu). */
export function closeVersion(st: PersonStateRow, id: string, status: CrisisVersion["status"], date: ISODate): CrisisVersion | null {
  const v = st.story?.crise?.versions.find((x) => x.id === id);
  if (!v) return null;
  v.status = status;
  v.closed_on = date;
  return v;
}

