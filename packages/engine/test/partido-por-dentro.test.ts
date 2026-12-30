import { describe, expect, it } from "vitest";
import {
  activeMembership,
  chamberSeats,
  commandedChambers,
  createCharacter,
  Ctx,
  dailyVotes,
  internalOf,
  lifeParamOptions,
  monthlyInternal,
  nudgeInternal,
  obedience,
  orientableBills,
  performAction,
  runTicks,
  setPartyPost,
  slateView,
  supportView,
  suplenteName,
  type BillRow,
  type OfficeCode,
  type PartyPostLevel,
  type PersonRow,
  type WorldState,
} from "../src";
import { STORY_DEFS } from "../src/story/catalog";
import { directory } from "../src/story/catalog/util";
import { StoryCtx } from "../src/story/context";
import { Effects } from "../src/story/effects";
import { pressFor, pressReach } from "../src/story/press";
import { freshWorld } from "./helpers";

/** Um jogador do partido grande, com o cargo pedido na direção. */
function boss(state: WorldState, level: PartyPostLevel | null, uf = "CE", acronym = "MDB", standing = 70) {
  const ctx = new Ctx(state, "action:cria");
  const p = createCharacter(ctx, { userId: "00000000-0000-0000-0000-000000000077", name: "Rita Dirigente", uf, age: 44, profession: "advogado", origin: "classe_media", interests: [], ideology: {} }).person!;
  const party = [...state.t.parties.values()].find((x) => x.acronym === acronym)!;
  p.party_id = party.id;
  p.stage = "QUADRO";
  p.reputation = 55;
  const st = state.t.person_states.get(p.id)!;
  st.party_standing = standing;
  st.filiation_date = "2020-01-01";
  st.domicile_since = "2000-01-01";
  st.money = 900_000;
  state.t.memberships.set("mem_teste", { id: "mem_teste", world_id: state.world.id, person_id: p.id, party_id: party.id, role: "MEMBRO", joined_on: "2020-01-01", left_on: null, status: "ATIVA" });
  if (level) setPartyPost(ctx, p, st, level);
  return { p, st, party };
}

let n = 0;
const story = (state: WorldState, p: PersonRow) => {
  const ctx = new Ctx(state, `teste:hist:${++n}`);
  return new StoryCtx(ctx, p, ctx.pstate(p.id)!, ctx.rng("teste", `${n}`));
};
const act = (state: WorldState, p: PersonRow, id: string, params: Record<string, string> = {}) => {
  const st = state.t.person_states.get(p.id)!;
  st.energy = 100;
  return performAction(new Ctx(state, `action:${id}:${++n}`), p.id, id, params);
};
const until = (state: WorldState, date: string) => {
  while (state.world.game_date < date) runTicks(state, { target: state.world.tick + 1, maxTicks: 1 });
};

