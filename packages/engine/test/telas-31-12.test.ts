import { describe, expect, it } from "vitest";
import {
  addDays,
  availableActions,
  closeVersion,
  comparePositions,
  createCharacter,
  crisisView,
  Ctx,
  exposureLabel,
  isQuiet,
  LAUNDER_NET,
  makeIdeology,
  noteScandal,
  OFFICES,
  openInvestigation,
  performAction,
  publicApproval,
  resolveStory,
  runTicks,
  salaryTable,
  scheduleStory,
  STORY_DEFS,
  storyOf,
  StoryCtx,
  weeklyFade,
  type PersonRow,
  type WorldState,
} from "../src";
import { Effects } from "../src/story/effects";
import { freshWorld } from "./helpers";

let n = 0;
function createPlayer(state: WorldState, over: { uf: string }): PersonRow {
  const ctx = new Ctx(state, "action:setup");
  return createCharacter(ctx, { userId: `00000000-0000-0000-0000-0000000031${String(++n).padStart(2, "0")}`, name: "Marina Teste Azevedo", uf: over.uf, age: 41, profession: "professor", origin: "classe_media", interests: [], ideology: {} }).person!;
}

const act = (state: WorldState, id: string, action: string, params: Record<string, string> = {}) => performAction(new Ctx(state, `acao-${action}-${state.world.tick}`), id, action, params);

describe("aprovação de cada político", () => {
  it("todo mandato tem uma aprovação estável no mês, que varia de um nome para outro", () => {
    const { state } = freshWorld("aprovacao");
    const withOffice = [...state.t.persons.values()].filter((p) => p.office_code && p.status === "ACTIVE");
    expect(withOffice.length).toBeGreaterThan(40);
    const list = withOffice.map((p) => publicApproval(state, p)!);
    for (const v of list) {
      expect(v).toBeGreaterThanOrEqual(4);
      expect(v).toBeLessThanOrEqual(92);
    }
    expect(new Set(list).size).toBeGreaterThan(15);
    const mean = list.reduce((a, b) => a + b, 0) / list.length;
    expect(mean).toBeGreaterThan(40);
    expect(mean).toBeLessThan(65);
    const one = withOffice.find((p) => p.office_code === "SENADOR")!;
    expect(publicApproval(state, one)).toBe(publicApproval(state, one));
    // muda devagar: de um mês para o outro, poucos pontos
    const next = publicApproval(state, one, addDays(state.world.game_date, 31))!;
    expect(Math.abs(next - publicApproval(state, one)!)).toBeLessThanOrEqual(6);
    // crise aberta derruba: o mesmo nome, com o escândalo no auge
    const sen = state.t.person_states.get(one.id);
    if (sen) {
      const calm = publicApproval(state, one)!;
      sen.scandal = 90;
      expect(publicApproval(state, one)!).toBeLessThan(calm - 25);
      sen.scandal = 0;
    }
    const nobody = [...state.t.persons.values()].find((p) => !p.office_code)!;
    expect(publicApproval(state, nobody)).toBeNull();
    const pres = state.t.persons.get(state.world.gov.president_id!)!;
    expect(publicApproval(state, pres)).toBe(Math.round(state.world.gov.approval));
  });
});

describe("salários e posições", () => {
  it("a tabela traz todos os cargos, com o líquido menor que o bruto", () => {
    const { state } = freshWorld("salarios");
    const me = createPlayer(state, { uf: "PE" });
    const rows = salaryTable(new Ctx(state, "view"), me, state.t.person_states.get(me.id));
    for (const o of Object.keys(OFFICES)) expect(rows.some((r) => r.office === o), o).toBe(true);
    for (const r of rows) {
      expect(r.gross).toBeGreaterThan(0);
      expect(r.net).toBeLessThanOrEqual(r.gross);
    }
    const g = (id: string) => rows.find((r) => r.id === id)!.gross;
    expect(g("DEP_FEDERAL")).toBeGreaterThan(g("DEP_ESTADUAL"));
    expect(g("DEP_ESTADUAL")).toBeGreaterThan(g("VEREADOR"));
    expect(rows.map((r) => r.gross)).toEqual([...rows.map((r) => r.gross)].sort((a, b) => a - b));
  });

  it("a comparação de posições acha onde concordam e onde discordam", () => {
    const a = makeIdeology({ economy: -60, social: -40, security: -20 });
    const b = makeIdeology({ economy: 60, social: -35, security: -20 });
    const c = comparePositions(a, b);
    expect(c.near).toContain("security");
    expect(c.far).toEqual(["economy"]);
    expect(comparePositions(a, a).match).toBe(100);
    expect(c.match).toBeLessThan(comparePositions(a, a).match);
  });
});

