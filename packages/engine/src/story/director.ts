import { addDays, diffDays, formatDatePt } from "../calendar";
import { usesRounds } from "../clock";
import { isJailed } from "../crime";
import { Ctx, type WorldState } from "../state";
import type { PersonRow, PersonStateRow } from "../types";
import { STORY_DEFS } from "./catalog";
import { postChance, rememberPost, SOCIAL_POST, SOCIAL_REST } from "./catalog/redes";
import { StoryCtx } from "./context";
import type { ChoiceDef, EventDef } from "./def";
import { Effects } from "./effects";
import { dailyLife } from "./life";
import { count, promote, pushLog, storyOf } from "./state";
import type { Binding, StoryChoice, StoryDelta, StoryEvent, StoryLogEntry } from "./types";

/**
 * Diretor de eventos. Todo dia, para cada jogador:
 *  1) vence os prazos (aplica a escolha padrão de quem não respondeu);
 *  2) dispara as continuações marcadas para hoje (histórias encadeadas);
 *  3) se o jogador está vivendo os dias (avançando o tempo, ou jogando num mundo
 *     compartilhado enquanto o relógio salta), talvez dispara um acontecimento do
 *     contexto — com ritmo: dias tranquilos, sem empilhar decisões, sem repetir o
 *     mesmo tipo em sequência.
 */

/** Chance base de um acontecimento num dia, por momento da carreira. */
function baseChance(c: StoryCtx): number {
  // bem mais escolhas: quase todo dia de campanha tem algo; fora dela, algo a cada poucos dias
  switch (c.phase) {
    case "RETA_FINAL":
      return 0.6;
    case "CAMPANHA":
    case "SEGUNDO_TURNO":
      return 0.48;
    case "PRE":
    case "CONVENCAO":
      return 0.32;
    default:
      return c.p.office_code ? 0.3 : c.p.party_id ? 0.27 : 0.24;
  }
}

const DEFAULT_EXPIRES = { DECISAO: 5, OPORTUNIDADE: 14, INFO: 0 } as const;

export function isPresent(ctx: Ctx, personId: string): boolean {
  return !!ctx.s.focus?.has(personId);
}

export function storyCtx(ctx: Ctx, p: PersonRow, salt: string): StoryCtx | null {
  const st = ctx.pstate(p.id);
  if (!st) return null;
  return new StoryCtx(ctx, p, st, ctx.rng(`story:${salt}`, p.id));
}

function lockReason(c: StoryCtx, b: Binding, ch: ChoiceDef): string | null {
  if (ch.cost?.money && c.st.money < ch.cost.money) return `Exige ${`R$ ${Math.round(ch.cost.money).toLocaleString("pt-BR")}`}.`;
  if (ch.cost?.energy && c.st.energy < ch.cost.energy) return `Exige ${ch.cost.energy} de energia.`;
  return ch.requires?.(c, b) ?? null;
}

/** Texto da opção liberada quando nenhuma outra cabe no dinheiro, na energia ou nos requisitos de agora. */
export const FREED_NOTE = "Liberada: agora você não tem energia, dinheiro ou condição para as outras opções.";

/**
 * As escolhas como valem agora: o dinheiro, a energia e os requisitos mudam depois que o
 * acontecimento chega (com uma decisão segurando o tempo, nada se recupera sozinho). Uma decisão
 * nunca fica sem saída: com todas travadas, a opção padrão (a mesma do fim do prazo) fica liberada.
 */
function liveChoices(c: StoryCtx, def: EventDef, ev: StoryEvent): StoryChoice[] {
  const defs = guard(`render ${ev.def}`, () => def.render(c, ev.data).choices, [] as ChoiceDef[]);
  const choices: StoryChoice[] = ev.choices.map((ch) => {
    const d = defs.find((x) => x.id === ch.id);
    const locked = d ? guard(`lock ${ev.def}`, () => lockReason(c, ev.data, d), ch.locked ?? null) : (ch.locked ?? null);
    const { freed: _old, ...rest } = ch;
    return { ...rest, ...(d ? { cost: d.cost, hint: d.hint } : {}), locked };
  });
  if (ev.kind !== "INFO" && choices.length && choices.every((ch) => ch.locked)) {
    const out = choices.find((ch) => ch.id === ev.fallback) ?? choices[choices.length - 1];
    out.locked = null;
    out.freed = FREED_NOTE;
  }
  return choices;
}