describe("apoio interno de quem dirige o partido", () => {
  it("presidência estadual vê o próprio estado; a nacional, os 27, e cada conversa mexe no grupo certo", () => {
    const { state } = freshWorld("apoio-dentro");
    const { p, st } = boss(state, "PRES_ESTADUAL");
    const v = supportView(state, p, st)!;
    expect(v.states.map((x) => x.uf)).toEqual(["CE"]);
    expect(v.groups.map((g) => g.id)).toEqual(["MANDATO", "BASE", "MILITANCIA", "JUVENTUDE"]);
    const before = [...st.story!.interno!.by.CE];
    const r = act(state, p, "reunir_grupo_partido", { uf: "CE", grupo: "JUVENTUDE" });
    expect(r.ok, r.message).toBe(true);
    const after = st.story!.interno!.by.CE;
    expect(after[3]).toBeGreaterThan(before[3] + 2);
    expect(after[0]).toBe(before[0]);
    expect(act(state, p, "reunir_grupo_partido", { uf: "SP", grupo: "BASE" }).ok).toBe(false);

    setPartyPost(new Ctx(state, "action:sobe"), p, st, "PRES_NACIONAL");
    const br = supportView(state, p, st)!;
    expect(br.states).toHaveLength(27);
    expect(Math.abs(br.states.reduce((s, x) => s + x.weight, 0) - 1)).toBeLessThan(1e-9);
    expect(st.story!.interno!.by.CE).toEqual(after);
    expect(act(state, p, "reunir_grupo_partido", { uf: "SP", grupo: "MANDATO" }).ok).toBe(true);
  });

  it("quem não tem cargo na direção não tem apoio interno nem ações de comando", () => {
    const { state } = freshWorld("sem-cargo");
    const { p, st } = boss(state, null);
    expect(internalOf(state, p, st)).toBeNull();
    expect(supportView(state, p, st)).toBeNull();
    expect(act(state, p, "reunir_grupo_partido", { uf: "CE", grupo: "BASE" }).ok).toBe(false);
    expect(act(state, p, "indicar_nome_partido", { cargo: "SENADOR", pessoa: p.id }).ok).toBe(false);
  });

  it("o apoio anda todo mês com o prestígio; baixo, perde filiado e marca a moção contra a presidência", () => {
    const { state } = freshWorld("apoio-cai");
    const { p, st, party } = boss(state, "PRES_NACIONAL", "CE", "MDB", 5);
    p.reputation = 10;
    st.scandal = 80;
    internalOf(state, p, st);
    nudgeInternal(state, p, st, -60);
    const start = supportView(state, p, st)!.total;
    expect(start).toBeLessThan(20);
    const members = [...state.t.persons.values()].filter((x) => x.party_id === party.id).length;
    let moved = false;
    for (let i = 0; i < 30; i++) {
      const d = `20${27 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-01`;
      state.world.game_date = d;
      const ctx = new Ctx(state, `tick:mes:${i}`);
      monthlyInternal(ctx);
      if (ctx.changes.get("notifications").some((x) => /deixou o/.test(x.title))) moved = true;
    }
    expect(moved).toBe(true);
    expect([...state.t.persons.values()].filter((x) => x.party_id === party.id).length).toBeLessThan(members);
    expect(st.story!.queue.some((q) => q.def === "rebeliao_interna")).toBe(true);
    // e quem saiu não é pessoa real
    for (const x of state.t.persons.values()) if (x.kind === "REAL_ACTIVE_AT_SNAPSHOT" && x.party_id === party.id) expect(activeMembership(state, x.id)?.status ?? "ATIVA").toBe("ATIVA");
  });
});

