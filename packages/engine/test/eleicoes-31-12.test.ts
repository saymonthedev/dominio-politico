import { describe, expect, it } from "vitest";
import {
  capitalId,
  checkEligibility,
  cityElection,
  cityNow,
  cityRaceViews,
  createCharacter,
  createRaces,
  Ctx,
  endorseTargets,
  familyOf,
  familyStateOf,
  followOptions,
  inaugurationDate,
  nationalName,
  joinParty,
  performAction,
  projectList,
  rallyTargets,
  relativeCampaigns,
  relativeCampaignViews,
  relativeChoices,
  relativeDrive,
  relativeOfficeOptions,
  relativesAfterVote,
  runTicks,
  scaledAmount,
  stageOf,
  trimToLoad,
  UFS,
  votesByBairro,
  votesByCity,
  votesByState,
  weeklyRelatives,
  type CandidacyRow,
  type MandateRow,
  type PartyRow,
  type PersonRow,
  type WorldState,
} from "../src";
import { freshWorld } from "./helpers";

let n = 0;
const USER = "00000000-0000-0000-0000-000000000131";

function act(state: WorldState, p: PersonRow, id: string, params: Record<string, string> = {}) {
  state.t.person_states.get(p.id)!.energy = 100;
  return performAction(new Ctx(state, `action:${p.id}:${++n}`), p.id, id, params);
}

function top(state: WorldState, uf: string): PartyRow {
  return [...state.t.parties.values()].filter((x) => x.status === "ATIVO").sort((a, b) => (b.territory[uf] ?? 0) - (a.territory[uf] ?? 0))[0];
}

/** Jogador no partido mais forte do Ceará, com cônjuge e filha adultos fora da política. */
function clan(seed: string, date: string) {
  const { state } = freshWorld(seed);
  state.world.game_date = date;
  const ctx = new Ctx(state, "action:setup");
  const me = createCharacter(ctx, { userId: USER, name: "João Teste", uf: "CE", age: 55, profession: "advogado", origin: "classe_media", interests: [], ideology: {} }).person!;
  joinParty(ctx, me, top(state, "CE"));
  const st = state.t.person_states.get(me.id)!;
  Object.assign(st, { money: 3_000_000, income_last_year: 5_000_000, party_standing: 60 });
  st.reach.CE = 0.5;
  me.reputation = 70;
  const f = familyStateOf(st, me, date);
  f.gone = familyOf(ctx, me, st).filter((m) => m.role === "CONJUGE" || m.role === "FILHO").map((m) => m.id);
  f.added.push({ id: "conjuge-t", role: "CONJUGE", name: "Maria Teste", born: 1973, bond: 80, female: true, chosen: true });
  f.added.push({ id: "filha-t", role: "FILHO", name: "Clara Teste", born: 1998, bond: 70, female: true, chosen: true });
  return { state, me, st };
}

const relative = (state: WorldState, name: string) => [...state.t.persons.values()].find((p) => p.name === name)!;

function seat(state: WorldState, p: PersonRow, office: MandateRow["office_code"], geo: string, start: string, end: string, status: MandateRow["status"] = "ATIVO") {
  const m = { id: `mand_t_${++n}`, world_id: state.world.id, person_id: p.id, office_code: office, geo, start_on: start, end_on: end, status, election_id: null, approval: 50 } as MandateRow;
  state.t.mandates.set(m.id, m);
  if (status === "ATIVO") Object.assign(p, { office_code: office, office_geo: geo, stage: "MANDATO" });
  return m;
}