/** Um acontecimento com defeito nunca pode travar o dia do mundo. */
function guard<T>(label: string, fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch (e) {
    if (typeof process !== "undefined" && process.env?.STORY_DEBUG) console.error(`[story] ${label}:`, e);
    return fallback;
  }
}

/** Coloca um acontecimento na vida do personagem. */
export function fireEvent(c: StoryCtx, def: EventDef, b: Binding): StoryEvent | null {
  return guard(`fire ${def.id}`, () => fireEventUnsafe(c, def, b), null);
}

function fireEventUnsafe(c: StoryCtx, def: EventDef, b: Binding): StoryEvent | null {
  const r = def.render(c, b);
  const choices = r.choices.map((ch) => ({ id: ch.id, label: ch.label, hint: ch.hint, tone: ch.tone, cost: ch.cost, locked: lockReason(c, b, ch) }));
  if (def.kind !== "INFO" && choices.length && choices.every((ch) => ch.locked)) return null;
  const ev: StoryEvent = {
    id: c.ctx.id("sty", c.p.id, def.id),
    def: def.id,
    on: c.date,
    expires: def.kind === "INFO" && !def.blocking ? null : addDays(c.date, def.expires ?? (def.kind === "INFO" ? 3 : DEFAULT_EXPIRES[def.kind])),
    kind: def.kind,
    blocking: def.blocking ?? def.kind === "DECISAO",
    tags: def.tags,
    title: r.title,
    text: r.text,
    who: r.who ? { id: r.who.id, name: r.who.name, role: r.who.role_label } : null,
    ...(r.post ? { post: r.post } : {}),
    choices,
    data: b,
    fallback: def.fallback && choices.some((ch) => ch.id === def.fallback) ? def.fallback : choices[choices.length - 1]?.id,
  };
  const seen = c.s.seen[def.id];
  c.s.seen[def.id] = { n: (seen?.n ?? 0) + 1, last: c.date };
  // o post que dá para ignorar não muda o ritmo das histórias
  if (!def.silent) c.s.lastEvent = c.date;
  count(c.s, "eventos");
  if (def.kind === "INFO" && !def.blocking) {
    // informativo: acontece e já entra no histórico (com as consequências, se houver)
    applyChoice(c, def, ev, choices[0]?.id ?? "ok", false);
  } else {
    c.s.pending.push(ev);
  }
  return ev;
}

export interface StoryOutcome {
  ok: boolean;
  message: string;
  title?: string;
  outcome?: string;
  deltas?: StoryDelta[];
  choiceLabel?: string;
}

function applyChoice(c: StoryCtx, def: EventDef, ev: StoryEvent, choiceId: string, auto: boolean): StoryLogEntry {
  const fx = new Effects(c, ev);
  const outcome = def.resolve(c, ev.data, choiceId, fx);
  const choice = ev.choices.find((x) => x.id === choiceId);
  const entry: StoryLogEntry = {
    id: ev.id,
    def: def.id,
    on: c.date,
    title: ev.title,
    tags: ev.tags,
    kind: ev.kind,
    choice: choiceId,
    choiceLabel: choice?.label,
    outcome,
    deltas: fx.deltas(),
    milestone: def.milestone,
    auto: auto || undefined,
    who: ev.who ?? null,
  };
  pushLog(c.s, entry);
  if (choice?.tone) count(c.s, `tom:${choice.tone}`);
  if (auto) count(c.s, "sem_resposta");
  fx.commit();
  return entry;
}