describe("orientação da bancada por nível", () => {
  const bill = (state: WorldState, chamber: string): BillRow => {
    const b: BillRow = { id: `bill_o_${++n}`, world_id: state.world.id, chamber, title: "Projeto de teste", summary: "Teste.", axis: "economy", direction: 1, author_party_id: null, author_person_id: null, gov_position: 0, vote_on: state.world.game_date, status: "TRAMITANDO", votes: { yes: 0, no: 0, abstain: 0 }, player_votes: {}, fiscal_effect: 0 };
    state.t.bills.set(b.id, b);
    return b;
  };

  it("nacional orienta o Congresso, estadual a Assembleia, municipal a Câmara; o apoio decide quantos seguem", () => {
    const { state } = freshWorld("orienta");
    const { p, st, party } = boss(state, "PRES_ESTADUAL");
    const ctx = new Ctx(state, "view");
    expect(commandedChambers(ctx, p, st)).toEqual(["ASSEMBLEIA:CE"]);
    const inHouse = chamberSeats(ctx, "ASSEMBLEIA:CE").find((x) => x.party.id === party.id);
    expect(inHouse).toBeTruthy();
    const local = bill(state, "ASSEMBLEIA:CE");
    const federal = bill(state, "CAMARA");
    expect(orientableBills(ctx, p, st).map((b) => b.id)).toEqual([local.id]);
    expect(act(state, p, "orientar_bancada", { bill: federal.id, vote: "NAO" }).ok).toBe(false);
    const r = act(state, p, "orientar_bancada", { bill: local.id, vote: "NAO" });
    expect(r.ok, r.message).toBe(true);
    dailyVotes(new Ctx(state, "tick:voto"));
    const row = state.t.bills.get(local.id)!.votes.panels![0].parties.find((x) => x.id === party.id)!;
    expect(row.orientation).toBe("NAO");

    setPartyPost(new Ctx(state, "action:nac"), p, st, "PRES_NACIONAL");
    expect(commandedChambers(ctx, p, st)).toEqual(["CAMARA", "SENADO"]);
    setPartyPost(new Ctx(state, "action:mun"), p, st, "PRES_MUNICIPAL");
    expect(commandedChambers(ctx, p, st)[0]).toMatch(/^MUNICIPAL:\d{7}$/);
    expect(obedience(90)).toBeGreaterThan(obedience(30) + 0.3);
  });

  it("com apoio alto a bancada fecha; com apoio baixo, boa parte desobedece", () => {
    const followed = (support: number) => {
      const { state } = freshWorld("orienta-apoio");
      const { p, st, party } = boss(state, "PRES_NACIONAL");
      internalOf(state, p, st);
      for (const uf of Object.keys(st.story!.interno!.by)) st.story!.interno!.by[uf] = [support, support, support, support];
      let yes = 0;
      let all = 0;
      for (let i = 0; i < 6; i++) {
        const b = bill(state, "CAMARA");
        st.story!.flags[`orientacao:${b.id}`] = "NAO";
        dailyVotes(new Ctx(state, `tick:voto:${support}:${i}`));
        const row = state.t.bills.get(b.id)!.votes.panels![0].parties.find((x) => x.id === party.id)!;
        yes += row.no;
        all += row.yes + row.no + row.abstain;
      }
      return yes / all;
    };
    const high = followed(92);
    const low = followed(12);
    expect(high).toBeGreaterThan(0.85);
    expect(low).toBeLessThan(high - 0.12);
  });
});

