import type { ActionDef } from "./actions";
import { relKey } from "./affiliation";
import { addDays, type ISODate } from "./calendar";
import { cityName } from "./cities";
import { worldPriceLevel } from "./finance";
import { canonicalGeo, capitalId, isMunicipality, ofState, UF_BY_CODE, UF_CODES, ufOfMunicipality } from "./geo";
import { homeCityOf } from "./housing";
import { ideologyAffinity } from "./ideology";
import { isReal } from "./news/policy";
import { activeMembership, isPresident, partyMembersInScope, partyPostOf, postRank, type PartyPostLevel } from "./partypost";
import { rngFor } from "./rng";
import { OFFICES } from "./ruleset";
import type { Ctx, WorldState } from "./state";
import { scheduleStory, storyOf } from "./story/state";
import { spawnFigure } from "./story/world";
import type { PersonRow, PersonStateRow } from "./types";

/**
 * Apoio dentro do partido (sugestão do jogador Khyu Araújo). Quem tem cargo na direção vê o tamanho
 * do próprio apoio em cada estado e em cada grupo da legenda: quem tem mandato, os políticos sem
 * mandato, a militância e a juventude. Ele pesa em quatro lugares:
 *  - na orientação de voto (bancada mal-humorada desobedece);
 *  - na convenção, para os nomes que a presidência indica;
 *  - na saída de filiados (grupo com mandato insatisfeito procura outra legenda);
 *  - na moção para derrubar a presidência, puxada pela ala de oposição.
 * O apoio muda todo mês com o prestígio, a reputação e os escândalos, e a cada conversa.
 */

export type SupportGroup = "MANDATO" | "BASE" | "MILITANCIA" | "JUVENTUDE";
/** Ordem dos números guardados em cada estado. */
export const SUPPORT_GROUPS: readonly SupportGroup[] = ["MANDATO", "BASE", "MILITANCIA", "JUVENTUDE"];
export const GROUP_LABEL: Record<SupportGroup, string> = {
  MANDATO: "Políticos com mandato",
  BASE: "Políticos sem mandato",
  MILITANCIA: "Militância",
  JUVENTUDE: "Juventude",
};
const GROUP_WEIGHT: Record<SupportGroup, number> = { MANDATO: 0.35, BASE: 0.2, MILITANCIA: 0.28, JUVENTUDE: 0.17 };

export interface InternalSupport {
  /** partido a que o apoio se refere: quem troca de legenda recomeça */
  party: string;
  /** estado → apoio de 0 a 100 em cada grupo, na ordem de SUPPORT_GROUPS */
  by: Record<string, number[]>;
  /** último mês calculado (AAAA-MM) */
  month: string;
  /** total do mês anterior, para a tendência */
  before?: number;
  /** o que mexeu, do mais recente para o mais antigo */
  log?: Array<{ on: ISODate; text: string; delta: number }>;
}

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
const LOG = 12;

/** Estados em que o cargo depende de apoio: os 27 para a presidência nacional; o próprio, para os demais. */
export function supportUfs(p: Pick<PersonRow, "uf">, level: PartyPostLevel): string[] {
  return level === "PRES_NACIONAL" ? [...UF_CODES] : [p.uf];
}

/** Apoio de partida: o prestígio de quem assume, um pouco maior em casa, com a cara de cada estado. */
function startValues(seed: string, p: PersonRow, st: PersonStateRow, uf: string): number[] {
  const base = 30 + st.party_standing * 0.42 + (uf === p.uf ? 8 : -5);
  return SUPPORT_GROUPS.map((g) => Math.round(clamp(base + rngFor(seed, "interno", 0, `${p.id}:${uf}:${g}`).normal(0, 6), 8, 92)));
}

/** O apoio interno de quem tem cargo na direção (criado na primeira vez; null para quem não tem cargo). */
export function internalOf(s: Pick<WorldState, "t" | "world">, p: PersonRow, st: PersonStateRow | undefined, date: ISODate = s.world.game_date): InternalSupport | null {
  const post = st ? partyPostOf(s, p, st) : null;
  if (!st || !post || !p.party_id) return null;
  const story = storyOf(st, p, date);
  let it = story.interno;
  if (!it || it.party !== p.party_id) it = story.interno = { party: p.party_id, by: {}, month: date.slice(0, 7) };
  for (const uf of supportUfs(p, post.level)) if (!it.by[uf]) it.by[uf] = startValues(s.world.seed, p, st, uf);
  return it;
}

