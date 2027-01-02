import { describe, expect, it } from "vitest";
import { alignRounds, createCharacter, Ctx, personalDay, resolveStory, stepDays, storyOf, type WorldState } from "../src";
import { freshWorld } from "./helpers";

const UID = "00000000-0000-0000-0000-000000000072";

function setup(seed: string) {
  const { state } = freshWorld(seed);
  const r = createCharacter(new Ctx(state, "action:setup"), { userId: UID, name: "Lia Teste", uf: "PE", age: 34, profession: "professor", origin: "classe_media", interests: [], ideology: {} });
  const me = state.t.persons.get(r.person!.id)!;
  return { state, me, st: state.t.person_states.get(me.id)! };
}

/** responde tudo o que está esperando, como quem joga */
function answerAll(state: WorldState, id: string) {
  const st = state.t.person_states.get(id)!;
  for (const ev of [...storyOf(st).pending]) resolveStory(new Ctx(state, `action:${id}:${st.action_seq}`), id, ev.id, (ev.choices.find((c) => !c.locked) ?? ev.choices[0])?.id ?? "ok");
}

describe("botão Próximo dia", () => {
  it("os dias sem nada passam sozinhos e o relógio para no primeiro com novidade", () => {
    const { state, me } = setup("proximo-1");
    const sizes: number[] = [];
    for (let i = 0; i < 40; i++) {
      const from = state.world.game_date;
      const r = stepDays(state, me.id, { days: 15, untilEvent: true });
      expect(r.days.length).toBeGreaterThan(0);
      expect(r.days.length).toBeLessThanOrEqual(15);
      expect(r.days.slice(0, -1).every((d) => d.quiet)).toBe(true);
      const last = r.days[r.days.length - 1];
      if (r.days.length < 15) {
        expect(["novidade", "decisao"]).toContain(r.stop);
        expect(last.quiet).toBe(false);
      }
      expect(state.world.game_date > from).toBe(true);
      sizes.push(r.days.length);
      answerAll(state, me.id);
    }
    // não é um salto: na maioria das vezes, poucos dias; e às vezes um só
    expect(Math.min(...sizes)).toBe(1);
    expect(sizes.reduce((a, b) => a + b, 0) / sizes.length).toBeLessThan(7);
  });

  it("aviso também é novidade (e aparece na linha do dia); sem o botão, o salto segue como antes", () => {
    const { state, me } = setup("proximo-2");
    const r = stepDays(state, me.id, { days: 60 });
    const noted = r.days.filter((d) => d.notes?.length);
    for (const d of noted) {
      expect(d.quiet).toBe(false);
      expect(d.notes![0].title).toBeTruthy();
    }
    expect(r.stop === "novidade").toBe(false);
  });

  it("no mundo compartilhado, não passa do fim da rodada", () => {
    const { state, me } = setup("proximo-3");
    alignRounds(state, Date.parse("2026-11-10T19:30:00.000Z"));
    const cap = state.world.tick + 6;
    for (let i = 0; i < 12; i++) {
      stepDays(state, me.id, { days: 15, personalCap: cap, untilEvent: true });
      answerAll(state, me.id);
    }
    expect(personalDay(state, me.id).tick).toBe(cap);
    expect(stepDays(state, me.id, { days: 15, personalCap: cap, untilEvent: true }).stop).toBe("rodada");
  });
});
