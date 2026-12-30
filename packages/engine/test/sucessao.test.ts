import { describe, expect, it } from "vitest";
import {
  addDays,
  createCharacter,
  createRaces,
  Ctx,
  currentTerm,
  electHousePresidents,
  executiveMandate,
  fillVacancies,
  housePresident,
  isSuccessor,
  leaveExecutive,
  mendExecutive,
  OFFICES,
  pendingFor,
  presidentialLine,
  processMandates,
  resolveStory,
  runConventions,
  runFirstRound,
  runRunoff,
  runTicks,
  seatHolder,
  spawnProceduralCadre,
  storeVice,
  storyOf,
  UF_CODES,
  vacateExecutive,
  viceOf,
  yearlyRenewal,
  type MandateRow,
  type OfficeCode,
  type PersonRow,
  type WorldState,
} from "../src";
import { StoryCtx } from "../src/story/context";
import { endCareer } from "../src/story/life";
import { freshWorld } from "./helpers";

/** Um contexto por passo do teste, com fase própria: abrir o mesmo dia de novo repetiria os identificadores. */
let step = 0;
const tick = (state: WorldState) => new Ctx(state, `teste:${++step}`);

/** Mundo de 2026 depois das posses de janeiro e fevereiro de 2027. */
function sitting(seed: string): WorldState {
  const { state } = freshWorld(seed);
  state.world.game_date = "2027-02-01";
  processMandates(tick(state));
  return state;
}

/** Troca quem está na cadeira por um personagem fictício (eleito numa eleição simulada). */
function seat(state: WorldState, office: OfficeCode, geo: string, name: string, electionId = "e2026"): { p: PersonRow; m: MandateRow } {
  const ctx = tick(state);
  const party = [...state.t.parties.values()].sort((a, b) => (b.seats.camara ?? 0) - (a.seats.camara ?? 0))[0];
  const p = spawnProceduralCadre(ctx, { partyId: party.id, uf: geo.length === 2 && geo !== "BR" ? geo : "DF", municipality: geo.length > 2 ? geo : undefined, ideology: party.ideology, roleLabel: "teste", ageRange: [45, 50], name });
  const old = seatHolder(state, office, geo)!;
  const was = state.t.persons.get(old.person_id)!;
  was.office_code = null;
  was.office_geo = null;
  old.person_id = p.id;
  old.election_id = electionId;
  p.office_code = office;
  p.office_geo = geo;
  p.stage = "MANDATO";
  if (office === "PRESIDENTE") state.world.gov.president_id = p.id;
  return { p, m: old };
}

const player = (state: WorldState, name: string, uf: string, n: number) => {
  const p = createCharacter(new Ctx(state, "action:setup"), { userId: `00000000-0000-0000-0000-0000000004${String(n).padStart(2, "0")}`, name, uf, age: 44, profession: "advogado", origin: "classe_media", interests: [], ideology: {} }).person!;
  return { p, st: state.t.person_states.get(p.id)! };
};

const give = (state: WorldState, p: PersonRow, office: OfficeCode, geo: string, start: string, end: string, id: string): MandateRow => {
  const m: MandateRow = { id, world_id: state.world.id, person_id: p.id, office_code: office, geo, start_on: start, end_on: end, status: "ATIVO", election_id: "e2026", approval: 50 };
  state.t.mandates.set(id, m);
  p.office_code = office;
  p.office_geo = geo;
  p.stage = "MANDATO";
  return m;
};