/** Peso de cada estado no total: o eleitorado e a força do partido ali. */
function ufWeight(s: Pick<WorldState, "t">, p: PersonRow, uf: string): number {
  const strength = (p.party_id ? s.t.parties.get(p.party_id)?.territory[uf] : 0) ?? 0;
  return ((UF_BY_CODE[uf]?.electorate ?? 1_000_000) / 1_000_000) * (0.03 + strength);
}

const ufValue = (v: number[]) => SUPPORT_GROUPS.reduce((sum, g, i) => sum + (v[i] ?? 50) * GROUP_WEIGHT[g], 0);

export interface SupportView {
  level: PartyPostLevel;
  total: number;
  before: number | null;
  label: string;
  tone: "ok" | "warn" | "bad";
  groups: Array<{ id: SupportGroup; label: string; value: number }>;
  states: Array<{ uf: string; name: string; value: number; weight: number; groups: number[] }>;
  /** quanto da bancada segue a orientação da presidência (0–100) */
  obedience: number;
  /** risco de sofrer uma moção para deixar a presidência */
  risk: "baixo" | "médio" | "alto" | null;
  /** risco de perder filiados com mandato */
  leaving: "baixo" | "médio" | "alto";
  log: NonNullable<InternalSupport["log"]>;
}

export function supportLabel(total: number): { label: string; tone: SupportView["tone"] } {
  if (total >= 75) return { label: "Comando folgado", tone: "ok" };
  if (total >= 58) return { label: "Maioria estável", tone: "ok" };
  if (total >= 45) return { label: "Direção dividida", tone: "warn" };
  if (total >= 32) return { label: "Oposição organizada", tone: "bad" };
  return { label: "Comando por um fio", tone: "bad" };
}

/** Total de 0 a 100 (média dos estados pelo peso de cada um). */
export function supportTotal(s: Pick<WorldState, "t">, p: PersonRow, level: PartyPostLevel, it: InternalSupport): number {
  let sum = 0;
  let w = 0;
  for (const uf of supportUfs(p, level)) {
    const k = ufWeight(s, p, uf);
    sum += ufValue(it.by[uf] ?? [50, 50, 50, 50]) * k;
    w += k;
  }
  return w ? sum / w : 50;
}

/** Apoio de quem preside, para o resto do motor (50 quando não há registro). */
export function presidentSupport(s: Pick<WorldState, "t" | "world">, p: PersonRow, st: PersonStateRow | undefined): number {
  const post = st ? partyPostOf(s, p, st) : null;
  const it = post ? internalOf(s, p, st) : null;
  return post && it ? supportTotal(s, p, post.level, it) : 50;
}

/** Parte da bancada que segue a orientação de quem preside (o resto vota pela própria cabeça): de 40% a 98%. */
export function obedience(support: number): number {
  return clamp(0.35 + support / 140, 0.4, 0.98);
}

/** Apoio de quem preside no lugar de uma disputa ou votação: o do estado, quando o cargo alcança; senão, o total. */
export function supportIn(s: Pick<WorldState, "t" | "world">, p: PersonRow, st: PersonStateRow | undefined, geo: string): number {
  const post = st ? partyPostOf(s, p, st) : null;
  const it = post ? internalOf(s, p, st) : null;
  if (!post || !it) return 50;
  const g = canonicalGeo(geo);
  const uf = geo === "BR" ? "" : isMunicipality(g) ? ufOfMunicipality(g) : g;
  return it.by[uf] ? ufValue(it.by[uf]) : supportTotal(s, p, post.level, it);
}

/** Peso da indicação da presidência na convenção (era fixo em 300). */
export function pickWeight(support: number): number {
  return Math.round(150 + support * 3);
}

export function supportView(s: Pick<WorldState, "t" | "world">, p: PersonRow, st: PersonStateRow | undefined, date?: ISODate): SupportView | null {
  const post = st ? partyPostOf(s, p, st) : null;
  const it = internalOf(s, p, st, date);
  if (!post || !it) return null;
  const ufs = supportUfs(p, post.level);
  const total = supportTotal(s, p, post.level, it);
  const w = ufs.map((uf) => ufWeight(s, p, uf));
  const sumW = w.reduce((a, b) => a + b, 0) || 1;
  const groups = SUPPORT_GROUPS.map((id, i) => ({ id, label: GROUP_LABEL[id], value: ufs.reduce((sum, uf, k) => sum + (it.by[uf]?.[i] ?? 50) * w[k], 0) / sumW }));
  const states = ufs
    .map((uf, k) => ({ uf, name: UF_BY_CODE[uf]?.name ?? uf, value: ufValue(it.by[uf]), weight: w[k] / sumW, groups: it.by[uf] }))
    .sort((a, b) => b.weight - a.weight || a.uf.localeCompare(b.uf));
  const mandato = groups[0].value;
  return {
    level: post.level,
    total,
    before: it.before ?? null,
    ...supportLabel(total),
    groups,
    states,
    obedience: Math.round(obedience(total) * 100),
    risk: isPresident(post.level) ? (total < 38 ? "alto" : total < 52 ? "médio" : "baixo") : null,
    leaving: mandato < 35 ? "alto" : mandato < 48 ? "médio" : "baixo",
    log: it.log ?? [],
  };
}

