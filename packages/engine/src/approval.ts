import type { ISODate } from "./calendar";
import { econMood } from "./economia-local";
import { OFFICES } from "./ruleset";
import { Rng } from "./rng";
import type { Ctx, WorldState } from "./state";
import { storyOf } from "./story/state";
import type { PersonRow, PersonStateRow } from "./types";

/**
 * Aprovação popular de quem tem mandato (0–100). Começa perto da metade na posse
 * (com o embalo da vitória), sobe e desce com o que o mandato entrega — propostas
 * aprovadas, emendas, obras, votos alinhados ao eleitorado — e com o que desgasta:
 * escândalo, ausência, voto contra a base, ostentação. Acima da metade, cada entrega rende
 * menos: muito bem avaliado é raro e dá trabalho. Todo mês ela volta um pouco para o "chão"
 * da reputação e, no Executivo, para o humor com a economia.
 * Na reeleição, pesa direto no voto.
 */

const clamp = (v: number, lo = 3, hi = 97) => Math.max(lo, Math.min(hi, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
const LOG = 24;

const EXECUTIVE = new Set(["PREFEITO", "GOVERNADOR", "PRESIDENTE"]);

export function approvalOf(p: PersonRow, st: PersonStateRow | undefined): number | null {
  if (!p.office_code || !st?.story) return null;
  return st.story.approval ?? null;
}

/**
 * Aprovação de qualquer político com mandato (sugestão do jogador João Vitor). A do jogador é a que ele
 * constrói no cargo; a do presidente, a do governo federal; a dos outros sai da reputação, dos escândalos,
 * da economia do lugar (de quem governa) e do estilo do mandato, e muda devagar de um mês para o outro. É conta,
 * não registro: vale para milhares de mandatos sem gravar nada, e a mesma pessoa tem sempre o mesmo
 * número no mesmo mês, em qualquer tela.
 */
export function publicApproval(s: Pick<WorldState, "world" | "t" | "economy" | "local" | "cities">, p: PersonRow, date: ISODate = s.world.game_date): number | null {
  if (!p.office_code || p.status !== "ACTIVE") return null;
  const st = s.t.person_states.get(p.id);
  if (p.kind === "PLAYER") return Math.round(st?.story?.approval ?? clamp(52 + (p.reputation - 50) * 0.3 - (st?.scandal ?? 0) * 0.15));
  if (p.office_code === "PRESIDENTE") return Math.round(s.world.gov.approval);
  const key = `${s.world.seed}|aprovacao|${p.id}|${p.office_code}|${p.office_geo ?? ""}`;
  const month = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
  const node = (k: number) => new Rng(`${key}|${k}`).normal(0, 5);
  const q = Math.floor(month / 4);
  const f = (month % 4) / 4;
  // escândalo pesa sempre; crise aberta (acima de 40) derruba de vez
  const scandal = st?.scandal ?? 0;
  let v = 50 + (p.reputation - 50) * 0.35 - scandal * 0.25 - Math.max(0, scandal - 40) * 0.4 + new Rng(key).normal(0, 7) + node(q) * (1 - f) + node(q + 1) * f;
  if (EXECUTIVE.has(p.office_code)) v += econMood(s, p.office_geo) * 0.7 - 1.5;
  return Math.round(clamp(v, 4, 92));
}

/** Na posse (ou para quem já tinha mandato antes deste sistema): ponto de partida. */
export function ensureApproval(p: PersonRow, st: PersonStateRow, date: ISODate): void {
  const s = storyOf(st, p, date);
  if (!p.office_code) {
    if (s.approval != null) s.approval = null;
    return;
  }
  if (s.approval != null) return;
  const start = clamp(52 + (p.reputation - 50) * 0.3 - st.scandal * 0.15);
  s.approval = r1(start);
  s.approval_log = [{ on: date, delta: 0, cause: `Início do mandato de ${OFFICES[p.office_code].name.toLowerCase()}` }, ...(s.approval_log ?? [])].slice(0, LOG);
}

/** Perto do topo, agradar mais gente é cada vez mais difícil. Quedas valem por inteiro. */
export function approvalGain(before: number, delta: number): number {
  if (delta <= 0) return delta;
  return delta * Math.max(0.2, Math.min(1, 1 - (before - 50) / 38));
}

/** Mexe na aprovação e anota o motivo (a tela mostra o porquê). */
export function bumpApproval(p: PersonRow, st: PersonStateRow, date: ISODate, delta: number, cause: string): number {
  if (!p.office_code || !delta) return 0;
  ensureApproval(p, st, date);
  const s = st.story!;
  const before = s.approval ?? 50;
  s.approval = r1(clamp(before + approvalGain(before, delta)));
  const real = r1(s.approval - before);
  if (real) s.approval_log = [{ on: date, delta: real, cause }, ...(s.approval_log ?? [])].slice(0, LOG);
  return real;
}

/** Fechamento do mês: a aprovação volta um pouco para o chão da reputação, da economia e dos escândalos. */
export function monthlyApproval(ctx: Ctx): void {
  for (const p of ctx.t.persons.values()) {
    if (p.kind !== "PLAYER" || p.status !== "ACTIVE" || !p.office_code) continue;
    const st = ctx.pstate(p.id);
    if (!st) continue;
    ensureApproval(p, st, ctx.date);
    const s = st.story!;
    let base = 50 + (p.reputation - 50) * 0.35 - st.scandal * 0.25;
    if (EXECUTIVE.has(p.office_code)) {
      // quem governa responde pelo bolso: a inflação do país, o crescimento e o emprego do lugar entram na conta
      base += econMood(ctx.s, p.office_geo);
      if (p.office_code === "PRESIDENTE") base = base * 0.4 + ctx.world.gov.approval * 0.6;
      base -= 1.5; // o desgaste de governar
    }
    const before = s.approval ?? 50;
    const drift = (base - before) * 0.12;
    if (Math.abs(drift) >= 0.3) bumpApproval(p, st, ctx.date, drift, drift > 0 ? "Balanço do mês: a imagem do mandato melhorou" : "Balanço do mês: desgaste natural do cargo");
    ctx.save("person_states", st);
  }
}

/** Texto curto para a tela. */
export function approvalLabel(v: number): string {
  if (v >= 70) return "muito bem avaliado(a)";
  if (v >= 55) return "bem avaliado(a)";
  if (v >= 42) return "avaliação dividida";
  if (v >= 28) return "mal avaliado(a)";
  return "rejeitado(a)";
}
