import { describe, expect, it } from "vitest";
import { budgetView, cityChoices, createCharacter, Ctx, impeachmentGrounds, monthlyBudgets, performAction, type MandateRow } from "../src";
import { freshWorld } from "./helpers";

describe("orçamento do Executivo (sugestão de Rian Andrade)", () => {
  it("investir rende aprovação; passar do orçamento deixa as contas no vermelho; o Tribunal de Contas rejeita", () => {
    const { state } = freshWorld("orcamento");
    // prefeito(a) de uma cidade que não é capital (a capital já tem o prefeito do ponto de partida)
    const city = cityChoices(state, "PE")[1].value;
    const r = createCharacter(new Ctx(state, "action:novo"), { userId: "00000000-0000-4000-8000-0000000000f1", name: "Prefeita Teste", uf: "PE", city, age: 45, profession: "advogado", origin: "classe_media", interests: [], ideology: {} });
    expect(r.ok, r.ok ? "" : r.error).toBe(true);
    const me = r.person!;
    const st = state.t.person_states.get(me.id)!;
    st.story!.start = { done: ["energia", "reuniao", "partido", "tempo", "acontecimento", "mes", "pre"] };
    me.party_id = [...state.t.parties.values()].find((x) => x.status === "ATIVO")!.id;
    me.office_code = "PREFEITO";
    me.office_geo = city;
    me.stage = "MANDATO";
    const m: MandateRow = { id: "m_prefeita", world_id: state.world.id, person_id: me.id, office_code: "PREFEITO", geo: city, start_on: "2025-01-01", end_on: "2028-12-31", status: "ATIVO", election_id: null, approval: 50 };
    state.t.mandates.set(m.id, m);

    const view0 = budgetView(new Ctx(state, "view"), me, st)!;
    expect(view0.total).toBeGreaterThan(1_000_000);

    st.energy = 100;
    const a1 = performAction(new Ctx(state, "action:o1"), me.id, "investir_orcamento", { area: "saude", share: "10" });
    expect(a1.ok, a1.message).toBe(true);
    expect(a1.message).toContain("investidos em saúde");
    const view1 = budgetView(new Ctx(state, "view"), me, st)!;
    expect(view1.spent).toBe(Math.round(view1.total * 0.1));

    // 10% + 7 x 20% = 150%: passa do orçamento
    let last = a1.message;
    for (let i = 0; i < 7; i++) {
      st.energy = 100;
      const r2 = performAction(new Ctx(state, `action:o${i + 2}`), me.id, "investir_orcamento", { area: i % 2 ? "obras" : "educacao", share: "20" });
      expect(r2.ok, r2.message).toBe(true);
      last = r2.message;
    }
    expect(last).toContain("passaram do orçamento");
    const view2 = budgetView(new Ctx(state, "view"), me, st)!;
    expect(view2.over).toBeGreaterThan(view2.total * 0.25);

    // virada do mês: contas no vermelho e o alerta do Tribunal de Contas
    const year = Number(state.world.game_date.slice(0, 4));
    state.world.game_date = `${year}-12-01`;
    const ctxMes = new Ctx(state, "tick:mes");
    monthlyBudgets(ctxMes);
    expect(ctxMes.changes.get("notifications").some((n) => n.person_id === me.id && /Tribunal de Contas/.test(n.title))).toBe(true);

    // ano novo: as contas são julgadas e rejeitadas; vira motivo de impeachment
    state.world.game_date = `${year + 1}-01-01`;
    const ctxAno = new Ctx(state, "tick:ano");
    monthlyBudgets(ctxAno);
    expect(ctxAno.changes.get("notifications").some((n) => n.person_id === me.id && /rejeitadas/.test(n.title))).toBe(true);
    expect(st.story?.orcamento?.year).toBe(year + 1);
    expect(impeachmentGrounds(new Ctx(state, "view"), me, m)).toContain("contas rejeitadas");
  });

  it("só quem governa investe o orçamento", () => {
    const { state } = freshWorld("orcamento-nao");
    const r = createCharacter(new Ctx(state, "action:novo2"), { userId: "00000000-0000-4000-8000-0000000000f2", name: "Cidadã Teste", uf: "PE", age: 30, profession: "professor", origin: "classe_media", interests: [], ideology: {} });
    const res = performAction(new Ctx(state, "action:x"), r.person!.id, "investir_orcamento", { area: "saude", share: "10" });
    expect(res.ok).toBe(false);
    expect(res.message).toContain("prefeito, governador e presidente");
  });
});