/** Muda o apoio em alguns estados e grupos (sem dizer quais, vale para todos). */
export function nudgeInternal(s: Pick<WorldState, "t" | "world">, p: PersonRow, st: PersonStateRow, delta: number, opts: { uf?: string | null; group?: SupportGroup | null; text?: string; date?: ISODate } = {}): void {
  const it = internalOf(s, p, st, opts.date);
  const post = partyPostOf(s, p, st);
  if (!it || !post || !delta) return;
  const date = opts.date ?? s.world.game_date;
  for (const uf of supportUfs(p, post.level)) {
    if (opts.uf && uf !== opts.uf) continue;
    it.by[uf] = it.by[uf].map((v, i) => (opts.group && SUPPORT_GROUPS[i] !== opts.group ? v : r1(clamp(v + delta, 2, 98))));
  }
  if (!opts.text) return;
  it.log = [{ on: date, text: opts.text, delta: r1(delta) }, ...(it.log ?? [])].slice(0, LOG);
}

/** O que acontece no partido (festa, briga, derrota) chega ao apoio de quem dirige: usado pelos acontecimentos. */
export function standingToSupport(s: Pick<WorldState, "t" | "world">, p: PersonRow, st: PersonStateRow, delta: number): void {
  if (!st.story?.interno || !delta) return;
  const post = partyPostOf(s, p, st);
  if (!post) return;
  nudgeInternal(s, p, st, delta * (post.level === "PRES_NACIONAL" ? 0.25 : 0.4));
}

const isLegislator = (p: PersonRow) => !!p.office_code && OFFICES[p.office_code].system === "PROPORCIONAL";

/**
 * Todo mês: o apoio anda na direção do que a pessoa entrega (prestígio, reputação, escândalos), quem
 * não é procurado esfria, e o apoio baixo cobra a conta: filiado com nome próprio troca de legenda e
 * a ala de oposição protocola uma moção contra a presidência.
 */
export function monthlyInternal(ctx: Ctx): void {
  const month = ctx.date.slice(0, 7);
  for (const p of [...ctx.t.persons.values()]) {
    if (p.kind !== "PLAYER" || p.status !== "ACTIVE" || !p.party_id) continue;
    const st = ctx.pstate(p.id);
    const post = st ? partyPostOf(ctx.s, p, st) : null;
    if (!st || !post || st.story?.ended) continue;
    const had = !!st.story?.interno && st.story.interno.party === p.party_id;
    const it = internalOf(ctx.s, p, st, ctx.date)!;
    if (!had || it.month === month) {
      it.month = month;
      ctx.save("person_states", st);
      continue;
    }
    const rng = ctx.rng("interno", `${p.id}:${month}`);
    const before = supportTotal(ctx.s, p, post.level, it);
    const target = clamp(24 + st.party_standing * 0.42 + p.reputation * 0.16 - st.scandal * 0.35, 5, 90);
    for (const uf of supportUfs(p, post.level)) {
      const away = uf === p.uf ? 0 : 3;
      it.by[uf] = it.by[uf].map((v) => r1(clamp(v + (target - away - v) * 0.07 + rng.normal(0, 1.4), 2, 98)));
    }
    it.month = month;
    it.before = r1(before);
    const total = supportTotal(ctx.s, p, post.level, it);
    if (isPresident(post.level)) {
      memberLeaves(ctx, p, st, post.level, it, rng.float());
      // com o comando fraco, a oposição interna não espera o acaso
      const since = st.story?.seen.rebeliao_interna?.last;
      if (total < 38 && (!since || addDays(since, 240) < ctx.date) && rng.chance(0.18 + (38 - total) / 60)) scheduleStory(st, "rebeliao_interna", addDays(ctx.date, rng.int(3, 12)), {});
    }
    ctx.save("person_states", st);
  }
}