describe("parentes em toda eleição", () => {
  it("quem já entrou na política pode ser lançado de novo, para outro cargo ou para a reeleição", () => {
    const { state, me, st } = clan("parentes-de-novo", "2027-03-01");
    expect(act(state, me, "lancar_familiar", { familiar: "conjuge-t", cargo: "e2028|VEREADOR" }).ok).toBe(true);
    const maria = relative(state, "Maria Teste");
    const first = [...state.t.candidacies.values()].find((c) => c.person_id === maria.id)!;
    expect(first).toMatchObject({ office_code: "VEREADOR", status: "PRE", party_id: me.party_id });
    // a pré-candidatura aberta pode ser trocada por outro cargo, e o mesmo cargo é recusado
    expect(act(state, me, "lancar_familiar", { familiar: "conjuge-t", cargo: "e2028|VEREADOR" }).ok).toBe(false);
    const swap = act(state, me, "lancar_familiar", { familiar: "conjuge-t", cargo: "e2028|PREFEITO" });
    expect(swap.ok, swap.message).toBe(true);
    expect(first.status).toBe("DESISTENTE");
    // eleição encerrada: ela segue vereadora e volta à lista, com reeleição e outros cargos
    for (const c of state.t.candidacies.values()) if (c.person_id === maria.id) c.status = "ELEITO";
    state.t.elections.get("e2028")!.status = "ENCERRADA";
    state.world.game_date = "2029-02-01";
    seat(state, maria, "VEREADOR", capitalId("CE"), "2029-01-01", "2032-12-31");
    const ctx = new Ctx(state, "read");
    expect(relativeChoices(ctx, me, st).some((x) => x.person?.id === maria.id)).toBe(true);
    const options = relativeOfficeOptions(ctx, me, st).map((o) => o.value);
    expect(options).toEqual(expect.arrayContaining(["e2030|DEP_ESTADUAL", "e2030|DEP_FEDERAL", "e2030|SENADOR", "e2030|GOVERNADOR", "e2030|PRESIDENTE"]));
    const up = act(state, me, "lancar_familiar", { familiar: "conjuge-t", cargo: "e2030|DEP_ESTADUAL" });
    expect(up.ok, up.message).toBe(true);
    expect([...state.t.candidacies.values()].some((c) => c.person_id === maria.id && c.election_id === "e2030" && c.status === "PRE" && c.geo === "CE")).toBe(true);
  });

  it("o mesmo cargo do jogador vale na lista proporcional, mas não na mesma vaga majoritária do partido", () => {
    const { state, me } = clan("parentes-mesmo-cargo", "2029-02-01");
    const own = { id: "cand_me", world_id: state.world.id, election_id: "e2030", race_id: "e2030:SENADOR:CE", person_id: me.id, party_id: me.party_id, office_code: "SENADOR", geo: "CE", status: "PRE", is_player: true, ballot_number: 0, campaign: {}, votes: 0, vote_share: 0, note: null } as unknown as CandidacyRow;
    state.t.candidacies.set(own.id, own);
    const r = act(state, me, "lancar_familiar", { familiar: "conjuge-t", cargo: "e2030|SENADOR" });
    expect(r.ok).toBe(false);
    expect(r.message).toContain("disputa esse cargo");
    const dep = act(state, me, "lancar_familiar", { familiar: "filha-t", cargo: "e2030|DEP_FEDERAL" });
    expect(dep.ok, dep.message).toBe(true);
  });

  it("a agenda da semana faz a campanha crescer, e o apoio, o dinheiro e a agenda em conjunto aceleram", () => {
    const { state, me, st } = clan("parentes-campanha", "2028-02-01");
    act(state, me, "lancar_familiar", { familiar: "conjuge-t", cargo: "e2028|VEREADOR" });
    const maria = relative(state, "Maria Teste");
    const c = [...state.t.candidacies.values()].find((x) => x.person_id === maria.id)!;
    const e = state.t.elections.get("e2028")!;
    createRaces(new Ctx(state, "setup-races"), e);
    e.status = "CAMPANHA";
    c.status = "HOMOLOGADA";
    state.world.game_date = "2028-08-21";
    const mst = state.t.person_states.get(maria.id)!;
    const reach = mst.reach.CE;
    weeklyRelatives(new Ctx(state, "week-1"));
    expect(mst.reach.CE).toBeGreaterThan(reach);
    expect(c.campaign.volunteers).toBeGreaterThan(0);
    expect(c.campaign.agenda).toHaveLength(1);
    const alone = relativeDrive(new Ctx(state, "read"), c).drive;
    expect(act(state, me, "declarar_apoio", { candidatura: c.id }).ok).toBe(true);
    const backed = relativeDrive(new Ctx(state, "read"), c);
    expect(backed.backed).toBe(true);
    expect(backed.drive).toBeGreaterThan(alone * 1.3);
    // doação: a mesma ação de sempre agora vale para alguém da família
    const before = c.campaign.budget;
    const gift = act(state, me, "doar_campanha", { candidatura: c.id, valor: String(scaledAmount(new Ctx(state, "read"), 50_000)) });
    expect(gift.ok, gift.message).toBe(true);
    expect(c.campaign.budget).toBeGreaterThan(before);
    const known = mst.reach.CE;
    const joint = act(state, me, "campanha_familiar", { campanha: c.id });
    expect(joint.ok, joint.message).toBe(true);
    expect(mst.reach.CE).toBeGreaterThan(known);
    expect(c.campaign.agenda!.at(-1)!.text).toContain("João Teste");
    const view = relativeCampaignViews(new Ctx(state, "view"), me, st);
    expect(view).toHaveLength(1);
    expect(view[0]).toMatchObject({ backed: true, open: true, role: expect.stringMatching(/espos|cônjuge/i) });
    expect(view[0].projection?.partySeats).toBeGreaterThanOrEqual(0);
    // na chapa do jogador, o parente aparece como família
    const mine: CandidacyRow = { ...c, id: "cand_me", person_id: me.id, is_player: true, campaign: { ...c.campaign, agenda: [] } };
    state.t.candidacies.set(mine.id, mine);
    expect(projectList(new Ctx(state, "read"), mine)!.list.find((m) => m.id === maria.id)?.kind).toBe("FAMILIA");
  });

  it("o resultado da votação chega ao jogador e fortalece o nome da família", () => {
    const { state, me, st } = clan("parentes-resultado", "2028-02-01");
    act(state, me, "lancar_familiar", { familiar: "conjuge-t", cargo: "e2028|VEREADOR" });
    const c = relativeCampaigns(new Ctx(state, "read"), me)[0];
    const ctx = new Ctx(state, "voto");
    createRaces(ctx, state.t.elections.get("e2028")!);
    const race = state.t.races.get(c.race_id)!;
    race.results.first = { candidates: [], turnout: 1, invalid: 0, valid: 1 };
    Object.assign(c, { status: "ELEITO", votes: 12_345 });
    const capital = st.political_capital;
    relativesAfterVote(ctx, state.t.elections.get("e2028")!, 1);
    expect(st.political_capital).toBe(Math.min(100, capital + 3));
    const note = [...ctx.changes.get("notifications")!.values()].at(-1) as { title: string; body: string };
    expect(note.title).toContain("Maria Teste se elegeu");
    expect(note.body).toContain("12.345 votos");
  });
});

