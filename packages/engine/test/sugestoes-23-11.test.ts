import { describe, expect, it } from "vitest";
import { cityChoices, createCharacter, Ctx, partyStrengthIn, performAction, strengthLabel, type MandateRow } from "../src";
import { freshWorld } from "./helpers";

type World = ReturnType<typeof freshWorld>["state"];

const novo = (state: World, userId: string, uf = "PE") => {
  const r = createCharacter(new Ctx(state, `action:novo-${userId}`), { userId, name: "Jogadora Teste", uf, age: 40, profession: "advogado", origin: "classe_media", interests: [], ideology: {} });
  expect(r.ok, r.ok ? "" : r.error).toBe(true);
  return { me: r.person!, st: state.t.person_states.get(r.person!.id)! };
};

/** Põe o personagem num cargo, com o mandato em exercício. */
function seat(state: World, personId: string, office: MandateRow["office_code"], geo: string) {
  const p = state.t.persons.get(personId)!;
  const party = [...state.t.parties.values()].find((x) => x.status === "ATIVO")!;
  p.party_id ??= party.id;
  p.office_code = office;
  p.office_geo = geo;
  p.stage = "MANDATO";
  // personagem veterano: as missões de início já ficaram para trás (não mexem nas contas do teste)
  const st = state.t.person_states.get(personId)!;
  st.story!.start = { done: ["energia", "reuniao", "partido", "tempo", "acontecimento", "mes", "pre"] };
  const m: MandateRow = { id: `m_${personId}`, world_id: state.world.id, person_id: personId, office_code: office, geo, start_on: "2025-01-01", end_on: "2028-12-31", status: "ATIVO", election_id: null, approval: 50 };
  state.t.mandates.set(m.id, m);
  return m;
}