/** Filiado com mandato majoritário ou sem mandato que perdeu a paciência leva a base para outra legenda. */
function memberLeaves(ctx: Ctx, p: PersonRow, st: PersonStateRow, level: PartyPostLevel, it: InternalSupport, dice: number): void {
  const unhappy = supportUfs(p, level)
    .map((uf) => ({ uf, v: Math.min(it.by[uf][0], it.by[uf][1]) }))
    .filter((x) => x.v < 36)
    .sort((a, b) => a.v - b.v)[0];
  if (!unhappy || dice > 0.06 + (36 - unhappy.v) / 120) return;
  // parlamentar fora da janela perderia o mandato: quem sai é quem pode trocar agora
  const who = partyMembersInScope(ctx.s, p, level)
    .filter((x) => x.kind === "FICTIONAL_GENERATED" && x.uf === unhappy.uf && !isLegislator(x) && x.stage !== "CANDIDATO" && x.stage !== "PRE_CANDIDATO")
    .map((x) => ({ x, rel: ctx.t.relationships.get(relKey(p.id, x.id))?.score ?? 0 }))
    .sort((a, b) => a.rel - b.rel || b.x.reputation - a.x.reputation)[0]?.x;
  if (!who) return;
  const to = [...ctx.t.parties.values()]
    .filter((x) => x.status === "ATIVO" && x.id !== p.party_id && !x.founder_id && (x.territory[who.uf] ?? 0) > 0.01)
    .sort((a, b) => ideologyAffinity(who.ideology, b.ideology) - ideologyAffinity(who.ideology, a.ideology))[0];
  const mine = ctx.t.parties.get(p.party_id!)!;
  for (const m of ctx.t.memberships.values()) {
    if (m.person_id !== who.id || m.status !== "ATIVA") continue;
    m.status = "ENCERRADA";
    m.left_on = ctx.date;
    ctx.save("memberships", m);
  }
  who.party_id = to?.id ?? null;
  who.faction_id = null;
  ctx.save("persons", who);
  if (to) ctx.save("memberships", { id: ctx.id("mem", who.id, to.id), world_id: ctx.world.id, person_id: who.id, party_id: to.id, joined_on: ctx.date, left_on: null, status: "ATIVA", role: "MEMBRO" } as Parameters<typeof ctx.save<"memberships">>[1]);
  mine.territory[who.uf] = Math.max(0, Math.round(((mine.territory[who.uf] ?? 0) - 0.002) * 10_000) / 10_000);
  ctx.save("parties", mine);
  nudgeInternal(ctx.s, p, st, -2, { uf: who.uf, text: `${who.name} deixou o partido`, date: ctx.date });
  ctx.notify(
    p.id,
    `${who.name} deixou o ${mine.acronym}`,
    `${who.office_code ? "Com mandato" : "Liderança"} em ${UF_BY_CODE[who.uf]?.name ?? who.uf}, saiu${to ? ` para o ${to.acronym}` : ""} reclamando da direção. O apoio ao seu comando no estado está em ${Math.round(unhappy.v)} de 100: converse com os grupos na página do partido antes que mais gente saia.`,
    `/jogo/partidos/${mine.id}`,
  );
}

// ---------------------------------------------------------------------------
// Conversas e nomeações
// ---------------------------------------------------------------------------

function bumpRel(ctx: Ctx, a: string, b: string, delta: number): number {
  const id = relKey(a, b);
  const rel = ctx.t.relationships.get(id) ?? { id, world_id: ctx.world.id, a_id: a, b_id: b, score: 0, interactions: 0, last_on: ctx.date };
  rel.score = clamp(rel.score + delta, -100, 100);
  rel.interactions += 1;
  rel.last_on = ctx.date;
  ctx.save("relationships", rel);
  return rel.score;
}

const price = (ctx: Ctx, base: number) => Math.max(100, Math.round((base * worldPriceLevel(ctx.world)) / 100) * 100);
const brl = (v: number) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;

const needPost = (ctx: Ctx, p: PersonRow, st: PersonStateRow) => (partyPostOf(ctx.s, p, st) ? null : "Só para quem tem cargo na direção do partido.");

/** Estados que o cargo alcança, para o campo "Estado" das conversas. */
export function supportUfOptions(ctx: Ctx, p: PersonRow, st: PersonStateRow): Array<{ value: string; label: string }> {
  const v = supportView(ctx.s, p, st, ctx.date);
  if (!v) return [];
  return [...v.states].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")).map((x) => ({ value: x.uf, label: `${x.name} (apoio de ${Math.round(x.value)})` }));
}