describe("chapa do partido", () => {
  it("presidência estadual fecha senador e deputados, e a convenção confirma", () => {
    const { state } = freshWorld("chapa-estadual");
    const { p, st, party } = boss(state, "PRES_ESTADUAL", "CE", "MDB", 85);
    nudgeInternal(state, p, st, 40);
    const people = [...state.t.persons.values()].filter((x) => x.party_id === party.id && x.uf === "CE" && x.kind === "FICTIONAL_GENERATED" && x.status === "ACTIVE" && 2026 - x.birth_year >= 36 && 2026 - x.birth_year < 66);
    // garante gente suficiente para a chapa, achada nas cidades do estado
    const ctx = new Ctx(state, "view");
    const cities = lifeParamOptions(ctx, p, st, "party_city")!;
    expect(cities.length).toBeGreaterThan(30);
    const found: PersonRow[] = [];
    for (let i = 0; found.length + people.length < 4 && i < 8; i++) {
      const ids = new Set(state.t.persons.keys());
      const r = act(state, p, "visitar_liderancas", { city: cities[i + 2].value });
      expect(r.ok, r.message).toBe(true);
      const who = [...state.t.persons.values()].find((x) => !ids.has(x.id))!;
      expect(who.party_id).toBe(party.id);
      expect(r.message).toContain(who.name);
      who.birth_year = 1980;
      found.push(who);
    }
    const [senador, federal, estadual] = [...found, ...people];
    const offices = lifeParamOptions(ctx, p, st, "party_office")!.map((o) => o.value);
    expect(offices).toEqual(expect.arrayContaining(["GOVERNADOR", "SENADOR", "DEP_FEDERAL", "DEP_ESTADUAL", "PREFEITO", "VEREADOR"]));
    expect(offices).not.toContain("PRESIDENTE");
    for (const [who, cargo] of [[senador, "SENADOR"], [federal, "DEP_FEDERAL"], [estadual, "DEP_ESTADUAL"]] as Array<[PersonRow, OfficeCode]>) {
      const r = act(state, p, "indicar_nome_partido", { cargo, pessoa: who.id });
      expect(r.ok, `${cargo}: ${r.message}`).toBe(true);
    }
    expect(slateView(ctx, p, st).map((x) => x.office)).toEqual(["SENADOR", "DEP_FEDERAL", "DEP_ESTADUAL"]);
    // retirar e indicar de novo
    const out = act(state, p, "retirar_nome_chapa", { nome: slateView(ctx, p, st)[2].value });
    expect(out.ok, out.message).toBe(true);
    expect(slateView(ctx, p, st)).toHaveLength(2);
    expect(act(state, p, "indicar_nome_partido", { cargo: "DEP_ESTADUAL", pessoa: estadual.id }).ok).toBe(true);

    const e = [...state.t.elections.values()].find((x) => x.kind === "GERAL" && x.year === 2030)!;
    until(state, e.calendar.preCampaignStart);
    until(state, "2030-06-20");
    const pre = [...state.t.candidacies.values()].filter((c) => c.election_id === e.id && [federal.id, estadual.id].includes(c.person_id));
    expect(pre.map((c) => c.status)).toEqual(["PRE", "PRE"]);
    // no dia da convenção a presidência continua com o cargo e o apoio
    st.party_standing = 85;
    nudgeInternal(state, p, st, 40);
    until(state, "2030-08-10");
    const mine = [...state.t.candidacies.values()].filter((c) => c.election_id === e.id && [senador.id, federal.id, estadual.id].includes(c.person_id));
    const sen = mine.find((c) => c.person_id === senador.id);
    expect(sen?.office_code).toBe("SENADOR");
    expect(sen?.status).toBe("HOMOLOGADA");
    expect(mine.filter((c) => c.status === "HOMOLOGADA").length).toBeGreaterThanOrEqual(2);
    // as indicações usadas saem da chapa seguinte
    expect(slateView(new Ctx(state, "view2"), p, st).filter((x) => x.status === "INDICADO")).toHaveLength(0);

    // apuração: todos os eleitos e os suplentes, e o suplente que assume é o nome mostrado
    until(state, "2030-10-10");
    const race = state.t.races.get(`${e.id}:DEP_FEDERAL:CE`)!;
    const list = race.results.first!.candidates;
    expect(list.filter((c) => !c.sub)).toHaveLength(race.seats);
    expect(list.filter((c) => c.sub).length).toBeGreaterThanOrEqual(8);
    const st2 = state.t.races.get(`${e.id}:DEP_ESTADUAL:CE`)!;
    expect(st2.results.first!.candidates.filter((c) => !c.sub)).toHaveLength(st2.seats);
    expect(st2.results.first!.candidates.filter((c) => c.sub).length).toBeGreaterThanOrEqual(10);
    const unnamed = list.find((c) => c.sub && !c.person_id && c.candidacy_id.endsWith(":s0"));
    if (unnamed) expect(unnamed.name).toBe(suplenteName(state.world.seed, race.id, unnamed.party_id, 0));
  }, 60_000);
});