describe("sugestões de 23/11", () => {
  it("força dos partidos no estado (João Vitor): as cadeiras do estado somam certo", () => {
    const { state } = freshWorld("forca");
    const s = partyStrengthIn(state, "PE");
    const sum = (k: "governor" | "senators" | "federal" | "stateDeps" | "mayors") => [...s.values()].reduce((n, x) => n + x[k], 0);
    expect(sum("governor")).toBe(1);
    expect(sum("federal")).toBe(25);
    expect(sum("stateDeps")).toBe(49);
    expect(sum("mayors")).toBeGreaterThan(150);
    const best = [...s.entries()].sort((a, b) => b[1].score - a[1].score)[0];
    expect(strengthLabel(best[1])).toMatch(/dep\\.|prefeitura|governo/);
  });

  it("cidades para escolher: as maiores do estado, a do jogador e as capitais", () => {
    const { state } = freshWorld("cidades");
    const list = cityChoices(state, "PE", { include: "2610707", capitals: true });
    expect(list[0].value).toBe("2610707");
    expect(list.some((c) => c.label.startsWith("Recife"))).toBe(true);
    expect(list.some((c) => c.label === "São Paulo (SP)")).toBe(true);
  });

  it("emendas (Rian Andrade): cota por ano, cidade do estado e a prefeitura", () => {
    const { state } = freshWorld("emendas");
    const { me, st } = novo(state, "00000000-0000-4000-8000-0000000000d1");
    seat(state, me.id, "DEP_ESTADUAL", "PE");
    const cities = cityChoices(state, "PE", { include: me.municipality });
    const fora = performAction(new Ctx(state, "action:e0"), me.id, "destinar_emenda", { city: "3550308" });
    expect(fora.ok).toBe(false);
    for (let i = 0; i < 6; i++) {
      st.energy = 100;
      st.political_capital = 100;
      const r = performAction(new Ctx(state, `action:e${i + 1}`), me.id, "destinar_emenda", { city: cities[i].value });
      expect(r.ok, r.message).toBe(true);
      expect(r.message).toContain(`${i + 1} de 6`);
    }
    st.energy = 100;
    const sete = performAction(new Ctx(state, "action:e7"), me.id, "destinar_emenda", { city: cities[0].value });
    expect(sete.ok).toBe(false);
    expect(sete.message).toContain("Novas emendas em janeiro");
  });

  it("renúncia (Pietro Brasil): no Legislativo a cadeira fica para o suplente; no Executivo, o vice assume", () => {
    const { state } = freshWorld("renuncia");
    const a = novo(state, "00000000-0000-4000-8000-0000000000d2");
    const m = seat(state, a.me.id, "VEREADOR", a.me.municipality);
    const r = performAction(new Ctx(state, "action:r1"), a.me.id, "renunciar_mandato", {});
    expect(r.ok, r.message).toBe(true);
    expect(m.status).toBe("ENCERRADO");
    expect(a.me.office_code).toBeNull();
    expect(a.me.stage).toBe("QUADRO");

    const b = novo(state, "00000000-0000-4000-8000-0000000000d3", "BA");
    seat(state, b.me.id, "PREFEITO", b.me.municipality);
    const r2 = performAction(new Ctx(state, "action:r2"), b.me.id, "renunciar_mandato", {});
    expect(r2.ok, r2.message).toBe(true);
    expect(r2.message).toMatch(/\(vice-prefeit[oa]\) assume até o fim do mandato/);
    const vice = [...state.t.mandates.values()].find((x) => x.id.startsWith("mvice") && x.office_code === "PREFEITO" && x.geo === b.me.municipality && x.status === "ATIVO");
    expect(vice && vice.person_id !== b.me.id).toBe(true);
    expect(state.t.persons.get(vice!.person_id)?.kind).not.toBe("REAL_ACTIVE_AT_SNAPSHOT");
    // sem impeachment aberto, não fica inelegível
    expect(b.st.ineligible_until ?? null).toBeNull();
  });

  it("projeto de lei com ementa e PEC (Pietro Brasil)", () => {
    const { state } = freshWorld("projetos");
    const { me, st } = novo(state, "00000000-0000-4000-8000-0000000000d4");
    seat(state, me.id, "DEP_ESTADUAL", "PE");
    st.energy = 100;
    st.political_capital = 50;
    const pecEstadual = performAction(new Ctx(state, "action:p1"), me.id, "apresentar_projeto", { kind: "PEC", axis: "economy", side: "1" });
    expect(pecEstadual.ok).toBe(false);
    const recusada = performAction(new Ctx(state, "action:p2"), me.id, "apresentar_projeto", { kind: "PL", axis: "economy", side: "1", ementa: "Homenagem ao presidente Lula pela obra" });
    expect(recusada.ok).toBe(false);
    const pl = performAction(new Ctx(state, "action:p3"), me.id, "apresentar_projeto", { kind: "PL", axis: "economy", side: "1", ementa: "Cria o passe livre estudantil nos ônibus intermunicipais" });
    expect(pl.ok, pl.message).toBe(true);
    const bill = [...state.t.bills.values()].find((b) => b.author_person_id === me.id);
    expect(bill?.chamber).toBe("ASSEMBLEIA:PE");
    expect(bill?.title).toBe(`PL de ${me.name}: Cria o passe livre estudantil nos ônibus intermunicipais`);

    const fed = novo(state, "00000000-0000-4000-8000-0000000000d5", "SP");
    seat(state, fed.me.id, "DEP_FEDERAL", "SP");
    fed.st.energy = 100;
    fed.st.political_capital = 40;
    const pec = performAction(new Ctx(state, "action:p4"), fed.me.id, "apresentar_projeto", { kind: "PEC", axis: "institutions", side: "1" });
    expect(pec.ok, pec.message).toBe(true);
    expect([...state.t.bills.values()].some((b) => b.author_person_id === fed.me.id && b.chamber === "CAMARA" && b.title.startsWith("PEC de"))).toBe(true);
    expect(fed.st.political_capital).toBeLessThanOrEqual(25);
  });

  it("transferência de domicílio eleitoral (João Vitor): 1 ano entre mudanças, custo e estado novo", () => {
    const { state } = freshWorld("domicilio");
    const { me, st } = novo(state, "00000000-0000-4000-8000-0000000000d6");
    st.energy = 100;
    const cedo = performAction(new Ctx(state, "action:d1"), me.id, "transferir_domicilio", { city: "3550308" });
    expect(cedo.ok).toBe(false);
    expect(cedo.message).toContain("1 ano");
    st.domicile_since = "2020-01-01";
    st.money = 100_000;
    st.reach.SP = 0;
    const r = performAction(new Ctx(state, "action:d2"), me.id, "transferir_domicilio", { city: "3550308" });
    expect(r.ok, r.message).toBe(true);
    expect(me.uf).toBe("SP");
    expect(me.municipality).toBe("3550308");
    expect(st.domicile_since).toBe(state.world.game_date);
    expect(st.money).toBeLessThan(100_000);
    expect(st.reach.SP).toBeGreaterThan(0);
  });
});