const GROUP_TALK: Record<SupportGroup, readonly string[]> = {
  MANDATO: [
    "Prefeitos, vereadores e deputados ouviram seu plano e cobraram espaço: quem carrega o piano quer ser ouvido antes, não depois.",
    "Os mandatários pediram recursos para as bases e menos ordem de cima. Saíram mais calmos do que chegaram.",
  ],
  BASE: [
    "Quem perdeu a última eleição quer saber se terá legenda na próxima. Você prometeu critério, e a promessa foi anotada.",
    "Lideranças sem mandato levaram listas de pedidos e saíram com tarefas. Gente ocupada reclama menos.",
  ],
  MILITANCIA: [
    "Plenária cheia, microfone aberto e muita cobrança por programa. No fim, cantaram o hino do partido.",
    "Os militantes mais antigos lembraram campanhas de trinta anos atrás. Você ouviu, e isso valeu mais que discurso.",
  ],
  JUVENTUDE: [
    "A juventude quer vaga na chapa e verba para as redes. Você saiu com três ideias boas e uma lista de cobranças.",
    "Encontro numa universidade: perguntas duras, selfies e gente nova com vontade de trabalhar.",
  ],
};

/** Quantas cidades por ano dá para percorrer atrás de lideranças (cada uma cria um nome no mundo). */
const CITY_TALKS = 8;
const talksKey = (date: ISODate) => `liderancas:${date.slice(0, 4)}`;

/** Cidades em que o cargo pode procurar lideranças: a própria, as do estado ou as capitais. */
export function leaderCity(ctx: Ctx, p: PersonRow, st: PersonStateRow, geo: string): string | null {
  const city = canonicalGeo(geo);
  const post = partyPostOf(ctx.s, p, st);
  if (!post || !isMunicipality(city) || (ctx.s.cities?.size && !ctx.s.cities.has(city))) return null;
  if (post.level === "PRES_NACIONAL") return city;
  if (post.level === "PRES_ESTADUAL") return ufOfMunicipality(city) === p.uf ? city : null;
  return city === homeCityOf(p) ? city : null;
}

/** A liderança do partido numa cidade (a mesma até sair da vida pública): o nome para a próxima chapa. */
export const cityLeaderRef = (partyId: string, city: string) => `story:lideranca_cidade:${partyId}:${city}`;

/** Nomeações na executiva: o cargo e o grupo que ele agrada. */
export const PARTY_JOBS: Record<string, { label: string; f: string; group: SupportGroup }> = {
  secretaria: { label: "secretário-geral", f: "secretária-geral", group: "BASE" },
  tesouraria: { label: "tesoureiro", f: "tesoureira", group: "MANDATO" },
  organizacao: { label: "secretário de organização", f: "secretária de organização", group: "MILITANCIA" },
  comunicacao: { label: "secretário de comunicação", f: "secretária de comunicação", group: "MILITANCIA" },
  mulheres: { label: "secretário da área da mulher", f: "secretária da mulher", group: "MILITANCIA" },
  juventude: { label: "secretário da juventude", f: "secretária da juventude", group: "JUVENTUDE" },
};
export const PARTY_JOB_OPTIONS = [
  { value: "secretaria", label: "Secretaria-geral" },
  { value: "tesouraria", label: "Tesouraria" },
  { value: "organizacao", label: "Secretaria de organização" },
  { value: "comunicacao", label: "Secretaria de comunicação" },
  { value: "mulheres", label: "Secretaria da mulher" },
  { value: "juventude", label: "Secretaria da juventude" },
];

/** A executiva montada por quem preside: cada cargo e quem o ocupa (vazio, se saiu do partido ou nunca foi nomeado). */
export function executiveView(s: Pick<WorldState, "t">, p: PersonRow, st: PersonStateRow | undefined): Array<{ key: string; label: string; person: PersonRow | null }> {
  if (!st || !isPresident(partyPostOf(s, p, st)?.level)) return [];
  return PARTY_JOB_OPTIONS.map((o) => {
    const id = st.story?.flags[`executiva:${o.value}`];
    const who = typeof id === "string" ? s.t.persons.get(id) : undefined;
    return { key: o.value, label: o.label, person: who && who.status === "ACTIVE" && who.party_id === p.party_id ? who : null };
  });
}