/** Responde a um acontecimento pendente. */
export function resolveStory(ctx: Ctx, personId: string, eventId: string, choiceId: string, auto = false): StoryOutcome {
  const p = ctx.person(personId);
  const st = ctx.pstate(personId);
  if (!p || !st || p.kind !== "PLAYER") return { ok: false, message: "Personagem não encontrado." };
  const s = storyOf(st, p, ctx.date);
  const ev = s.pending.find((e) => e.id === eventId);
  if (!ev) return { ok: false, message: "Esse acontecimento já foi resolvido." };
  const def = STORY_DEFS[ev.def];
  const c = new StoryCtx(ctx, p, st, ctx.rng(`story-resolve:${ev.id}`, choiceId));
  s.pending = s.pending.filter((e) => e.id !== ev.id);
  if (!def || !guard(`valid ${ev.def}`, () => !def.valid || def.valid(c, ev.data), false)) {
    pushLog(s, { id: ev.id, def: ev.def, on: ctx.date, title: ev.title, tags: ev.tags, kind: ev.kind, outcome: "Isso já foi resolvido em outra tela.", auto: true });
    ctx.save("person_states", st);
    return { ok: true, message: "Isso já foi resolvido em outra tela.", title: ev.title, outcome: "Isso já foi resolvido em outra tela." };
  }
  let choice = ev.choices.find((x) => x.id === choiceId);
  if (!choice && auto) {
    choice = ev.choices[ev.choices.length - 1];
    choiceId = choice?.id ?? "ok";
  }
  if (!choice && ev.choices.length) {
    s.pending.push(ev);
    return { ok: false, message: "Escolha inválida." };
  }
  // custo e requisitos conferidos de novo: o dinheiro ou a energia podem ter mudado (e, com tudo
  // travado, a opção padrão fica liberada: ninguém fica preso numa decisão que segura o tempo)
  if (!auto && ev.choices.length) {
    const reason = liveChoices(c, def, ev).find((x) => x.id === choiceId)?.locked;
    if (reason) {
      s.pending.push(ev);
      return { ok: false, message: reason };
    }
  }
  const entry = guard(`resolve ${ev.def}`, () => applyChoice(c, def, ev, choiceId, auto), null);
  if (!entry) {
    pushLog(s, { id: ev.id, def: ev.def, on: ctx.date, title: ev.title, tags: ev.tags, kind: ev.kind, outcome: "A situação se resolveu sem você.", auto: true });
    ctx.save("person_states", st);
    return { ok: true, message: "A situação se resolveu sem você.", title: ev.title, outcome: "A situação se resolveu sem você." };
  }
  if (promote(p, st)) ctx.save("persons", p);
  if (!auto) {
    // cada resposta conta como ação: novos ids e telas recarregadas
    st.action_seq += 1;
    ctx.save("person_states", st);
  }
  return { ok: true, message: entry.outcome, title: ev.title, outcome: entry.outcome, deltas: entry.deltas, choiceLabel: entry.choiceLabel };
}

/** Os pendentes que perderam o sentido saem; os vencidos recebem a escolha padrão. */
function sweepPending(c: StoryCtx): void {
  for (const ev of [...c.s.pending]) {
    const def = STORY_DEFS[ev.def];
    if (!def || !guard(`valid ${ev.def}`, () => !def.valid || def.valid(c, ev.data), false)) {
      c.s.pending = c.s.pending.filter((e) => e.id !== ev.id);
      continue;
    }
    // ignorar era uma resposta: some sem efeito, sem histórico e sem aviso
    if (def.silent && ev.expires && ev.expires < c.date) {
      c.s.pending = c.s.pending.filter((e) => e.id !== ev.id);
      continue;
    }
    // com escolha, o prazo só corre com você jogando: o relógio te mostra antes de vencer
    if (ev.expires && ev.expires < c.date && (ev.kind === "INFO" || !ev.choices.length || isPresent(c.ctx, c.p.id))) {
      const fallback = ev.fallback ?? ev.choices[ev.choices.length - 1]?.id ?? "ok";
      const r = resolveStory(c.ctx, c.p.id, ev.id, fallback, true);
      if (r.ok && ev.kind !== "INFO") {
        const label = ev.choices.find((x) => x.id === fallback)?.label ?? "";
        c.ctx.notify(c.p.id, `Prazo vencido: ${ev.title}`, `Sem resposta até ${formatDatePt(ev.expires)}, valeu: "${label}". ${r.outcome ?? ""}`, "/jogo/carreira#historia");
      }
    }
  }
}

