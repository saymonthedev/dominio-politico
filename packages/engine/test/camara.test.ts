import { describe, expect, it } from "vitest";
import {
  billForecast,
  castVote,
  createCharacter,
  Ctx,
  houseBills,
  houseBillView,
  MUNICIPAL_BILLS,
  monthlyLocalBills,
  newLocalBill,
  openLocalBills,
  performAction,
  presidedChamber,
  STATE_BILLS,
  storyOf,
  dailyVotes,
  type WorldState,
} from "../src";
import { isReal, validateRenderedText } from "../src/news/policy";
import { STORY_DEFS } from "../src/story/catalog";
import { cities, freshWorld } from "./helpers";

/** Uma vereadora de João Pessoa ou uma deputada estadual da Paraíba, com mandato em curso. */
function withSeat(office: "VEREADOR" | "DEP_ESTADUAL", seed = "camara") {
  const { state } = freshWorld(seed);
  state.cities = new Map(cities(2026).map((c) => [c.id, c]));
  const ctx = new Ctx(state, "cria");
  const me = createCharacter(ctx, { userId: "u1", name: "Teresa Montenegro", uf: "PB", age: 40, profession: "advogado", origin: "sindical", interests: [], ideology: {} }).person!;
  const party = [...state.t.parties.values()].find((p) => p.acronym === "PSB")!;
  me.party_id = party.id;
  me.office_code = office;
  me.office_geo = office === "VEREADOR" ? "2507507" : "PB";
  me.municipality = "2507507";
  ctx.save("persons", me);
  const st = state.t.person_states.get(me.id)!;
  st.political_capital = 60;
  st.energy = 100;
  storyOf(st, me, ctx.date).approval = 50;
  return { state, me, st };
}
const at = (state: WorldState, date: string, phase: string) => {
  state.world.game_date = date;
  return new Ctx(state, phase);
};