describe("acontecimentos do tamanho do cargo", () => {
  it("quem preside no estado não recebe ordem do estado, e a presidência nacional não recebe de ninguém", () => {
    const { state } = freshWorld("ordens");
    const { p, st, party } = boss(state, "PRES_ESTADUAL");
    p.ideology.economy = party.ideology.economy > 0 ? -80 : 80;
    const c = story(state, p);
    const b = STORY_DEFS.orientacao_partido.when(c)!;
    expect(b).toBeTruthy();
    expect(STORY_DEFS.orientacao_partido.render(c, b).text).toContain("direção nacional");
    expect(STORY_DEFS.tarefa_partido.when(c)).toBeNull();
    expect(STORY_DEFS.panfletagem_chuva.when(c)).toBeNull();
    expect(STORY_DEFS.dirigente_pede_apoio.when(c)).toBeNull();
    expect(directory(c)?.adj).toBe("estadual");

    setPartyPost(new Ctx(state, "action:nac"), p, st, "PRES_NACIONAL");
    const c2 = story(state, p);
    expect(STORY_DEFS.orientacao_partido.when(c2)).toBeNull();
    expect(STORY_DEFS.convite_outro_partido.when(c2)).toBeNull();
    expect(STORY_DEFS.ameaca_expulsao.when(c2)).toBeNull();
  });

  it("todo acontecimento de direção se desenha e se resolve nos três níveis", () => {
    for (const level of ["PRES_MUNICIPAL", "PRES_ESTADUAL", "PRES_NACIONAL"] as PartyPostLevel[]) {
      const { state } = freshWorld(`direcao-${level}`);
      const { p, st } = boss(state, level, "BA");
      internalOf(state, p, st);
      nudgeInternal(state, p, st, -25);
      state.world.game_date = "2030-05-10";
      const ids = ["primeira_reuniao_direcao", "linha_do_partido", "crise_diretorio", "estado_insatisfeito", "juventude_espaco", "oposicao_interna", "fechar_chapa", "pauta_grupo", "rebeliao_interna", "pedido_legenda", "executiva_impoe", "filiacao_figura", "militancia_cobra", "prestacao_contas_partido", "esc_alianca_rival", "esc_porta_voz"];
      let shown = 0;
      for (const id of ids) {
        const def = STORY_DEFS[id];
        const probe = story(state, p);
        const b = id === "pauta_grupo" ? def.when(probe, { uf: "BA", group: "MILITANCIA" }) : def.when(probe);
        if (!b) continue;
        shown++;
        const r = def.render(probe, b);
        expect(r.title.length, id).toBeGreaterThan(5);
        expect(`${r.title} ${r.text}`, id).not.toMatch(/undefined|null|NaN/);
        for (const ch of r.choices) {
          const c = story(state, p);
          setPartyPost(c.ctx, p, st, level);
          const text = def.resolve(c, b, ch.id, new Effects(c));
          expect(text, `${id}/${ch.id}`).toBeTruthy();
          expect(text, `${id}/${ch.id}`).not.toMatch(/undefined|null|NaN/);
        }
      }
      expect(shown, level).toBeGreaterThanOrEqual(level === "PRES_MUNICIPAL" ? 7 : 9);
    }
  });

  it("a imprensa cresce com o cargo: cidade, estado e país", () => {
    const { state } = freshWorld("imprensa");
    const { p } = boss(state, null);
    p.visibility = 5;
    expect(pressReach(story(state, p))).toBe(0);
    p.office_code = "DEP_ESTADUAL";
    p.office_geo = "CE";
    expect(pressReach(story(state, p))).toBe(1);
    p.office_code = "DEP_FEDERAL";
    expect(pressReach(story(state, p))).toBe(2);
    const names = new Set<string>();
    for (let i = 0; i < 40; i++) names.add(pressFor(story(state, p)).name);
    expect([...names].some((x) => ["Rede Aurora", "Canal Horizonte", "Folha do Planalto", "Gazeta Nacional", "Portal Pauta"].includes(x))).toBe(true);
    const def = STORY_DEFS.entrevista_radio;
    for (let i = 0; i < 12; i++) {
      const c = story(state, p);
      const b = def.when(c)!;
      const r = def.render(c, b);
      expect(`${r.title} ${r.text} ${r.choices.map((x) => x.label).join(" ")}`).not.toMatch(/undefined|null/);
      for (const ch of r.choices) expect(def.resolve(c, b, ch.id, new Effects(c))).toBeTruthy();
    }
  });
});