/** Continuações marcadas para hoje. */
function runQueue(c: StoryCtx): void {
  const due = c.s.queue.filter((q) => q.due <= c.date);
  if (!due.length) return;
  c.s.queue = c.s.queue.filter((q) => q.due > c.date);
  for (const q of due) {
    const def = STORY_DEFS[q.def];
    if (!def) continue;
    if (c.s.pending.some((e) => e.def === def.id && JSON.stringify(e.data) === JSON.stringify(q.data))) continue;
    const b = guard(`when ${def.id}`, () => def.when(c, q.data), null);
    if (!b) continue;
    fireEvent(c, def, b);
  }
}

/** Acontecimento do contexto, com ritmo e variedade. */
function contextual(c: StoryCtx): void {
  const s = c.s;
  if (s.pending.length >= 5) return;
  const blockingOpen = s.pending.some((e) => e.blocking);
  const quiet = s.lastEvent ? diffDays(c.date, s.lastEvent) : 30;
  let chance = baseChance(c);
  // depois de um acontecimento, uns dias de calma; depois de muita calma, algo acontece
  if (quiet <= 1) chance *= 0.5;
  else chance += Math.min(0.25, (quiet - 2) * 0.03);
  if (blockingOpen) chance *= 0.35;
  if (!c.rng.chance(chance)) return;
  const recentTags = [...s.pending.flatMap((e) => e.tags), ...s.log.slice(0, 4).flatMap((e) => e.tags)];
  // última vez que cada família de tema apareceu (a mesma situação não volta com outra roupa)
  const familyLast = new Map<string, string>();
  for (const [id, info] of Object.entries(s.seen)) {
    const fam = STORY_DEFS[id]?.family;
    if (fam && (!familyLast.has(fam) || info.last > familyLast.get(fam)!)) familyLast.set(fam, info.last);
  }
  const candidates: Array<{ def: EventDef; b: Binding; w: number; fresh: boolean }> = [];
  for (const def of Object.values(STORY_DEFS)) {
    if (def.chained) continue;
    const blocking = def.blocking ?? def.kind === "DECISAO";
    if (blockingOpen && blocking) continue;
    if (s.pending.some((e) => e.def === def.id || (def.family && STORY_DEFS[e.def]?.family === def.family))) continue;
    const seen = s.seen[def.id];
    if (def.max && (seen?.n ?? 0) >= def.max) continue;
    if (seen && diffDays(c.date, seen.last) < (def.cooldown ?? 60)) continue;
    const famLast = def.family ? familyLast.get(def.family) : undefined;
    if (famLast && diffDays(c.date, famLast) < Math.max(45, def.cooldown ?? 60)) continue;
    const b = guard(`when ${def.id}`, () => def.when(c), null);
    if (!b) continue;
    let w = (def.weight ?? 1) * guard(`weight ${def.id}`, () => def.weightFn?.(c, b) ?? 1, 0);
    // o que já aconteceu (sobretudo há pouco) perde a vez para o inédito
    if (seen) {
      w /= 1 + 0.55 * seen.n;
      if (diffDays(c.date, seen.last) < (def.cooldown ?? 60) * 2) w *= 0.4;
    }
    const overlap = def.tags.filter((t) => recentTags.includes(t)).length;
    if (overlap) w *= Math.pow(0.45, Math.min(2, overlap));
    if (w > 0) candidates.push({ def, b, w, fresh: !seen });
  }
  if (!candidates.length) return;
  // havendo algo inédito, ele quase sempre vence
  const fresh = candidates.filter((x) => x.fresh);
  const pool = fresh.length && c.rng.chance(0.75) ? fresh : candidates;
  const pick = c.rng.weighted(pool, (x) => x.w);
  fireEvent(c, pick.def, pick.b);
}