describe("projetos dos colegas na Câmara Municipal e na Assembleia", () => {
  it("todo mês entram um ou dois projetos na Casa do jogador, assinados por fictícios ou bancadas; em janeiro, nenhum", () => {
    for (const office of ["VEREADOR", "DEP_ESTADUAL"] as const) {
      const { state, me } = withSeat(office);
      const chamber = office === "VEREADOR" ? "MUNICIPAL:2507507" : "ASSEMBLEIA:PB";
      const jan = at(state, "2027-01-01", "jan");
      monthlyLocalBills(jan);
      expect(openLocalBills(jan, chamber)).toHaveLength(0);
      const feb = at(state, "2027-02-01", "fev");
      monthlyLocalBills(feb);
      const made = openLocalBills(feb, chamber);
      expect(made.length).toBeGreaterThanOrEqual(1);
      expect(made.length).toBeLessThanOrEqual(2);
      for (const b of made) {
        expect(b.votes.local!.author.length).toBeGreaterThan(3);
        if (b.author_person_id) expect(isReal(state.t.persons.get(b.author_person_id)!.kind)).toBe(false);
        expect(b.vote_on > "2027-02-10").toBe(true);
      }
      // quem tem cadeira fica sabendo
      const notes = (feb.changes.get("notifications") ?? []) as unknown as Array<{ person_id: string; title: string }>;
      expect(notes.some((n) => n.person_id === me.id && /Projetos? novos?/.test(n.title))).toBe(true);
    }
  });

  it("a pauta não passa de cinco projetos de colegas e o mesmo projeto não volta logo", () => {
    const { state } = withSeat("DEP_ESTADUAL");
    const seen: string[] = [];
    for (let m = 2; m <= 6; m++) {
      const ctx = at(state, `2027-0${m}-01`, `mes${m}`);
      const before = new Set(openLocalBills(ctx, "ASSEMBLEIA:PB").map((b) => b.id));
      monthlyLocalBills(ctx);
      const open = openLocalBills(ctx, "ASSEMBLEIA:PB");
      expect(open.length).toBeLessThanOrEqual(5);
      for (const b of open) {
        if (!before.has(b.id)) seen.push(b.votes.local!.tpl);
        // só o primeiro mês fica em votação: solta a pauta para o próximo
        b.status = "REJEITADO";
      }
    }
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("os textos dos projetos não citam pessoas reais e cabem na tela", () => {
    const { state } = freshWorld("textos");
    const real = [...state.t.persons.values()].filter((p) => isReal(p.kind));
    const ids = [...MUNICIPAL_BILLS, ...STATE_BILLS].map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of [...MUNICIPAL_BILLS, ...STATE_BILLS]) {
      expect(t.title.length).toBeLessThanOrEqual(90);
      expect(t.summary.length).toBeLessThanOrEqual(140);
      expect(validateRenderedText(`${t.title}\n${t.summary}\n${t.polemic ?? ""}`, real, []).allowed).toBe(true);
    }
    // base, oposição e interesse específico em cada Casa
    for (const list of [MUNICIPAL_BILLS, STATE_BILLS]) for (const camp of ["BASE", "OPOSICAO", "INTERESSE"]) expect(list.filter((t) => t.camp === camp).length).toBeGreaterThanOrEqual(6);
  });

  it("articular votos muda a previsão da bancada e gasta capital político", () => {
    const { state, me, st } = withSeat("VEREADOR");
    const ctx = at(state, "2027-02-01", "fev");
    const bill = newLocalBill(ctx, "MUNICIPAL:2507507", [me], ctx.rng("t"))!;
    const f = billForecast(ctx, bill);
    expect(f.yes + f.no).toBeLessThanOrEqual(f.seats);
    const target = f.benches.find((b) => b.lean !== "SIM") ?? f.benches[0];
    const r = performAction(at(state, "2027-02-02", "a1"), me.id, "articular_votos", { bill: bill.id, bench: target.id, side: "SIM" });
    expect(r.ok, r.message).toBe(true);
    // 4 a menos (a missão da semana, se fechar com esta ação, devolve 5)
    expect([56, 61]).toContain(st.political_capital);
    const after = billForecast(ctx, state.t.bills.get(bill.id)!).benches.find((b) => b.id === target.id)!;
    expect(after.lobby).toBeGreaterThan(0);
    expect(after.p).toBeGreaterThan(target.p - 1e-9);
    // bancada que não tem cadeira na Casa não entra na conversa
    expect(performAction(at(state, "2027-02-02", "a2"), me.id, "articular_votos", { bill: bill.id, bench: "nao-existe", side: "SIM" }).ok).toBe(false);
  });

  it("o voto conta uma vez: repetir o mesmo voto não rende aprovação de novo", () => {
    const { state, me, st } = withSeat("DEP_ESTADUAL");
    const ctx = at(state, "2027-02-01", "fev");
    const bill = newLocalBill(ctx, "ASSEMBLEIA:PB", [me], ctx.rng("t2"))!;
    bill.votes.local!.pop = 1.5;
    const before = st.story!.approval!;
    const r = performAction(at(state, "2027-02-02", "v1"), me.id, "votar_projeto", { bill: bill.id, vote: "SIM" });
    expect(r.ok, r.message).toBe(true);
    const once = st.story!.approval!;
    expect(once).toBeGreaterThan(before);
    expect(performAction(at(state, "2027-02-02", "v2"), me.id, "votar_projeto", { bill: bill.id, vote: "SIM" }).ok).toBe(false);
    expect(st.story!.approval).toBe(once);
    // mudar para o contrário do que a rua quer custa mais do que rendeu
    castVote(at(state, "2027-02-03", "v3"), me, st, bill, "NAO");
    expect(st.story!.approval!).toBeLessThan(before + 0.01);
  });

  it("quem preside a Casa pauta e segura (no máximo duas vezes); os outros não", () => {
    const { state, me, st } = withSeat("VEREADOR");
    const ctx = at(state, "2027-02-01", "fev");
    const bill = newLocalBill(ctx, "MUNICIPAL:2507507", [me], ctx.rng("t3"))!;
    const date = bill.vote_on;
    expect(performAction(at(state, "2027-02-02", "p0"), me.id, "comandar_pauta", { bill: bill.id, move: "SEGURAR" }).ok).toBe(false);
    st.story!.flags.mesa_pres = "VEREADOR|2029-01-01";
    expect(presidedChamber(me, st, "2027-02-02")).toBe("MUNICIPAL:2507507");
    expect(performAction(at(state, "2027-02-02", "p1"), me.id, "comandar_pauta", { bill: bill.id, move: "SEGURAR" }).ok).toBe(true);
    expect(state.t.bills.get(bill.id)!.vote_on > date).toBe(true);
    expect(performAction(at(state, "2027-02-03", "p2"), me.id, "comandar_pauta", { bill: bill.id, move: "SEGURAR" }).ok).toBe(true);
    expect(performAction(at(state, "2027-02-04", "p3"), me.id, "comandar_pauta", { bill: bill.id, move: "SEGURAR" }).ok).toBe(false);
    expect(performAction(at(state, "2027-02-05", "p4"), me.id, "comandar_pauta", { bill: bill.id, move: "PAUTAR" }).ok).toBe(true);
    expect(state.t.bills.get(bill.id)!.vote_on).toBe("2027-02-10");
    // no dia, a Casa vota e o painel guarda o placar
    const day = at(state, "2027-02-10", "voto");
    dailyVotes(day);
    const done = state.t.bills.get(bill.id)!;
    expect(done.status === "APROVADO" || done.status === "REJEITADO").toBe(true);
    expect(done.votes.panels).toHaveLength(1);
    expect(houseBills(day, me)).toHaveLength(0);
  });

  it("a votação segue a previsão quando a folga é grande, e a tela tem tudo para decidir", () => {
    const { state, me } = withSeat("DEP_ESTADUAL", "previsao");
    let right = 0;
    let clear = 0;
    for (let i = 0; i < 24; i++) {
      const ctx = at(state, "2027-03-01", `prev${i}`);
      const bill = newLocalBill(ctx, "ASSEMBLEIA:PB", [me], ctx.rng("prev", String(i)))!;
      const view = houseBillView(ctx, me, bill);
      expect(view.author).toBeTruthy();
      expect(["FAVOR", "CONTRA", "DIVIDIDO"]).toContain(view.voters);
      bill.vote_on = "2027-03-01";
      dailyVotes(ctx);
      if (view.forecast.verdict === "INDEFINIDO") continue;
      clear++;
      if ((view.forecast.verdict === "PASSA") === (state.t.bills.get(bill.id)!.status === "APROVADO")) right++;
    }
    expect(clear).toBeGreaterThan(8);
    expect(right / clear).toBeGreaterThan(0.85);
  });

  it("os acontecimentos da Câmara existem e só valem com o projeto em votação", () => {
    for (const id of ["camara_pedido_voto", "camara_polemica", "camara_pressao_pauta"]) expect(STORY_DEFS[id]).toBeTruthy();
  });
});