function inCrisis(seed: string) {
  const { state } = freshWorld(seed);
  const me = createPlayer(state, { uf: "PE" }) as PersonRow;
  const st = state.t.person_states.get(me.id)!;
  st.energy = 100;
  st.political_capital = 50;
  st.money = 500_000;
  noteScandal(me, st, state.world.game_date, 40, "REPORTAGEM", "Reportagem sobre contratos da prefeitura");
  return { state, me, st };
}

describe("gestão de escândalos", () => {
  it("guarda o motivo de cada mudança e separa a exposição do avanço da investigação", () => {
    const { state, me, st } = inCrisis("crise-motivos");
    openInvestigation(new Ctx(state, "abre"), me, { authority: "MP", initialEvidence: 0.3, actIds: [], reason: "Caso começou por colaboração premiada de um envolvido", channel: "COLABORACAO" });
    const v = crisisView(new Ctx(state, "view"), me, st);
    expect(v.exposure).toBeGreaterThanOrEqual(44);
    expect(exposureLabel(v.exposure)).toBe("nas manchetes");
    expect(v.causes[0]).toMatchObject({ source: "DELACAO" });
    expect(v.causes[1]).toMatchObject({ source: "REPORTAGEM", delta: 40 });
    expect(v.inv?.evidence).toBeCloseTo(0.3);
    expect(v.weeks).toBeGreaterThan(5);
    expect(v.tips.length).toBeGreaterThan(0);
  });

  it("sem novidade a exposição cai toda semana, e mais depressa fora dos holofotes", () => {
    const base = { quiet: false, sinceUp: 30, trial: false, convicted: false, visibility: 20 };
    expect(weeklyFade(40, { ...base, sinceUp: 3 })).toBe(0);
    expect(weeklyFade(40, base)).toBeGreaterThan(2);
    expect(weeklyFade(40, { ...base, quiet: true })).toBeGreaterThan(weeklyFade(40, base) * 2);
    expect(weeklyFade(40, { ...base, trial: true })).toBeLessThan(weeklyFade(40, base));
    const { state, me, st } = inCrisis("crise-tempo");
    runTicks(state, { target: state.world.tick + 60, maxTicks: 60 });
    expect(st.scandal).toBeLessThan(40);
    expect(st.story!.crise!.log.some((e) => e.source === "TEMPO" && e.delta < 0)).toBe(true);
    expect(state.t.persons.get(me.id)!.status).toBe("ACTIVE");
  });

  it("fora dos holofotes: a agenda pública para, e dá para voltar antes", () => {
    const { state, me, st } = inCrisis("crise-silencio");
    const r = act(state, me.id, "crise_silencio");
    expect(r.ok, r.message).toBe(true);
    expect(isQuiet(st, state.world.game_date)).toBe(true);
    const reason = (id: string) => availableActions(new Ctx(state, "view"), me.id).find((a) => a.def.id === id)!.reason;
    expect(reason("evento_local")).toMatch(/fora dos holofotes/);
    expect(reason("crise_entrevista")).toMatch(/fora dos holofotes/);
    expect(reason("comicio")).toMatch(/fora dos holofotes/);
    expect(reason("trabalhar") ?? "").not.toMatch(/holofotes/);
    expect(act(state, me.id, "crise_voltar").ok).toBe(true);
    expect(isQuiet(st, state.world.game_date)).toBe(false);
    expect(reason("evento_local") ?? "").not.toMatch(/holofotes/);
  });

  it("a entrevista grava a versão, e o depoimento semanas depois traz o caso de volta", () => {
    const { state, me, st } = inCrisis("crise-entrevista");
    const before = st.scandal;
    const r = act(state, me.id, "crise_entrevista", { versao: "PUBLICO" });
    expect(r.ok, r.message).toBe(true);
    expect(st.scandal).toBeLessThan(before);
    const version = st.story!.crise!.versions[0];
    expect(version).toMatchObject({ kind: "PUBLICO", status: "DE_PE" });
    expect(st.story!.queue.some((q) => q.def === "crise_testemunha" || q.def === "crise_versao_vale")).toBe(true);
    expect(act(state, me.id, "crise_entrevista", { versao: "NEGOU" }).message).toMatch(/Outra entrevista/);
    // o depoimento
    const ctx = new Ctx(state, "depoimento");
    const c = new StoryCtx(ctx, me, st, ctx.rng("x", "y"));
    const def = STORY_DEFS.crise_testemunha;
    const b = def.when(c, { version: version.id })!;
    const shown = def.render(c, b);
    expect(shown.text).toContain(version.quote);
    const low = st.scandal;
    const text = def.resolve(c, b, "silencio", new Effects(c, { title: shown.title, tags: def.tags }));
    expect(text).toMatch(/versões/);
    expect(st.scandal).toBeGreaterThan(low + 5);
    expect(version.status).toBe("DESMENTIDA");
    expect(st.story!.crise!.log[0].cause).toMatch(/desmentiu/);
    // versão já fechada não volta
    expect(def.when(c, { version: version.id })).toBeNull();
  });

  it("mudar a pauta custa dinheiro e aliado custa capital político", () => {
    const { state, me, st } = inCrisis("crise-pauta");
    const money = st.money;
    const r = act(state, me.id, "crise_pauta", { pauta: "tema:saude" });
    expect(r.ok, r.message).toBe(true);
    expect(st.money).toBeLessThan(money);
    expect(st.story!.crise!.log[0].cause).toMatch(/pauta|assunto/i);
    st.party_standing = 10;
    expect(availableActions(new Ctx(state, "view"), me.id).find((a) => a.def.id === "crise_aliado")!.reason).toMatch(/Ninguém próximo/);
  });

  it("as escolhas do depoimento e da cobrança do partido entram na história e se resolvem", () => {
    const { state, me, st } = inCrisis("crise-historia");
    st.story = storyOf(st, me, state.world.game_date);
    st.story.crise!.versions.unshift({ id: "v1", on: state.world.game_date, kind: "NEGOU", topic: "o caso", quote: "\"Não.\"", inv: null, status: "DE_PE" });
    scheduleStory(st, "crise_testemunha", addDays(state.world.game_date, 1), { version: "v1" });
    let ev;
    for (let i = 0; i < 12 && !ev; i++) {
      runTicks(state, { target: state.world.tick + 1, maxTicks: 1 });
      ev = st.story.pending.find((e) => e.def === "crise_testemunha");
    }
    expect(ev).toBeTruthy();
    const r = resolveStory(new Ctx(state, "resp"), me.id, ev!.id, "reconhecer");
    expect(r.ok, r.message).toBe(true);
    expect(closeVersion(st, "v1", "DESMENTIDA", state.world.game_date)?.status).toBe("DESMENTIDA");
  });
});

describe("resgatar dinheiro não declarado", () => {
  it("resgata tudo de uma vez: 70% entram na conta e o crime fica no registro", () => {
    const { state } = freshWorld("resgate");
    const me = createPlayer(state, { uf: "PE" });
    const st = state.t.person_states.get(me.id)!;
    st.energy = 100;
    st.dirty_money = 330_000;
    const money = st.money;
    const r = act(state, me.id, "lavar_dinheiro", { amount: "tudo" });
    expect(r.ok, r.message).toBe(true);
    expect(st.dirty_money).toBe(0);
    expect(st.money - money).toBe(Math.round(330_000 * LAUNDER_NET));
    expect([...state.t.illicit_acts.values()].some((a) => a.person_id === me.id && a.kind === "LAVAGEM")).toBe(true);
  });
});