/**
 * De vez em quando, um político fictício do estado posta algo, e dá para responder. Sorteio à parte
 * do resto: quem é mais conhecido é mais chamado, e nunca no dia de uma decisão que segura o tempo.
 */
function socialPost(c: StoryCtx): void {
  const s = c.s;
  if (s.pending.length >= 5 || s.pending.some((e) => e.blocking || e.def === SOCIAL_POST)) return;
  if (c.since(SOCIAL_POST) < SOCIAL_REST || !c.rng.chance(postChance(c.p))) return;
  const def = STORY_DEFS[SOCIAL_POST];
  const b = guard(`when ${def.id}`, () => def.when(c), null);
  if (b && fireEvent(c, def, b)) rememberPost(c, b);
}

/**
 * Roda o dia das histórias para todos os jogadores. No mundo compartilhado nas rodadas, a
 * história de cada jogador só anda nos dias que ele mesmo vive (storyDay): o dia do mundo não
 * mexe nela, e quem não jogou a rodada fica sem aqueles dias.
 */
export function dailyStory(ctx: Ctx): void {
  if (usesRounds(ctx.world)) return;
  for (const p of ctx.t.persons.values()) {
    if (p.kind !== "PLAYER" || p.status !== "ACTIVE") continue;
    storyDay(ctx, p);
  }
}

/** O dia da história de um jogador: saúde, prazos, continuações e (se ele está vivendo os dias) o acaso. */
export function storyDay(ctx: Ctx, p: PersonRow): void {
  const c = storyCtx(ctx, p, "day");
  if (!c || c.s.ended) return;
  dailyLife(c);
  if (c.s.ended) {
    ctx.save("persons", p);
    ctx.save("person_states", c.st);
    return;
  }
  sweepPending(c);
  runQueue(c);
  if ((isPresent(ctx, p.id) || ctx.s.living?.has(p.id)) && !isJailed(c.st, ctx.date)) {
    contextual(c);
    socialPost(c);
  }
  if (promote(p, c.st)) ctx.save("persons", p);
  ctx.save("person_states", c.st);
}

/**
 * Pendentes para a tela (ordenados: os que seguram o tempo primeiro), com as travas de agora
 * (dinheiro, energia e requisitos), e não as do dia em que o acontecimento chegou.
 */
export function pendingFor(src: Ctx | WorldState, personId: string): StoryEvent[] {
  const st = src.t.person_states.get(personId);
  const p = src.t.persons.get(personId);
  return p && st ? pendingOf(src, p, st) : [];
}

/** O mesmo, com o personagem e o estado dados (a tela lê o jogador fresco do banco). */
export function pendingOf(src: Ctx | WorldState, p: PersonRow, st: PersonStateRow): StoryEvent[] {
  if (!st.story) return [];
  const list = [...st.story.pending].sort((a, b) => Number(b.blocking) - Number(a.blocking) || a.on.localeCompare(b.on));
  if (p.kind !== "PLAYER" || !list.some((e) => e.choices.length)) return list;
  const ctx = src instanceof Ctx ? src : new Ctx(src, "view");
  const c = new StoryCtx(ctx, p, st, ctx.rng("story-view", p.id));
  return list.map((ev) => {
    const def = STORY_DEFS[ev.def];
    return def && ev.choices.length ? { ...ev, choices: liveChoices(c, def, ev) } : ev;
  });
}

export { nextSaturday, weekdayName, WEEKDAYS } from "./time";
