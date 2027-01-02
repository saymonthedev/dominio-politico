import { describe, expect, it } from "vitest";
import { alignRounds, approvalGain, bumpApproval, createCharacter, Ctx, missionsFor, missionsView, performAction, runTicks, stepDays, storyOf } from "../src";
import { monthlyFinances } from "../src/finance";
import { attributeGain, monthlyAttributes } from "../src/story/effects";
import { freshWorld } from "./helpers";

const UID = "00000000-0000-0000-0000-000000000071";

function setup(seed: string) {
  const { state } = freshWorld(seed);
  const r = createCharacter(new Ctx(state, "action:setup"), { userId: UID, name: "Lia Teste", uf: "PE", age: 34, profession: "professor", origin: "classe_media", interests: [], ideology: {} });
  const me = state.t.persons.get(r.person!.id)!;
  const st = state.t.person_states.get(me.id)!;
  const act = (id: string, params: Record<string, string> = {}) => performAction(new Ctx(state, `action:${me.id}:${st.action_seq}`), me.id, id, params);
  return { state, me, st, act };
}

describe("atributos mais difíceis de manter no alto", () => {
  it("quem já tem muito ganha pouco a cada ação; no começo nada muda, e queda vale por inteiro", () => {
    expect(attributeGain(5, 8)).toBe(8);
    expect(attributeGain(90, 8)).toBeCloseTo(1.6, 5);
    expect(attributeGain(90, -8)).toBe(-8);
    const { st, act } = setup("atrib-1");
    st.money = 100_000;
    st.debate_prep = 5;
    expect(act("curso").ok).toBe(true);
    expect(st.debate_prep).toBeCloseTo(13, 1);
    st.debate_prep = 90;
    st.energy = 100;
    st.action_log = {};
    expect(act("curso").ok).toBe(true);
    expect(st.debate_prep).toBeCloseTo(91.6, 1);
  });

  it("no máximo, cai aos poucos por mês vivido; quem dirige o partido não perde prestígio", () => {
    const { st } = setup("atrib-2");
    Object.assign(st, { political_capital: 100, debate_prep: 100, activism: 100, party_standing: 100 });
    monthlyAttributes(st);
    expect([st.political_capital, st.debate_prep, st.activism, st.party_standing]).toEqual([97.6, 96.5, 96.5, 98.5]);
    for (let m = 0; m < 240; m++) monthlyAttributes(st);
    // nunca passa do piso: a etapa da carreira não volta atrás por causa disso
    expect(st.political_capital).toBeGreaterThanOrEqual(40);
    expect(st.activism).toBeGreaterThanOrEqual(30);
    expect(st.party_standing).toBeGreaterThanOrEqual(45);
    st.party_standing = 100;
    monthlyAttributes(st, true);
    expect(st.party_standing).toBe(100);
    Object.assign(st, { political_capital: 12, debate_prep: 8, activism: 3, party_standing: 10 });
    monthlyAttributes(st);
    expect([st.political_capital, st.debate_prep, st.activism, st.party_standing]).toEqual([12, 8, 3, 10]);
  });

  it("o capital político não enche mais sozinho no fechamento do mês", () => {
    const { state, me, st } = setup("atrib-3");
    me.office_code = "DEP_FEDERAL";
    me.office_geo = "PE";
    st.political_capital = 50;
    monthlyFinances(new Ctx(state, "tick"));
    expect(st.political_capital).toBe(50);
  });

  it("só o mês que a pessoa jogou conta: nas rodadas, o mundo andar sem ela não tira nada", () => {
    const { state, me, st } = setup("atrib-4");
    alignRounds(state, Date.parse("2026-11-10T19:30:00.000Z"));
    Object.assign(st, { political_capital: 90, debate_prep: 90, activism: 90 });
    runTicks(state, { target: state.world.tick + 40, maxTicks: 40 });
    expect([st.political_capital, st.debate_prep, st.activism]).toEqual([90, 90, 90]);
    // vivendo os próprios dias, o dia 1 chega e conta
    const month = state.world.game_date.slice(0, 7);
    for (let i = 0; i < 45 && (st.story?.personal?.date ?? month).slice(0, 7) === month; i++) {
      st.story!.pending = [];
      stepDays(state, me.id, { days: 1, personalCap: state.world.tick + 60 });
    }
    expect(st.story!.personal!.date.slice(0, 7) > month).toBe(true);
    expect(st.debate_prep).toBeLessThan(90);
  });

  it("a aprovação do mandato sobe cada vez menos acima da metade e desce por inteiro", () => {
    expect(approvalGain(45, 2)).toBe(2);
    expect(approvalGain(69, 2)).toBeCloseTo(1, 5);
    expect(approvalGain(95, 2)).toBeCloseTo(0.4, 5);
    const { state, me, st } = setup("atrib-5");
    me.office_code = "VEREADOR";
    me.office_geo = me.municipality;
    storyOf(st, me, state.world.game_date).approval = 80;
    bumpApproval(me, st, state.world.game_date, 2, "teste");
    expect(st.story!.approval).toBeCloseTo(80.4, 1);
    bumpApproval(me, st, state.world.game_date, -2, "teste");
    expect(st.story!.approval).toBeCloseTo(78.4, 1);
  });

  it("a missão da semana mostra e paga o capital que vale agora", () => {
    const { state, me, st, act } = setup("atrib-6");
    st.political_capital = 90;
    const view = missionsView(me, st, state.world.game_date).items.find((x) => x.id === "principal")!;
    expect(missionsFor(me, st).find((x) => x.id === "principal")!.reward.capital).toBe(3);
    expect(view.reward.capital).toBeCloseTo(0.6, 5);
    let paid = "";
    for (const id of ["evento_local", "trabalhar", "evento_local"]) {
      st.energy = 100;
      paid = act(id).message;
    }
    expect(paid).toContain("+0,6 de capital político");
  });
});