describe("governador nas eleições das cidades", () => {
  function governor(seed: string, date: string) {
    const { state } = freshWorld(seed);
    const ctx = new Ctx(state, "action:setup");
    const me = createCharacter(ctx, { userId: USER, name: "Khyu Teste", uf: "CE", age: 45, profession: "professor", origin: "classe_media", interests: [], ideology: {} }).person!;
    const party = top(state, "CE");
    joinParty(ctx, me, party);
    for (const m of state.t.mandates.values()) if (m.office_code === "GOVERNADOR" && m.geo === "CE") m.status = "ENCERRADO" as MandateRow["status"];
    seat(state, me, "GOVERNADOR", "CE", "2027-01-06", "2031-01-06");
    const st = state.t.person_states.get(me.id)!;
    st.reach.CE = 0.7;
    me.reputation = 75;
    while (state.world.game_date < date) runTicks(state, { target: state.world.tick + 30, maxTicks: 30 });
    return { state, me, st, party };
  }

  it("entra na eleição da cidade, apoia o candidato do partido, sobe no palanque e o mapa mostra quem venceu", () => {
    const { state, me, st, party } = governor("governador-cidades", "2028-03-01");
    expect(stageOf(new Ctx(state, "read"), me)).toEqual({ geo: "CE", cities: 8 });
    const ctx = new Ctx(state, "view");
    const e = cityElection(ctx)!;
    expect(e.id).toBe("e2028");
    const options = followOptions(ctx, me, st);
    const sobral = options.find((o) => o.label.startsWith("Sobral"))!.value;
    const juazeiro = options.find((o) => o.label.startsWith("Juazeiro do Norte"))!.value;
    const r = act(state, me, "acompanhar_cidade", { cidade: sobral });
    expect(r.ok, r.message).toBe(true);
    expect(state.t.races.has(`e2028:PREFEITO:${sobral}`)).toBe(true);
    expect(act(state, me, "acompanhar_cidade", { cidade: sobral }).ok).toBe(false);
    // depois das convenções, a cidade nova ganha os candidatos na hora
    while (state.world.game_date < "2028-08-21") runTicks(state, { target: state.world.tick + 10, maxTicks: 10 });
    const mayors = (city: string) => [...state.t.candidacies.values()].filter((c) => c.race_id === `e2028:PREFEITO:${city}` && c.status === "HOMOLOGADA");
    expect(mayors(sobral).length).toBeGreaterThanOrEqual(3);
    expect(mayors(sobral).some((c) => c.party_id === party.id)).toBe(true);
    const total = [...state.t.candidacies.values()].filter((c) => c.status === "HOMOLOGADA").length;
    const late = act(state, me, "acompanhar_cidade", { cidade: juazeiro });
    expect(late.ok, late.message).toBe(true);
    expect(mayors(juazeiro).some((c) => c.party_id === party.id)).toBe(true);
    expect([...state.t.candidacies.values()].filter((c) => c.status === "HOMOLOGADA").length).toBe(total + mayors(juazeiro).length);
    // apoio e palanque
    const mine = mayors(sobral).find((c) => c.party_id === party.id)!;
    expect(endorseTargets(new Ctx(state, "read"), me).some((c) => c.id === mine.id)).toBe(true);
    expect(act(state, me, "palanque", { candidatura: mine.id }).ok).toBe(false);
    expect(act(state, me, "declarar_apoio", { candidatura: mine.id }).ok).toBe(true);
    expect(rallyTargets(new Ctx(state, "read"), me).map((c) => c.id)).toContain(mine.id);
    const before = { m: mine.campaign.momentum, reach: state.t.person_states.get(mine.person_id)!.reach.CE };
    const rally = act(state, me, "palanque", { candidatura: mine.id });
    expect(rally.ok, rally.message).toBe(true);
    expect(mine.campaign.momentum).toBeGreaterThan(before.m);
    expect(state.t.person_states.get(mine.person_id)!.reach.CE).toBeGreaterThan(before.reach);
    expect(st.story!.redutos![sobral]).toBeGreaterThan(0);
    const views = cityRaceViews(new Ctx(state, "view"), me, st, new Set());
    expect(views.map((v) => v.city)).toEqual([sobral, juazeiro]);
    expect(views[0].cands.find((c) => c.id === mine.id)).toMatchObject({ backed: true, canRally: true, mine: true });
    // depois da posse, com a disputa já fora da memória, a cidade mostra quem venceu de verdade
    while (state.world.game_date < "2029-01-05") runTicks(state, { target: state.world.tick + 10, maxTicks: 10 });
    const winners = [sobral, juazeiro, capitalId("CE")].map((city) => [city, state.t.races.get(`e2028:PREFEITO:${city}`)!.results.elected![0]] as const);
    trimToLoad(state);
    expect(state.t.races.has(`e2028:PREFEITO:${sobral}`)).toBe(false);
    for (const [city, id] of winners) {
      const now = cityNow(state, city)!;
      const person = state.t.persons.get(id);
      const holder = [...state.t.mandates.values()].find((m) => m.office_code === "PREFEITO" && m.geo === city && m.status === "ATIVO");
      expect(now.mayor?.personId).toBe(holder?.person_id);
      if (person && holder?.person_id === id) expect(now.mayor?.name).toBe(person.name);
      expect(now.mayor?.electedIn).toBe(2028);
      expect(now.council.reduce((s, c) => s + c.seats, 0)).toBeGreaterThan(0);
    }
  }, 300_000);

  it("nome criado para a disputa de uma cidade não vira candidato(a) à Presidência", () => {
    const { state } = freshWorld("presidenciavel");
    const p = [...state.t.persons.values()].find((x) => x.kind === "FICTIONAL_GENERATED")!;
    const x = (over: Partial<PersonRow>) => nationalName({ ...p, tier: 2, municipality: "2510808", office_code: null, office_geo: null, ...over });
    expect(x({})).toBe(false);
    expect(x({ office_code: "PREFEITO", office_geo: "2510808" })).toBe(false);
    expect(x({ office_code: "PREFEITO", office_geo: capitalId("PB") })).toBe(true);
    expect(x({ office_code: "GOVERNADOR", office_geo: "PB" })).toBe(true);
    expect(x({ municipality: "" })).toBe(true);
    expect(x({ tier: 3, municipality: "" })).toBe(false);
  });

  it("quem não tem o estado não entra na eleição de outra cidade", () => {
    const { state, me } = clan("sem-palanque", "2028-03-01");
    expect(stageOf(new Ctx(state, "read"), me)).toBeNull();
    const r = act(state, me, "acompanhar_cidade", { cidade: "2312908" });
    expect(r.ok).toBe(false);
  });
});

