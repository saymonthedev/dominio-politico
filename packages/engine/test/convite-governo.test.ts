import { describe, expect, it } from "vitest";
import { betweenJob, createCharacter, Ctx, dailyBetween, monthlyBetween, performAction } from "../src";
import { freshWorld } from "./helpers";

type World = ReturnType<typeof freshWorld>["state"];

/** O prefeito da capital do jogador, com o partido do jogador; fictício ou não, conforme o teste. */
function setup(state: World, userId: string, fictional: boolean) {
  const r = createCharacter(new Ctx(state, `action:novo-${userId}`), { userId, name: "Convidada Teste", uf: "BA", age: 38, profession: "advogado", origin: "classe_media", interests: [], ideology: {} });
  expect(r.ok, r.ok ? "" : r.error).toBe(true);
  const me = r.person!;
  const st = state.t.person_states.get(me.id)!;
  const m = [...state.t.mandates.values()].find((x) => x.status === "ATIVO" && x.office_code === "PREFEITO" && x.geo === me.municipality)!;
  expect(m).toBeTruthy();
  const boss = state.t.persons.get(m.person_id)!;
  if (fictional) boss.kind = "FICTIONAL_GENERATED";
  me.party_id = boss.party_id;
  me.stage = "FILIADO";
  me.reputation = 60;
  return { me, st, m, boss };
}

/** Passa os meses (dia 1) até sair um convite, no máximo `n`. */
function months(state: World, n: number, stop: () => boolean) {
  for (let i = 0; i < n && !stop(); i++) {
    const d = new Date(Date.UTC(2027, i, 1)).toISOString().slice(0, 10);
    state.world.game_date = d;
    monthlyBetween(new Ctx(state, `tick:mes-${i}`));
  }
}

describe("convite para o governo (sugestão de Daniel Correa)", () => {
  it("prefeito fictício convida; aceitar dá a pasta e o salário; a pasta acaba com o mandato dele", () => {
    const { state } = freshWorld("convite");
    const { me, st, m, boss } = setup(state, "00000000-0000-4000-8000-0000000000e1", true);
    months(state, 36, () => !!st.story?.convite_secretaria);
    const inv = st.story?.convite_secretaria;
    expect(inv?.by).toBe(boss.id);
    expect(inv?.post).toMatch(/^Secretaria Municipal/);

    st.energy = 100;
    const r = performAction(new Ctx(state, "action:aceita"), me.id, "responder_convite_secretaria", { decision: "ACEITAR" });
    expect(r.ok, r.message).toBe(true);
    expect(st.story?.secretaria?.post).toBe(inv!.post);
    expect(betweenJob(st, state.world.game_date)?.label).toContain("secretário(a) municipal");

    // o mandato de quem nomeou acaba: a pasta sai junto
    m.status = "ENCERRADO";
    dailyBetween(new Ctx(state, "tick:fim"));
    expect(st.story?.secretaria).toBeNull();
  });

  it("pessoa real nunca convida", () => {
    const { state } = freshWorld("convite-real");
    const { st } = setup(state, "00000000-0000-4000-8000-0000000000e2", false);
    months(state, 36, () => !!st.story?.convite_secretaria);
    expect(st.story?.convite_secretaria ?? null).toBeNull();
  });
});