export const SUPPORT_ACTIONS: ActionDef[] = [
  {
    id: "reunir_grupo_partido",
    label: "Reunir um grupo do partido",
    description: "Escolha o estado e com quem falar: políticos com mandato, políticos sem mandato, militância ou juventude. Quem é ouvido apoia mais o seu comando; os outros grupos ficam de olho.",
    category: "COMANDO",
    energy: 10,
    params: [
      { name: "uf", label: "Estado", type: "party_uf" },
      { name: "grupo", label: "Com quem falar", type: "choice", options: SUPPORT_GROUPS.map((g) => ({ value: g, label: GROUP_LABEL[g] })) },
    ],
    available: needPost,
    run: ({ ctx, p, st, params, rng, dr }) => {
      const post = partyPostOf(ctx.s, p, st)!;
      const uf = params.uf;
      const group = params.grupo as SupportGroup;
      if (!supportUfs(p, post.level).includes(uf)) return { ok: false, message: "Seu cargo não alcança esse estado." };
      if (!SUPPORT_GROUPS.includes(group)) return { ok: false, message: "Escolha com quem falar." };
      const cost = uf === p.uf ? 0 : price(ctx, 1_800);
      if (st.money < cost) return { ok: false, message: `A viagem custa ${brl(cost)} e você tem ${brl(st.money)}.` };
      if (cost) {
        st.money -= cost;
        ctx.insert("finance_transactions", { id: ctx.id("fin", p.id, "partido"), world_id: ctx.world.id, person_id: p.id, candidacy_id: null, kind: "DESPESA", amount: -cost, declared: true, game_date: ctx.date, description: `Reunião do partido em ${UF_BY_CODE[uf].name}` });
      }
      const f = dr(`grupo:${uf}:${group}`);
      const gain = r1((4 + st.traits.charisma * 4) * f * rng.range(0.8, 1.2));
      nudgeInternal(ctx.s, p, st, gain, { uf, group, date: ctx.date, text: `Reunião com ${GROUP_LABEL[group].toLowerCase()} ${UF_BY_CODE[uf] ? ofState(uf) : ""}`.trim() });
      st.party_standing = clamp(st.party_standing + 0.8 * f);
      if (rng.chance(0.3)) scheduleStory(st, "pauta_grupo", addDays(ctx.date, rng.int(3, 9)), { uf, group });
      const now = supportView(ctx.s, p, st, ctx.date)!;
      const v = now.states.find((x) => x.uf === uf)!;
      return { ok: true, message: `${rng.pick(GROUP_TALK[group])} Apoio ${group === "MILITANCIA" || group === "JUVENTUDE" ? "da" : "dos"} ${GROUP_LABEL[group].toLowerCase()} ${ofState(uf)}: ${Math.round(v.groups[SUPPORT_GROUPS.indexOf(group)])} de 100.` };
    },
  },
  {
    id: "conversar_filiado",
    label: "Conversar com alguém do partido",
    description: "Escolha a pessoa pelo nome (com ou sem mandato, em qualquer estado que o seu cargo alcance) e o assunto da conversa.",
    category: "COMANDO",
    energy: 6,
    params: [
      { name: "pessoa", label: "Com quem", type: "party_member" },
      {
        name: "assunto",
        label: "Assunto",
        type: "choice",
        options: [
          { value: "apoio", label: "Pedir apoio ao seu comando" },
          { value: "ouvir", label: "Ouvir o que a pessoa quer" },
          { value: "chapa", label: "Sondar para a próxima eleição" },
        ],
      },
    ],
    available: needPost,
    run: ({ ctx, p, st, params, rng, dr }) => {
      const post = partyPostOf(ctx.s, p, st)!;
      const who = ctx.person(params.pessoa);
      if (!who || who.party_id !== p.party_id || who.id === p.id || who.status !== "ACTIVE") return { ok: false, message: "Essa pessoa não é do partido." };
      if (isReal(who.kind)) return { ok: false, message: "Pessoas reais não entram nas disputas internas do jogo: só personagens fictícios e outros jogadores." };
      const level = post.level === "SECRETARIO" ? "PRES_MUNICIPAL" : post.level;
      if (!partyMembersInScope(ctx.s, p, level).some((x) => x.id === who.id)) return { ok: false, message: "Seu cargo não alcança essa pessoa." };
      const f = dr(`filiado:${who.id}`);
      const group: SupportGroup = who.office_code ? "MANDATO" : "BASE";
      const aff = ideologyAffinity(p.ideology, who.ideology);
      const label = who.office_code ? OFFICES[who.office_code].name.toLowerCase() : who.role_label ?? "liderança";
      if (params.assunto === "ouvir") {
        const score = bumpRel(ctx, p.id, who.id, (7 + st.traits.charisma * 4) * f);
        nudgeInternal(ctx.s, p, st, 1.2 * f, { uf: who.uf, group, date: ctx.date });
        const want = rng.pick(who.office_code ? ["verba do partido para a base", "ser consultado(a) antes das votações", "espaço na propaganda do partido", "uma secretaria na executiva"] : ["legenda garantida na próxima eleição", "um cargo na executiva", "ajuda para pagar dívidas de campanha", "apresentação a quem decide em Brasília"]);
        return { ok: true, message: `${who.name} (${label}, ${who.uf}) falou por uma hora. O que quer: ${want}. Relação: ${Math.round(score)}.` };
      }
      if (params.assunto === "chapa") {
        const score = bumpRel(ctx, p.id, who.id, 4 * f);
        const flags = storyOf(st, p, ctx.date).flags;
        const yes = rng.chance(clamp(0.45 + score / 200 + (who.reputation - 40) / 200, 0.1, 0.95));
        if (yes) flags[`sondado:${who.id}`] = ctx.date;
        return { ok: true, message: yes ? `${who.name} topa disputar a próxima eleição se o partido confirmar. Para fechar, use "Indicar nomes para a chapa".` : `${who.name} agradeceu, mas não quer disputar agora. Uma relação melhor pode mudar a resposta.` };
      }
      const rel = ctx.t.relationships.get(relKey(p.id, who.id))?.score ?? 0;
      const ok = rng.chance(clamp(0.3 + rel / 160 + (aff - 0.6) * 0.6 + st.traits.charisma * 0.25, 0.08, 0.95));
      if (!ok) {
        bumpRel(ctx, p.id, who.id, 1);
        return { ok: true, message: `${who.name} não se comprometeu: "Vamos ver como as coisas andam." Melhorar a relação antes ajuda.` };
      }
      bumpRel(ctx, p.id, who.id, 5 * f);
      nudgeInternal(ctx.s, p, st, (who.office_code ? 3 : 2) * f, { uf: who.uf, group, date: ctx.date, text: `${who.name} fechou com você` });
      return { ok: true, message: `${who.name} (${label}, ${who.uf}) fechou com o seu comando e vai puxar o grupo.` };
    },
  },
  {
    id: "visitar_liderancas",
    label: "Falar com lideranças de uma cidade",
    description: "Presidente municipal procura gente nova na própria cidade; estadual, nas cidades do estado; nacional, no país. O partido cresce na região e ganha um nome para a próxima eleição municipal. Até 8 cidades por ano.",
    category: "COMANDO",
    energy: 12,
    costFn: (ctx) => price(ctx, 900),
    params: [{ name: "city", label: "Cidade", type: "party_city" }],
    available: (ctx, p, st) => {
      const post = partyPostOf(ctx.s, p, st);
      if (!isPresident(post?.level)) return "Só para quem preside um diretório do partido.";
      if (Number(st.story?.flags[talksKey(ctx.date)] ?? 0) >= CITY_TALKS) return `Você já percorreu ${CITY_TALKS} cidades em ${ctx.date.slice(0, 4)}. Mais, só no ano que vem.`;
      return st.money < price(ctx, 900) ? `Custa ${brl(price(ctx, 900))}.` : null;
    },
    run: ({ ctx, p, st, params, rng, dr }) => {
      const city = leaderCity(ctx, p, st, params.city ?? "");
      if (!city) return { ok: false, message: "Escolha uma cidade que o seu cargo alcança." };
      const party = ctx.t.parties.get(p.party_id!)!;
      const uf = ufOfMunicipality(city);
      const name = cityName(ctx.s, city) ?? "a cidade";
      const cost = price(ctx, 900);
      st.money -= cost;
      ctx.insert("finance_transactions", { id: ctx.id("fin", p.id, "partido"), world_id: ctx.world.id, person_id: p.id, candidacy_id: null, kind: "DESPESA", amount: -cost, declared: true, game_date: ctx.date, description: `Visita do partido a ${name}` });
      const f = dr(`liderancas:${city}`);
      const flags = storyOf(st, p, ctx.date).flags;
      flags[talksKey(ctx.date)] = Number(flags[talksKey(ctx.date)] ?? 0) + 1;
      party.territory[uf] = Math.min(1, Math.round(((party.territory[uf] ?? 0) + 0.002 * f) * 10_000) / 10_000);
      party.members += Math.round(rng.int(40, 160) * f);
      ctx.save("parties", party);
      nudgeInternal(ctx.s, p, st, 2.5 * f, { uf, group: "BASE", date: ctx.date, text: `Visita às lideranças de ${name}` });
      const ref = cityLeaderRef(party.id, city);
      const known = [...ctx.t.persons.values()].find((x) => x.external_ref === ref && x.status === "ACTIVE" && x.party_id === party.id);
      if (known) {
        const score = bumpRel(ctx, p.id, known.id, 8 * f);
        return { ok: true, message: `${known.name} reuniu as lideranças do ${party.acronym} em ${name} para receber você. O diretório está animado. Relação: ${Math.round(score)}.` };
      }
      const who = spawnFigure(ctx, { ref, roleLabel: `liderança do ${party.acronym} em ${name}`, uf, municipality: city, partyId: party.id, ideology: party.ideology, age: [30, 58], reputation: rng.int(42, 60) });
      // filiação antiga na cidade: quem é achado aqui já pode disputar a próxima eleição
      const ws = ctx.pstate(who.id);
      if (ws) {
        ws.filiation_date = addDays(ctx.date, -400);
        ctx.save("person_states", ws);
      }
      bumpRel(ctx, p.id, who.id, 14);
      return { ok: true, message: `Em ${name}, você conheceu ${who.name}, ${who.profession.split("|").pop()?.toLowerCase() ?? "liderança local"}, com nome limpo e gente na rua. É um nome para prefeito(a) ou vereador(a): use "Indicar nomes para a chapa" quando chegar a hora.` };
    },
  },
  {
    id: "pedir_nomeacao_estado",
    label: "Pedir a um diretório estadual que nomeie alguém",
    description: "A presidência nacional conversa com quem preside o partido no estado para pôr alguém de confiança na direção de lá. O apoio que você tem no estado decide a resposta.",
    category: "COMANDO",
    energy: 8,
    params: [{ name: "pessoa", label: "Quem nomear", type: "party_plain" }],
    available: (ctx, p, st) => (partyPostOf(ctx.s, p, st)?.level === "PRES_NACIONAL" ? null : "Só para a presidência nacional."),
    run: ({ ctx, p, st, params, rng }) => {
      const who = ctx.person(params.pessoa);
      if (!who || who.party_id !== p.party_id || who.id === p.id) return { ok: false, message: "Essa pessoa não é do partido." };
      if (isReal(who.kind)) return { ok: false, message: "Pessoas reais não entram nas disputas internas do jogo: só personagens fictícios e outros jogadores." };
      const m = activeMembership(ctx.s, who.id);
      if (!m) return { ok: false, message: "Filiação não encontrada." };
      if (m.role !== "MEMBRO") return { ok: false, message: `${who.name} já faz parte da direção.` };
      const v = supportView(ctx.s, p, st, ctx.date)!.states.find((x) => x.uf === who.uf)!;
      const place = UF_BY_CODE[who.uf].name;
      if (!rng.chance(clamp(0.1 + v.value / 100, 0.15, 0.95))) {
        nudgeInternal(ctx.s, p, st, -1.5, { uf: who.uf, date: ctx.date, text: `O diretório de ${place} recusou uma nomeação` });
        return { ok: true, message: `O diretório estadual recusou: "Aqui a gente resolve." Seu apoio em ${place} é de ${Math.round(v.value)} de 100; com mais conversa, a resposta muda.` };
      }
      m.role = "DIRIGENTE";
      ctx.save("memberships", m);
      if (!who.office_code && who.kind === "FICTIONAL_GENERATED") {
        who.role_label = `dirigente estadual do ${ctx.t.parties.get(p.party_id!)!.acronym}`;
        ctx.save("persons", who);
      }
      bumpRel(ctx, p.id, who.id, 15);
      nudgeInternal(ctx.s, p, st, 3, { uf: who.uf, group: who.office_code ? "MANDATO" : "BASE", date: ctx.date, text: `${who.name} entrou na direção em ${place}` });
      return { ok: true, message: `A direção de ${place} aceitou: ${who.name} agora faz parte da executiva estadual, e sabe a quem deve a vaga.` };
    },
  },
];

/** Alcance da presidência em posição de importância: usado para saber quem manda em quem dentro do partido. */
export function outranks(a: PartyPostLevel | null | undefined, b: PartyPostLevel | null | undefined): boolean {
  return postRank(a) > postRank(b);
}

/** Cidades que aparecem para quem vai procurar lideranças (capitais, no caso da presidência nacional). */
export function defaultLeaderCity(p: PersonRow): string {
  return isMunicipality(homeCityOf(p)) ? homeCityOf(p) : capitalId(p.uf);
}