describe("políticos reais nos mundos históricos", () => {
  it.each([false, true])("disputam a eleição seguinte (mundo já em andamento: %s)", (old) => {
    const { state } = freshWorld("filiacao-2010", 2010);
    for (const st of state.t.person_states.values()) {
      if (old && st.filiation_date === "2009-04-01") st.filiation_date = "2025-04-01";
      else if (!old && st.filiation_date) expect(st.filiation_date <= state.world.game_date).toBe(true);
    }
    const e = state.t.elections.get("e2014")!;
    const ctx = new Ctx(state, "read");
    const real = [...state.t.persons.values()].filter((p) => p.kind === "REAL_ACTIVE_AT_SNAPSHOT" && p.party_id);
    const able = (office: "PRESIDENTE" | "GOVERNADOR") => real.filter((p) => checkEligibility(ctx, p, office, office === "PRESIDENTE" ? "BR" : p.uf, e).ok).length;
    expect(able("PRESIDENTE")).toBeGreaterThan(real.length * 0.8);
    expect(able("GOVERNADOR")).toBeGreaterThan(real.length * 0.8);
  });
});

describe("pesquisa de cenário", () => {
  it("compara prefeito, governador, senador e presidente sem mexer na eleição", () => {
    const { state, me, st } = clan("cenario", "2027-05-10");
    const money = st.money;
    const cands = state.t.candidacies.size;
    const races = state.t.races.size;
    const r = act(state, me, "pesquisa_cenario");
    expect(r.ok, r.message).toBe(true);
    expect(st.money).toBeLessThan(money);
    expect(state.t.candidacies.size).toBe(cands);
    expect(state.t.races.size).toBe(races);
    const poll = st.story!.cenarios![0];
    expect(poll.results.map((x) => [x.office, x.year])).toEqual([["PREFEITO", 2028], ["GOVERNADOR", 2030], ["SENADOR", 2030], ["PRESIDENTE", 2030]]);
    for (const x of poll.results) {
      expect(x.rows.filter((row) => row.me)).toHaveLength(1);
      expect(x.rows.length).toBeGreaterThanOrEqual(4);
      const sum = x.rows.reduce((s, row) => s + row.pct, 0);
      expect(sum).toBeGreaterThan(100 - poll.undecided - 6);
      expect(sum).toBeLessThan(100 - poll.undecided + 6);
    }
    // guarda só as últimas, e quem já é candidato(a) usa as pesquisas da própria disputa
    for (let i = 0; i < 4; i++) act(state, me, "pesquisa_cenario");
    expect(st.story!.cenarios).toHaveLength(3);
    const c = { id: "cand_h", world_id: state.world.id, election_id: "e2028", race_id: "e2028:PREFEITO:x", person_id: me.id, party_id: me.party_id, office_code: "PREFEITO", geo: "x", status: "HOMOLOGADA", is_player: true, ballot_number: 1, campaign: {}, votes: 0, vote_share: 0, note: null } as unknown as CandidacyRow;
    state.t.candidacies.set(c.id, c);
    expect(act(state, me, "pesquisa_cenario").ok).toBe(false);
  });
});

