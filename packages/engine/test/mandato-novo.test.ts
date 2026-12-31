import { describe, expect, it } from "vitest";
import {
  amendmentTargets,
  asksFor,
  budgetView,
  cityIndicators,
  createCharacter,
  Ctx,
  dailyPolicies,
  governorCities,
  governorCityView,
  isMunicipality,
  lifeParamOptions,
  localDrivers,
  monthlyAmendments,
  monthlyBetween,
  monthlyGovernor,
  ownWorks,
  performAction,
  portfolioView,
  programOptions,
  PROGRAMS,
  resolveStory,
  startPolicy,
  storyDay,
  storyOf,
  type MandateRow,
  type PersonRow,
  type PersonStateRow,
  type WorldState,
} from "../src";
import { isReal } from "../src/news/policy";
import { AMENDMENT_EVENTS } from "../src/story/catalog/emendas";
import { GOVERNOR_EVENTS } from "../src/story/catalog/governador";
import { PORTFOLIO_EVENTS } from "../src/story/catalog/pasta";
import { cities, freshWorld } from "./helpers";

const JP = "2507507";
const CG = "2504009";

let world: ReturnType<typeof freshWorld> | null = null;
/** Um mundo novo por teste, copiado do mesmo ponto de partida (criar do zero é o que mais demora). */
function fresh(): WorldState {
  world ??= freshWorld("mandato");
  const state = structuredClone(world.state);
  state.cities = new Map(cities(2026).map((c) => [c.id, c]));
  return state;
}
const at = (state: WorldState, date: string, phase: string) => {
  state.world.game_date = date;
  return new Ctx(state, phase);
};