describe("sucessão no Executivo (relato de Tiberio Lima)", () => {
  it("presidente sai: assume o vice registrado na eleição, com o mandato até o fim; sem vice, quem preside a Câmara; depois, o Senado", () => {
    const state = sitting("suc-ordem");
    state.world.game_date = "2028-03-10";
    const { p, m } = seat(state, "PRESIDENTE", "BR", "Otávio Presidente Teste");
    const e = state.t.elections.get("e2026")!;
    storeVice(tick(state), e, "PRESIDENTE", "BR", p.party_id, { id: null, name: "Helena Vice Teste", party_id: p.party_id });
    expect(viceOf(state, m)?.name).toBe("Helena Vice Teste");
    const end = m.end_on;

    // 1) o vice
    const ctx = tick(state);
    const vice = vacateExecutive(ctx, p, m, true, `após o impeachment de ${p.name}`)!.person;
    expect(vice.name).toBe("Helena Vice Teste");
    const mv = seatHolder(state, "PRESIDENTE", "BR")!;
    expect(mv.person_id).toBe(vice.id);
    expect(isSuccessor(mv)).toBe(true);
    expect(mv.end_on).toBe(end);
    expect(state.world.gov.president_id).toBe(vice.id);
    expect(p.office_code).toBeNull();
    expect(state.t.person_states.get(p.id)!.ineligible_until! > "2035").toBe(true);
    // o vice já assumiu: a linha de sucessão não mostra mais ninguém no lugar dele
    expect(viceOf(state, mv)).toBeNull();
    const news = ctx.changes.get("news_articles").find((n) => n.headline.includes("assume a Presidência da República"));
    expect(news?.body).toContain("impeachment");

    // 2) quem preside a Câmara (um fictício com cadeira nela)
    const dep = spawnProceduralCadre(tick(state), { partyId: p.party_id!, uf: "BA", ideology: p.ideology, roleLabel: "deputado", ageRange: [50, 55], reputation: 90 });
    const depMandate = give(state, dep, "DEP_FEDERAL", "BA", "2027-02-01", "2031-02-01", "man_dep_teste");
    electHousePresidents(tick(state));
    expect(housePresident(state, "DEP_FEDERAL")?.id).toBe(dep.id);
    expect(presidentialLine(state)[1].name).toBe(dep.name);
    const second = leaveExecutive(tick(state), mv, { why: "após a renúncia da vice", person: vice })!.person;
    expect(second.id).toBe(dep.id);
    expect(depMandate.status).toBe("ENCERRADO");
    expect(state.world.gov.president_id).toBe(dep.id);
    expect(dep.office_code).toBe("PRESIDENTE");

    // 3) com a Câmara sem presidente, quem preside o Senado
    const sen = spawnProceduralCadre(tick(state), { partyId: p.party_id!, uf: "SP", ideology: p.ideology, roleLabel: "senador", ageRange: [50, 55], reputation: 95 });
    give(state, sen, "SENADOR", "SP", "2027-02-01", "2035-02-01", "man_sen_teste");
    state.world.gov.mesas = { SENADOR: { id: sen.id, name: sen.name, party_id: sen.party_id, since: "2027-02-01", until: "2029-02-01" } };
    const third = leaveExecutive(tick(state), seatHolder(state, "PRESIDENTE", "BR")!, { why: "após a morte do presidente", person: dep })!.person;
    expect(third.id).toBe(sen.id);
  });

  it("jogador que preside a Câmara assume a Presidência quando não há mais vice, deixa a cadeira e é avisado; sem a idade do cargo, a fila anda", () => {
    const state = sitting("suc-jogador");
    state.world.game_date = "2028-03-10";
    const { p: pres, m } = seat(state, "PRESIDENTE", "BR", "Raul Presidente Teste");
    const { p, st } = player(state, "Lia Preside a Casa", "SC", 1);
    const cadeira = give(state, p, "DEP_FEDERAL", "SC", "2027-02-01", "2031-02-01", "man_jog");
    storyOf(st).flags.mesa_pres = "DEP_FEDERAL|2029-02-01";
    expect(housePresident(state, "DEP_FEDERAL")?.id).toBe(p.id);
    const vice = vacateExecutive(tick(state), pres, m, false, "após a renúncia")!.person;
    expect(vice.id).not.toBe(p.id);
    // novo demais para o cargo (35 anos): a vez passa
    const born = p.birth_year;
    p.birth_year = 1999;
    const other = leaveExecutive(tick(state), seatHolder(state, "PRESIDENTE", "BR")!, { why: "após a morte do vice", person: vice })!.person;
    expect(other.id).not.toBe(p.id);
    p.birth_year = born;
    const ctx = tick(state);
    const now = leaveExecutive(ctx, seatHolder(state, "PRESIDENTE", "BR")!, { why: "após a renúncia", person: other })!.person;
    expect(now.id).toBe(p.id);
    expect(p.office_code).toBe("PRESIDENTE");
    expect(cadeira.status).toBe("ENCERRADO");
    const notes = ctx.changes.get("notifications").filter((n) => n.person_id === p.id);
    expect(notes.some((n) => n.title.includes("assumiu a Presidência") && n.body.includes("deputad"))).toBe(true);
  });

  it("governador jogador que morre passa o governo ao vice da chapa; no Legislativo do vice, entra o suplente", () => {
    const state = sitting("suc-morte");
    state.world.game_date = "2028-06-05";
    const { p, st } = player(state, "Ciro Governador Teste", "PI", 2);
    const party = [...state.t.parties.values()][0];
    p.party_id = party.id;
    const old = seatHolder(state, "GOVERNADOR", "PI")!;
    old.person_id = p.id;
    p.office_code = "GOVERNADOR";
    p.office_geo = "PI";
    const mate = spawnProceduralCadre(tick(state), { partyId: party.id, uf: "PI", ideology: party.ideology, roleLabel: "deputada", ageRange: [50, 55] });
    const seatDep = give(state, mate, "DEP_ESTADUAL", "PI", "2027-02-01", "2031-02-01", "man_mate");
    storeVice(tick(state), state.t.elections.get("e2026")!, "GOVERNADOR", "PI", p.party_id, { id: mate.id, name: mate.name, party_id: mate.party_id });
    const ctx = tick(state);
    endCareer(new StoryCtx(ctx, p, st, ctx.rng("fim", p.id)), "MORTE", "causas naturais");
    expect(p.status).toBe("RETIRED");
    const now = seatHolder(state, "GOVERNADOR", "PI")!;
    expect(now.person_id).toBe(mate.id);
    expect(mate.office_code).toBe("GOVERNADOR");
    expect(seatDep.status).toBe("ENCERRADO");
    expect(ctx.changes.get("news_articles").some((n) => /assume o governo do Piauí/.test(n.headline) && n.body.includes("Após a morte de Ciro Governador Teste"))).toBe(true);
  });

  it("ninguém se aposenta no meio do mandato de governador, presidente ou prefeito", () => {
    const state = sitting("suc-aposenta");
    state.world.game_date = "2028-01-02";
    const { p } = seat(state, "GOVERNADOR", "CE", "Nelson Muito Idoso Teste");
    p.birth_year = 1920;
    for (let i = 0; i < 40; i++) {
      state.world.tick += 1;
      yearlyRenewal(tick(state));
    }
    expect(p.status).toBe("ACTIVE");
    expect(seatHolder(state, "GOVERNADOR", "CE")?.person_id).toBe(p.id);
  });

  it("conserta os mundos antigos: cargo vago, cargo com quem já saiu da vida pública e dois mandatos", () => {
    const state = sitting("suc-conserto");
    // domingo: na segunda o mundo confere os cargos
    state.world.game_date = "2028-03-05";
    // condenado: o mandato acabou e ninguém assumiu
    const a = seat(state, "GOVERNADOR", "MG", "Ana Cassada Teste");
    a.m.status = "ENCERRADO";
    a.m.end_on = "2027-09-01";
    a.p.status = "RETIRED";
    // presidente aposentado com o mandato aberto
    const b = seat(state, "PRESIDENTE", "BR", "Bento Aposentado Teste");
    b.p.status = "RETIRED";
    // prefeito que virou governador e ficou com os dois
    const c = seat(state, "GOVERNADOR", "RN", "Caio Dois Cargos Teste");
    const pref = seatHolder(state, "PREFEITO", "2408102")!;
    state.t.persons.get(pref.person_id)!.office_code = null;
    pref.person_id = c.p.id;
    // e um cargo que ficou só no registro
    const solto = spawnProceduralCadre(tick(state), { partyId: c.p.party_id!, uf: "GO", ideology: c.p.ideology, roleLabel: "teste" });
    solto.office_code = "DEP_ESTADUAL";
    solto.office_geo = "GO";
    runTicks(state, { target: state.world.tick + 1, maxTicks: 1 });
    expect(seatHolder(state, "GOVERNADOR", "MG")?.end_on).toBe("2031-01-06");
    const pres = seatHolder(state, "PRESIDENTE", "BR")!;
    expect(state.t.persons.get(pres.person_id)?.status).toBe("ACTIVE");
    expect(state.world.gov.president_id).toBe(pres.person_id);
    expect(executiveMandate(tick(state), c.p.id)?.office_code).toBe("GOVERNADOR");
    expect([...state.t.mandates.values()].filter((x) => x.person_id === c.p.id && x.status === "ATIVO")).toHaveLength(1);
    const natal = seatHolder(state, "PREFEITO", "2408102")!;
    expect(natal.person_id).not.toBe(c.p.id);
    expect(state.t.persons.get(natal.person_id)?.office_code).toBe("PREFEITO");
    expect(solto.office_code).toBeNull();
    // todos os governos têm gente, e ninguém acumula
    for (const uf of UF_CODES) expect(state.t.persons.get(seatHolder(state, "GOVERNADOR", uf)?.person_id ?? "")?.status, uf).toBe("ACTIVE");
    const seen = new Set<string>();
    for (const x of state.t.mandates.values()) {
      if (x.status !== "ATIVO") continue;
      expect(seen.has(x.person_id), x.person_id).toBe(false);
      seen.add(x.person_id);
    }
  });

  it("não mexe no ponto de partida real: antes da primeira posse simulada, ninguém assume nada", () => {
    const { state } = freshWorld("suc-inicio");
    const before = [...state.t.mandates.values()].filter((m) => m.status === "ATIVO").length;
    runTicks(state, { target: state.world.tick + 21, maxTicks: 21 });
    expect([...state.t.mandates.values()].some((m) => isSuccessor(m))).toBe(false);
    expect([...state.t.mandates.values()].filter((m) => m.status === "ATIVO")).toHaveLength(before);
    expect(state.world.gov.mesas).toBeUndefined();
  });

  it("eleito que cai antes da posse: o vice assume no dia dela", () => {
    const { state } = freshWorld("suc-antes-da-posse");
    state.world.game_date = "2026-12-20";
    const m = [...state.t.mandates.values()].find((x) => x.office_code === "GOVERNADOR" && x.geo === "SC" && x.status === "FUTURO")!;
    const p = state.t.persons.get(m.person_id)!;
    // só personagem fictício cai (pessoa real nunca é condenada)
    p.kind = "FICTIONAL_GENERATED";
    p.status = "RETIRED";
    m.status = "ENCERRADO";
    m.end_on = "2026-12-20";
    state.world.game_date = "2027-01-06";
    const ctx = tick(state);
    processMandates(ctx);
    expect(seatHolder(state, "GOVERNADOR", "SC")).toBeNull();
    mendExecutive(ctx);
    const now = seatHolder(state, "GOVERNADOR", "SC")!;
    expect(now.start_on).toBe("2027-01-06");
    expect(now.end_on).toBe("2031-01-06");
    expect(isSuccessor(now)).toBe(true);
  });

  it("faltando poucos dias para a próxima posse, o cargo espera por ela", () => {
    const state = sitting("suc-fim");
    const { p, m } = seat(state, "GOVERNADOR", "BA", "Edson Fim de Mandato");
    state.world.game_date = "2031-01-02";
    expect(vacateExecutive(tick(state), p, m, false, "após a renúncia")).toBeNull();
    expect(seatHolder(state, "GOVERNADOR", "BA")).toBeNull();
  });

  it("jogador eleito para um cargo menor que o atual escolhe com qual mandato fica", () => {
    for (const choice of ["novo", "atual"] as const) {
      const state = sitting(`suc-dois-${choice}`);
      const { p } = player(state, "Tito Dois Mandatos", "RN", 3);
      const dep = give(state, p, "DEP_FEDERAL", "RN", "2027-02-01", "2031-02-01", "man_dep");
      const next: MandateRow = { id: "man_pref", world_id: state.world.id, person_id: p.id, office_code: "PREFEITO", geo: "2408102", start_on: "2029-01-01", end_on: "2033-01-01", status: "FUTURO", election_id: "e2028", approval: 50 };
      state.t.mandates.set(next.id, next);
      state.world.game_date = "2029-01-01";
      processMandates(tick(state));
      expect(next.status).toBe("ATIVO");
      expect(p.office_code).toBe("DEP_FEDERAL");
      runTicks(state, { target: state.world.tick + 1, maxTicks: 1 });
      const ev = pendingFor(state, p.id).find((x) => x.def === "posse_dois_mandatos")!;
      expect(ev, "a escolha chega ao jogador").toBeTruthy();
      expect(ev.text).toContain("Natal");
      const r = resolveStory(new Ctx(state, `action:${p.id}:1`), p.id, ev.id, choice);
      expect(r.ok, r.message).toBe(true);
      expect(p.office_code).toBe(choice === "novo" ? "PREFEITO" : "DEP_FEDERAL");
      expect((choice === "novo" ? dep : next).status).toBe("ENCERRADO");
      expect((choice === "novo" ? next : dep).status).toBe("ATIVO");
      // a prefeitura recusada fica com o vice
      if (choice === "atual") expect(seatHolder(state, "PREFEITO", "2408102")?.person_id).not.toBe(p.id);
    }
  });

  it("a eleição de 2030 guarda os vices, senador no meio do mandato não disputa o Senado de novo e ninguém acumula cargo na posse", () => {
    const state = sitting("suc-2030");
    const e = state.t.elections.get("e2030")!;
    state.world.game_date = "2030-01-01";
    createRaces(tick(state), e);
    e.status = "CONVENCOES";
    state.world.game_date = e.calendar.conventionEnd;
    runConventions(tick(state), e);
    for (const c of state.t.candidacies.values()) {
      if (c.election_id !== e.id || c.is_player) continue;
      const busy = [...state.t.mandates.values()].find((m) => m.person_id === c.person_id && m.status === "ATIVO" && m.end_on > "2031-02-01" && (m.office_code === "SENADOR" || m.office_code === "GOVERNADOR" || m.office_code === "PRESIDENTE" || m.office_code === "PREFEITO") && OFFICES[m.office_code].rank >= OFFICES[c.office_code].rank);
      expect(busy, `${c.person_id} ${c.office_code}`).toBeUndefined();
    }
    e.status = "CAMPANHA";
    state.world.game_date = e.first_round;
    runFirstRound(tick(state), e);
    if ((e.status as string) === "SEGUNDO_TURNO") {
      state.world.game_date = e.runoff;
      runRunoff(tick(state), e);
    }
    const vices = e.summary.vices as Record<string, { name: string }>;
    expect(Object.keys(vices).filter((k) => k.startsWith("GOVERNADOR:"))).toHaveLength(27);
    expect(vices["PRESIDENTE:BR"].name.length).toBeGreaterThan(3);
    for (const d of ["2031-01-01", "2031-01-05", "2031-01-06", "2031-02-01"]) {
      state.world.game_date = addDays(d, -1);
      runTicks(state, { target: state.world.tick + 1, maxTicks: 1 });
    }
    while (fillVacancies(tick(state)) > 0);
    const by = new Map<string, number>();
    for (const m of state.t.mandates.values()) if (m.status === "ATIVO") by.set(m.person_id, (by.get(m.person_id) ?? 0) + 1);
    expect([...by.values()].every((n) => n === 1)).toBe(true);
    expect(viceOf(state, seatHolder(state, "PRESIDENTE", "BR"))?.name).toBe(vices["PRESIDENTE:BR"].name);
    // em 1º de fevereiro de ano ímpar, Câmara e Senado escolhem quem os preside (se já há fictícios na casa)
    const camara = housePresident(state, "DEP_FEDERAL");
    if (camara) {
      expect(camara.until).toBe("2033-02-01");
      expect(state.t.persons.get(camara.id)?.kind).toBe("FICTIONAL_GENERATED");
    }
  });

  it("linha de sucessão na tela: os fatos do ano enquanto o presidente é real; nos mundos fictícios e depois que alguém assume, só gente do jogo", () => {
    const { state } = freshWorld("linha");
    const line = presidentialLine(state);
    expect(line.map((x) => x.name)).toEqual(["Geraldo Alckmin", "Hugo Motta", "Davi Alcolumbre"]);
    expect(line.every((x) => x.person_id === null)).toBe(true);
    const { p } = seat(state, "PRESIDENTE", "BR", "Presidente Teste");
    const after = presidentialLine(state);
    expect(after.map((x) => x.name)).not.toContain("Geraldo Alckmin");
    const m = seatHolder(state, "PRESIDENTE", "BR")!;
    const vice = vacateExecutive(tick(state), p, m, false, "após a renúncia")!;
    expect(vice.role).toMatch(/^vice-presidente$/);
    expect(presidentialLine(state)[0].name).toBeNull();
  });

  it("o mandato em curso numa data segue o calendário das posses", () => {
    expect(currentTerm("PRESIDENTE", "2028-05-01")).toEqual({ year: 2026, start: "2027-01-05", end: "2031-01-05" });
    expect(currentTerm("PRESIDENTE", "2027-01-04").year).toBe(2022);
    expect(currentTerm("PREFEITO", "2028-05-01")).toEqual({ year: 2024, start: "2025-01-01", end: "2029-01-01" });
    expect(currentTerm("GOVERNADOR", "2031-01-06").year).toBe(2030);
  });
});