describe("onde saíram os votos", () => {
  const { state } = freshWorld("votacao");
  const cities = [...state.cities!.values()];
  const totals = (rows: Array<{ votes: number[] }>, k: number) => rows.reduce((s, r) => s + r.votes[k], 0);

  it("majoritária no estado: as somas fecham, a terra natal rende mais e o resultado é sempre o mesmo", () => {
    const sobral = cities.find((c) => c.name === "Sobral" && c.uf === "CE")!;
    const cands = [
      { id: "a", votes: 2_000_000, party: "PT", home: sobral.id },
      { id: "b", votes: 1_500_001, party: "PL", home: capitalId("CE") },
      { id: "c", votes: 333_333, party: "PDT", home: null },
    ];
    const rows = votesByCity("semente", "e2030:GOVERNADOR:CE", "CE", cities, cands);
    expect(rows).toHaveLength(184);
    cands.forEach((c, k) => expect(totals(rows, k)).toBe(c.votes));
    const share = (id: string, k: number) => { const r = rows.find((x) => x.id === id)!; return r.votes[k] / r.valid; };
    expect(share(sobral.id, 0)).toBeGreaterThan(2_000_000 / 3_833_334);
    expect(rows.every((r) => r.votes.every((v) => v >= 0) && r.valid === r.votes.reduce((a, b) => a + b, 0))).toBe(true);
    expect(votesByCity("semente", "e2030:GOVERNADOR:CE", "CE", cities, cands)).toEqual(rows);
  });

  it("proporcional: os votos de um nome se concentram no reduto e onde ele levou emenda", () => {
    const [sobral, crato] = ["Sobral", "Crato"].map((name) => cities.find((c) => c.name === name && c.uf === "CE")!);
    const plain = votesByCity("semente", "r", "CE", cities, [{ id: "x", votes: 40_000, party: "PT", home: sobral.id }], 4_000_000);
    const based = votesByCity("semente", "r", "CE", cities, [{ id: "x", votes: 40_000, party: "PT", home: sobral.id, bases: { [crato.id]: 4 } }], 4_000_000);
    const at = (rows: typeof plain, id: string) => rows.find((r) => r.id === id)!.votes[0];
    expect(totals(plain, 0)).toBe(40_000);
    expect(at(plain, sobral.id)).toBeGreaterThan(40_000 * (sobral.electorate / cities.filter((c) => c.uf === "CE").reduce((s, c) => s + c.electorate, 0)) * 2);
    expect(at(based, crato.id)).toBeGreaterThan(at(plain, crato.id) * 1.8);
  });

  it("bairros e estados também fecham com o resultado", () => {
    const housing = { income: 2_000, households: 1000, kind: "b" as const, bairros: [{ name: "Centro", pop: 30_000, income: 2_500 }, { name: "Praia", pop: 20_000, income: 9_000 }, { name: "Serrinha", pop: 50_000, income: 900 }] };
    const cands = [{ id: "esq", votes: 30_000, party: "PT", economy: -80 }, { id: "dir", votes: 30_000, party: "PL", economy: 80 }];
    const rows = votesByBairro("semente", "r2", housing, cands);
    expect(totals(rows, 0)).toBe(30_000);
    expect(totals(rows, 1)).toBe(30_000);
    const by = (name: string) => rows.find((r) => r.name === name)!;
    expect(by("Praia").votes[1]).toBeGreaterThan(by("Praia").votes[0]);
    expect(by("Serrinha").votes[0]).toBeGreaterThan(by("Serrinha").votes[1]);
    const ufs = votesByState("semente", "r3", UFS, [{ id: "p", votes: 50_000_000, party: "PT", uf: "BA" }, { id: "q", votes: 48_000_000, party: "PL", uf: "SP" }], () => 0.1);
    expect(ufs).toHaveLength(27);
    expect(totals(ufs, 0)).toBe(50_000_000);
    expect(totals(ufs, 1)).toBe(48_000_000);
  });

  it("a posse do prefeito é 1º de janeiro", () => {
    expect(inaugurationDate("PREFEITO", 2028)).toBe("2029-01-01");
  });
});