function character(state: WorldState, over: { id: string; name: string; party?: string; office?: PersonRow["office_code"]; geo?: string; city?: string }): { p: PersonRow; st: PersonStateRow } {
  const ctx = new Ctx(state, `cria-${over.id}`);
  const p = createCharacter(ctx, { userId: over.id, name: over.name, uf: "PB", age: 42, profession: "advogado", origin: "sindical", interests: [], ideology: {} }).person!;
  p.municipality = over.city ?? JP;
  p.party_id = [...state.t.parties.values()].find((x) => x.acronym === (over.party ?? "PSB"))!.id;
  const st = state.t.person_states.get(p.id)!;
  st.energy = 100;
  st.political_capital = 60;
  if (over.office) {
    p.office_code = over.office;
    p.office_geo = over.geo!;
    p.stage = "MANDATO";
    // quem estava no cargo sai: um mandato por lugar
    for (const m of state.t.mandates.values()) if (m.status === "ATIVO" && m.office_code === over.office && m.geo === over.geo && ["PREFEITO", "GOVERNADOR", "PRESIDENTE"].includes(over.office)) m.status = "ENCERRADO";
    const m: MandateRow = { id: `m-${over.id}`, world_id: state.world.id, person_id: p.id, office_code: over.office, geo: over.geo!, start_on: "2027-01-01", end_on: "2030-12-31", status: "ATIVO", election_id: null, approval: 50 } as MandateRow;
    ctx.save("mandates", m);
    storyOf(st, p, "2027-02-01").approval = 50;
  }
  ctx.save("persons", p);
  return { p, st };
}
const act = (ctx: Ctx, p: PersonRow, id: string, params: Record<string, string> = {}) => {
  ctx.pstate(p.id)!.energy = 100;
  return performAction(ctx, p.id, id, params);
};
/** Nenhum texto de acontecimento cita pessoa real nem deixa buraco. */
const clean = (state: WorldState, text: string) => {
  const names = [...state.t.persons.values()].filter((x) => isReal(x.kind)).map((x) => x.name);
  expect(text).not.toMatch(/undefined|NaN|\[object/);
  expect(names.filter((n) => text.includes(n))).toEqual([]);
};
/** Vive o dia do personagem e devolve o acontecimento pendente deste tipo. */
const live = (state: WorldState, p: PersonRow, date: string, def: string, phase = `dia-${date}-${def}`) => {
  const ctx = at(state, date, phase);
  storyDay(ctx, p);
  return { ctx, ev: ctx.pstate(p.id)!.story!.pending.find((e) => e.def === def) };
};

describe("pedidos de emenda", () => {
  it("o prefeito escolhe parlamentares fictícios ou jogadores e bancadas; nunca uma pessoa real", () => {
    const state = fresh();
    const { p, st } = character(state, { id: "u1", name: "Teresa Montenegro", office: "PREFEITO", geo: JP });
    const dep = character(state, { id: "u2", name: "Jorge Tavares", office: "DEP_FEDERAL", geo: "PB" });
    const ctx = at(state, "2027-03-01", "emendas");
    const list = amendmentTargets(ctx, p);
    expect(list.length).toBeGreaterThan(5);
    expect(list[0]).toMatchObject({ id: dep.p.id, kind: "JOGADOR" });
    for (const t of list) if (t.kind !== "BANCADA") expect(isReal(state.t.persons.get(t.id)!.kind)).toBe(false);
    expect(list.some((t) => t.kind === "BANCADA" && /Bancada do PSB/.test(t.label))).toBe(true);
    const options = lifeParamOptions(ctx, p, st, "amendment_target")!;
    expect(options.find((o) => o.value.startsWith("bancada:"))!.label).toMatch(/chance (boa|média|pequena)/);
    // quem não governa uma cidade não pede
    expect(amendmentTargets(ctx, dep.p)).toHaveLength(0);
    expect(act(ctx, dep.p, "solicitar_emenda", { alvo: list[1].id, area: "saude" }).ok).toBe(false);
  });

  it("a resposta chega como acontecimento e, aceita, o dinheiro entra no orçamento uma vez só", () => {
    const outcomes = new Set<string>();
    for (let i = 0; i < 14 && outcomes.size < 3; i++) {
      const state = fresh();
      state.world.seed = `emenda-${i}`;
      const { p, st } = character(state, { id: "u1", name: "Teresa Montenegro", office: "PREFEITO", geo: JP });
      const ctx = at(state, "2027-03-01", "pede");
      const bench = amendmentTargets(ctx, p).find((t) => t.kind === "BANCADA")!;
      const total = budgetView(ctx, p, st)!.total;
      const r = act(ctx, p, "solicitar_emenda", { alvo: bench.id, area: "saude" });
      expect(r.ok, r.message).toBe(true);
      expect(r.message).not.toMatch(/undefined|NaN/);
      // o mesmo alvo não atende de novo antes de 60 dias
      expect(act(ctx, p, "solicitar_emenda", { alvo: bench.id, area: "obras" }).ok).toBe(false);
      const q = st.story!.queue.find((x) => x.def.startsWith("emenda_"))!;
      const { ctx: day, ev } = live(state, p, q.due, q.def);
      expect(ev, q.def).toBeTruthy();
      outcomes.add(q.def);
      clean(state, `${ev!.title} ${ev!.text}`);
      for (const ch of ev!.choices) expect(ch.label.length).toBeLessThan(70);
      const before = st.story!.approval!;
      const choice = q.def === "emenda_troca" ? "aceitar" : q.def === "emenda_aceita" ? "dividir" : "aceitar";
      const res = resolveStory(day, p.id, ev!.id, choice);
      expect(res.ok).toBe(true);
      const ask = st.story!.emendas_pedidas![0];
      const now = budgetView(day, p, st)!;
      if (q.def === "emenda_negada") {
        expect(ask.status).toBe("NEGADO");
        expect(now.total).toBe(total);
      } else {
        expect(ask.status).toBe("ACEITO");
        expect(ask.value).toBeGreaterThan(300_000);
        expect(now.total).toBe(total + ask.value!);
        expect(now.extra).toBe(ask.value);
        // carimbado: o que sobra para investir não muda
        expect(now.left).toBe(total);
        expect(st.story!.approval!).toBeGreaterThan(before);
      }
    }
    expect(outcomes.size).toBeGreaterThanOrEqual(2);
  });

  it("deputado jogador responde na tela: usa a cota dele e o dinheiro cai na cidade de quem pediu", () => {
    const state = fresh();
    const mayor = character(state, { id: "u1", name: "Teresa Montenegro", office: "PREFEITO", geo: JP });
    const dep = character(state, { id: "u2", name: "Jorge Tavares", office: "DEP_FEDERAL", geo: "PB" });
    const ctx = at(state, "2027-03-01", "pede");
    const total = budgetView(ctx, mayor.p, mayor.st)!.total;
    expect(act(ctx, mayor.p, "solicitar_emenda", { alvo: dep.p.id, area: "educacao" }).ok).toBe(true);
    const later = at(state, "2027-03-05", "responde");
    const asks = asksFor(later, dep.p);
    expect(asks).toHaveLength(1);
    expect(asks[0].cityName).toBe("João Pessoa");
    const r = act(later, dep.p, "responder_pedido_emenda", { pedido: asks[0].ask.id, resposta: "ACEITAR" });
    expect(r.ok, r.message).toBe(true);
    expect(r.message).toContain("1 de 8");
    expect(budgetView(later, mayor.p, mayor.st)!.total).toBeGreaterThan(total);
    expect(mayor.st.story!.emendas_pedidas![0].status).toBe("ACEITO");
    expect(dep.st.story!.redutos![JP]).toBeGreaterThan(0);
    expect(asksFor(later, dep.p)).toHaveLength(0);
    // sem resposta, o pedido vence e quem pediu fica sabendo
    const again = at(state, "2027-06-01", "pede2");
    expect(act(again, mayor.p, "solicitar_emenda", { alvo: dep.p.id, area: "obras" }).ok).toBe(true);
    const month = at(state, "2027-07-01", "mes");
    monthlyAmendments(month);
    expect(mayor.st.story!.emendas_pedidas![0].status).toBe("EXPIRADO");
  });

  it("destinar emenda continua com a cota do ano e agora chega ao orçamento do prefeito jogador", () => {
    const state = fresh();
    const mayor = character(state, { id: "u1", name: "Teresa Montenegro", office: "PREFEITO", geo: JP });
    const dep = character(state, { id: "u2", name: "Jorge Tavares", office: "DEP_ESTADUAL", geo: "PB" });
    const ctx = at(state, "2027-03-01", "destina");
    const total = budgetView(ctx, mayor.p, mayor.st)!.total;
    const r = act(ctx, dep.p, "destinar_emenda", { city: JP });
    expect(r.message).toMatch(/Emenda de R\$ .*João Pessoa \(1 de 6/);
    expect(budgetView(ctx, mayor.p, mayor.st)!.total).toBeGreaterThan(total);
    for (let i = 2; i <= 6; i++) expect(act(ctx, dep.p, "destinar_emenda", { city: CG }).ok).toBe(true);
    expect(act(ctx, dep.p, "destinar_emenda", { city: CG }).message).toContain("Você já destinou as 6 emendas");
  });
});

describe("obra do jeito do governante", () => {
  it("anda do projeto à entrega, gasta a verba e melhora a cidade", () => {
    const state = fresh();
    const { p, st } = character(state, { id: "u1", name: "Teresa Montenegro", office: "PREFEITO", geo: JP });
    const ctx = at(state, "2027-02-01", "obra");
    const total = budgetView(ctx, p, st)!.total;
    expect(act(ctx, p, "propor_obra", { titulo: "oi", area: "obras", porte: "MEDIA", lugar: "todo" }).ok).toBe(false);
    const r = act(ctx, p, "propor_obra", { titulo: "ponte sobre o rio Jaguaribe", area: "obras", porte: "PEQUENA", lugar: "todo" });
    expect(r.ok, r.message).toBe(true);
    expect(r.message).toMatch(/^Ponte sobre o rio Jaguaribe: projeto encomendado por R\$/);
    expect(budgetView(ctx, p, st)!.left).toBeCloseTo(total * 0.97, -4);
    const before = cityIndicators(state, JP).infra;
    let date = "2027-02-01";
    const seen: string[] = [];
    for (let i = 0; i < 12 && ownWorks(st).length; i++) {
      const next = st.story!.queue.filter((x) => x.def.startsWith("gab_")).sort((a, b) => a.due.localeCompare(b.due))[0];
      expect(next, `parou em ${seen.join(" → ")}`).toBeTruthy();
      date = next.due;
      const { ctx: day, ev } = live(state, p, date, next.def, `obra-${i}`);
      if (!ev) continue;
      seen.push(ev.def);
      expect(`${ev.title} ${ev.text}`).not.toMatch(/undefined|sua equipe pergunta|pedida por sua/i);
      const choice = ev.def === "gab_licitacao" ? "licitar" : (ev.fallback ?? ev.choices[0].id);
      const ok = ev.choices.find((x) => x.id === choice && !x.locked) ?? ev.choices.find((x) => !x.locked)!;
      expect(resolveStory(day, p.id, ev.id, ok.id).ok).toBe(true);
    }
    expect(seen).toContain("gab_licitacao");
    expect(seen).toContain("gab_inauguracao");
    expect(cityIndicators(state, JP).infra).toBeGreaterThan(before);
    expect(st.story!.redutos![JP]).toBeGreaterThan(0.4);
    // a economia da cidade cresce mais nos meses seguintes
    state.economy.month = date.slice(0, 7);
    expect(localDrivers(state, JP).some((d) => /prefeitura/.test(d.label) && d.pts > 0)).toBe(true);
  });

  it("no máximo três ao mesmo tempo, com os lugares do cargo", () => {
    const state = fresh();
    const gov = character(state, { id: "u1", name: "Teresa Montenegro", office: "GOVERNADOR", geo: "PB" });
    const ctx = at(state, "2027-02-01", "obras");
    const places = lifeParamOptions(ctx, gov.p, gov.st, "work_place")!;
    expect(places[0].value).toBe("todo");
    expect(places.some((x) => x.value === CG)).toBe(true);
    expect(lifeParamOptions(ctx, gov.p, gov.st, "work_size")!.map((x) => x.value)).toEqual(["PEQUENA", "MEDIA", "GRANDE"]);
    for (const n of ["Hospital do Agreste", "Estrada do Sertão", "Escola Técnica"]) expect(act(ctx, gov.p, "propor_obra", { titulo: n, area: "saude", porte: "PEQUENA", lugar: CG }).ok).toBe(true);
    expect(ownWorks(gov.st)[2].title).toBe("Hospital do Agreste (Campina Grande)");
    expect(ownWorks(gov.st).every((x) => x.geo === CG)).toBe(true);
    expect(act(ctx, gov.p, "propor_obra", { titulo: "Mais uma obra", area: "obras", porte: "PEQUENA", lugar: "todo" }).message).toContain("Já há 3 obras suas");
  });
});

describe("governador nas cidades", () => {
  it("a visita mostra os problemas, a promessa cumprida rende e a esquecida custa", () => {
    const state = fresh();
    const { p, st } = character(state, { id: "u1", name: "Teresa Montenegro", office: "GOVERNADOR", geo: "PB" });
    const ctx = at(state, "2027-02-01", "visita");
    expect(governorCityView(ctx, p, st, CG)).toMatchObject({ name: "Campina Grande", indicators: null });
    const r = act(ctx, p, "visita_oficial", { cidade: CG });
    expect(r.ok, r.message).toBe(true);
    expect(r.message).toMatch(/Visita oficial a Campina Grande: infraestrutura \d+, saúde \d+ e educação \d+/);
    expect(governorCityView(ctx, p, st, CG)!.indicators).toBeTruthy();
    // de novo na mesma cidade, só depois de 45 dias; e só no próprio estado
    expect(act(ctx, p, "visita_oficial", { cidade: CG }).ok).toBe(false);
    expect(act(ctx, p, "visita_oficial", { cidade: "2611606" }).ok).toBe(false);
    const { ctx: day, ev } = live(state, p, "2027-02-02", "gov_visita");
    expect(ev).toBeTruthy();
    clean(state, `${ev!.title} ${ev!.text}`);
    expect(resolveStory(day, p.id, ev!.id, "prometer").ok).toBe(true);
    const tie = st.story!.municipios![CG];
    expect(tie.promise).toBeTruthy();
    const area = { infra: "obras", saude: "saude", educacao: "educacao" }[tie.promise!.area];
    const before = cityIndicators(state, CG)[tie.promise!.area];
    const promised = tie.promise!.area;
    const rel = tie.rel;
    const inv = act(at(state, "2027-03-10", "cumpre"), p, "anunciar_investimento", { cidade: CG, area, porte: "MEDIO" });
    expect(inv.message).toContain("Promessa cumprida");
    expect(tie.promise).toBeUndefined();
    expect(tie.rel).toBeGreaterThan(rel);
    expect(cityIndicators(state, CG)[promised]).toBeGreaterThan(before);
    // promessa esquecida
    tie.promise = { area: "saude", until: "2027-04-15" };
    const approval = st.story!.approval!;
    monthlyGovernor(at(state, "2027-05-01", "mes"));
    expect(tie.promise).toBeUndefined();
    expect(st.story!.approval!).toBeLessThan(approval);
  });

  it("a reunião com os prefeitos revela cidades e só rende apoio de quem é próximo", () => {
    const state = fresh();
    const { p, st } = character(state, { id: "u1", name: "Teresa Montenegro", office: "GOVERNADOR", geo: "PB" });
    const ctx = at(state, "2027-02-01", "reune");
    expect(act(ctx, p, "reuniao_prefeitos", { pauta: "OUVIR" }).message).toContain("O que mais aperta");
    const list = governorCities(ctx, p, st);
    expect(list.length).toBe(5);
    expect(list.every((x) => isMunicipality(x.id) && x.tie.ask)).toBe(true);
    expect(act(ctx, p, "reuniao_prefeitos", { pauta: "APOIO" }).ok).toBe(false);
    const later = at(state, "2027-05-01", "reune2");
    for (const x of list) x.tie.rel = 30;
    const cap = st.political_capital;
    expect(act(later, p, "reuniao_prefeitos", { pauta: "APOIO" }).message).toMatch(/5 prefeituras fecharam/);
    expect(st.political_capital).toBeGreaterThan(cap);
  });

  it("investimento na cidade de outro jogador cai no orçamento dele", () => {
    const state = fresh();
    const gov = character(state, { id: "u1", name: "Teresa Montenegro", office: "GOVERNADOR", geo: "PB" });
    const mayor = character(state, { id: "u2", name: "Jorge Tavares", office: "PREFEITO", geo: CG, city: CG });
    const ctx = at(state, "2027-02-01", "repasse");
    const total = budgetView(ctx, mayor.p, mayor.st)!.total;
    expect(act(ctx, gov.p, "anunciar_investimento", { cidade: CG, area: "saude", porte: "PEQUENO" }).ok).toBe(true);
    expect(budgetView(ctx, mayor.p, mayor.st)!.total).toBeGreaterThan(total);
    const notes = (ctx.changes.get("notifications") ?? []) as unknown as Array<{ person_id: string; title: string }>;
    expect(notes.some((n) => n.person_id === mayor.p.id && /O estado investe/.test(n.title))).toBe(true);
    expect(governorCityView(ctx, gov.p, gov.st, CG)).toMatchObject({ mayor: "Jorge Tavares", player: true });
  });
});

describe("a pasta no governo", () => {
  const inOffice = (state: WorldState, post = "Secretaria Estadual de Saúde") => {
    const { p, st } = character(state, { id: "u1", name: "Teresa Montenegro" });
    const boss = [...state.t.persons.values()].find((x) => x.kind === "FICTIONAL_GENERATED" && x.status === "ACTIVE" && x.uf === "PB") ?? [...state.t.persons.values()].find((x) => x.kind === "FICTIONAL_GENERATED" && x.status === "ACTIVE")!;
    const ctx = new Ctx(state, "posse");
    ctx.save("mandates", { id: "m-gov", world_id: state.world.id, person_id: boss.id, office_code: "GOVERNADOR", geo: "PB", start_on: "2027-01-01", end_on: "2030-12-31", status: "ATIVO", election_id: null, approval: 50 } as unknown as MandateRow);
    storyOf(st, p, "2027-01-01").secretaria = { by: boss.id, byName: boss.name, office: "GOVERNADOR", geo: "PB", mandate: "m-gov", post, since: "2027-01-02" };
    return { p, st, boss };
  };

  it("cada pasta tem três programas e a tela mostra os da pasta certa", () => {
    for (const [theme, list] of Object.entries(PROGRAMS)) {
      expect(list, theme).toHaveLength(3);
      expect(new Set(list.map((x) => x.id)).size).toBe(3);
    }
    const state = fresh();
    const { p, st } = inOffice(state, "Secretaria Estadual de Infraestrutura");
    const ctx = at(state, "2027-02-01", "pasta");
    expect(portfolioView(ctx, p, st)).toMatchObject({ theme: "obras", perf: 50, verba: 0, label: "regular" });
    expect(lifeParamOptions(ctx, p, st, "portfolio_program")!.map((x) => x.value)).toEqual(["asfalto", "esgoto", "chuva"]);
  });

  it("programa lançado chega ao fim: fica pronto ou atrasa, e a entrega conta para a pasta", () => {
    const ends = new Set<string>();
    for (let i = 0; i < 12 && ends.size < 2; i++) {
      const state = fresh();
      state.world.seed = `pasta-${i}`;
      const { p, st } = inOffice(state);
      const ctx = at(state, "2027-02-01", "lanca");
      const r = act(ctx, p, "programa_pasta", { programa: "mutirao" });
      expect(r.ok, r.message).toBe(true);
      expect(programOptions(st.story!.secretaria!, ctx.date).some((x) => x.value === "mutirao")).toBe(false);
      const prog = st.story!.secretaria!.programs![0];
      const ctxDay = at(state, prog.due, "prazo");
      storyDay(ctxDay, p);
      const got = st.story!.pending.filter((e) => e.def === "pasta_entrega" || e.def === "pasta_atraso");
      expect(got).toHaveLength(1);
      ends.add(got[0].def);
      clean(state, `${got[0].title} ${got[0].text}`);
      const perf = portfolioView(ctxDay, p, st)!.perf;
      const res = resolveStory(ctxDay, p.id, got[0].id, got[0].def === "pasta_entrega" ? "equipe" : "assumir");
      expect(res.ok).toBe(true);
      const v = portfolioView(ctxDay, p, st)!;
      if (got[0].def === "pasta_entrega") {
        expect(v.programs).toHaveLength(0);
        expect(v.done).toBe(1);
        expect(v.perf).toBeGreaterThan(perf);
        expect(state.t.mandates.get("m-gov")!.approval).toBeGreaterThan(50);
      } else {
        expect(v.programs[0].late).toBe(1);
        expect(st.story!.queue.filter((q) => q.def.startsWith("pasta_"))).toHaveLength(2);
      }
    }
    expect(ends.size).toBe(2);
  });

  it("projeto próprio, verba e agenda; pasta abandonada termina em demissão", () => {
    const state = fresh();
    const { p, st, boss } = inOffice(state);
    const ctx = at(state, "2027-03-01", "projeto");
    expect(act(ctx, p, "projeto_pasta", { titulo: "ok" }).ok).toBe(false);
    expect(act(ctx, p, "projeto_pasta", { titulo: "saúde no campo" }).message).toMatch(/^Saúde no campo: /);
    expect(act(ctx, p, "projeto_pasta", { titulo: "Outro projeto" }).ok).toBe(false);
    expect(act(ctx, p, "verba_pasta").ok).toBe(true);
    expect(act(ctx, p, "verba_pasta").ok).toBe(false);
    for (const tipo of ["PONTA", "EQUIPE", "IMPRENSA", "CHEFE"]) expect(act(ctx, p, "agenda_pasta", { tipo }).ok).toBe(true);
    expect(portfolioView(ctx, p, st)!.relation).toBeGreaterThan(0);
    st.story!.secretaria!.perf = 16;
    const month = at(state, "2027-05-01", "mes");
    monthlyBetween(month);
    expect(st.story!.secretaria).toBeNull();
    const notes = (month.changes.get("notifications") ?? []) as unknown as Array<{ person_id: string; title: string; body: string }>;
    expect(notes.find((n) => n.person_id === p.id)!.body).toContain(boss.name);
    expect(act(month, p, "agenda_pasta", { tipo: "PONTA" }).ok).toBe(false);
  });
});

describe("políticas públicas do jogador", () => {
  it("concluída, a política sobe a aprovação da tela e melhora o lugar", () => {
    const state = fresh();
    const { p, st } = character(state, { id: "u1", name: "Teresa Montenegro", office: "PREFEITO", geo: JP });
    const ctx = at(state, "2027-02-01", "politica");
    const pol = startPolicy(ctx, p, "saude");
    pol.completes_on = "2027-06-01";
    pol.delays = 2;
    const before = { approval: st.story!.approval!, saude: cityIndicators(state, JP).saude };
    dailyPolicies(at(state, "2027-06-01", "fim"));
    expect(st.story!.approval!).toBeGreaterThan(before.approval);
    expect(st.story!.approval_log![0].cause).toContain("Mutirão da saúde");
    expect(cityIndicators(state, JP).saude).toBeGreaterThan(before.saude);
  });
});

describe("textos dos acontecimentos novos", () => {
  it("todos têm saída, prazo e rótulos que cabem na tela", () => {
    for (const def of [...AMENDMENT_EVENTS, ...GOVERNOR_EVENTS, ...PORTFOLIO_EVENTS]) {
      expect(def.fallback, def.id).toBeTruthy();
      expect(def.expires, def.id).toBeGreaterThan(2);
    }
  });
});

describe("valores forjados no navegador", () => {
  it("o que não está na lista é recusado e não mexe na ficha", () => {
    const state = fresh();
    const { p, st } = character(state, { id: "u1", name: "Teresa Montenegro", office: "VEREADOR", geo: JP });
    const ctx = at(state, "2027-03-01", "forja");
    const ideology = JSON.stringify(p.ideology);
    for (const axis of ["constructor", "__proto__", "-1", "PB"]) {
      expect(act(ctx, p, "voluntariado", { axis, side: "1" })).toMatchObject({ ok: false });
      expect(act(ctx, p, "apresentar_projeto", { kind: "PL", axis, side: "1" })).toMatchObject({ ok: false });
    }
    const money = st.money;
    expect(act(ctx, p, "comprar_carro", { modelo: "constructor", pagamento: "VISTA" }).ok).toBe(false);
    expect(st.money).toBe(money);
    expect(JSON.stringify(p.ideology)).toBe(ideology);
    // o valor certo continua valendo
    expect(act(ctx, p, "voluntariado", { axis: "economy", side: "1" }).ok).toBe(true);
  });
});
