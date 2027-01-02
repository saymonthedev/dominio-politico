import { describe, expect, it } from "vitest";
import { addDays, createCharacter, Ctx, performAction, resolveStory, scheduleStory, stepDays, STORY_DEFS, StoryCtx, storyOf, type PersonRow } from "../src";
import { amendmentBlocked, EMENDA_COTA, emendaKey } from "../src/emendas";
import { rngFor } from "../src/rng";
import { CONSEQUENCE_EVENTS, ECHO_ACTIONS, ECHOES, rollEcho } from "../src/story/catalog/consequencias";
import { postChance, SOCIAL_KEYS, SOCIAL_POST } from "../src/story/catalog/redes";
import { Effects } from "../src/story/effects";
import { canAct } from "../src/story/world";
import { freshWorld } from "./helpers";

const UID = "00000000-0000-0000-0000-000000000073";

function setup(seed: string, opts: { party?: boolean; office?: PersonRow["office_code"] } = {}) {
  const { state } = freshWorld(seed);
  const r = createCharacter(new Ctx(state, "action:setup"), { userId: UID, name: "Lia Teste", uf: "PE", age: 34, profession: "professor", origin: "classe_media", interests: [], ideology: {} });
  const me = state.t.persons.get(r.person!.id)!;
  const st = state.t.person_states.get(me.id)!;
  if (opts.party || opts.office) {
    const party = [...state.t.parties.values()].filter((x) => x.status === "ATIVO" && !x.founder_id).sort((a, b) => (b.territory.PE ?? 0) - (a.territory.PE ?? 0))[0];
    me.party_id = party.id;
    me.stage = "FILIADO";
    st.party_standing = 40;
  }
  if (opts.office) {
    me.office_code = opts.office;
    me.office_geo = "PE";
    me.stage = "MANDATO";
    st.political_capital = 60;
  }
  const act = (id: string, params: Record<string, string> = {}) => {
    st.energy = 100;
    return performAction(new Ctx(state, `action:${me.id}:${st.action_seq}`), me.id, id, params);
  };
  const ctx = new Ctx(state, "tick");
  const c = () => new StoryCtx(ctx, me, st, ctx.rng("teste", String(storyOf(st).log.length)));
  const fictional = [...state.t.persons.values()].filter((x) => canAct(x) && x.uf === "PE" && !!x.party_id);
  return { state, me, st, s: storyOf(st), act, ctx, c, fictional };
}

describe("ações com consequência dias depois", () => {
  it("quem age bastante vê alguém reagir, dias depois, com a ação de origem escrita", () => {
    const { s, state, me, act } = setup("eco-1");
    const ours = () => s.queue.filter((q) => ECHOES.some((e) => e.def === q.def));
    let acts = 0;
    while (!ours().length && acts++ < 30) expect(act("evento_local").ok).toBe(true);
    const q = ours()[0];
    expect(q, "nenhuma reação em 30 ações").toBeTruthy();
    expect(q.due > state.world.game_date).toBe(true);
    expect(q.due <= addDays(state.world.game_date, 15)).toBe(true);
    expect(q.data.origem_dia).toBe(state.world.game_date);
    expect(String(q.data.origem)).toContain("evento comunitário");
    // no dia marcado, vira acontecimento com escolha
    let arrived = false;
    for (let i = 0; i < 20 && !arrived; i++) {
      stepDays(state, me.id, { days: 1 });
      arrived = s.pending.some((e) => e.def === q.def);
      for (const e of s.pending.filter((x) => x.def !== q.def)) s.pending = s.pending.filter((x) => x !== e);
    }
    const ev = s.pending.find((e) => e.def === q.def)!;
    expect(ev.data.origem).toBe(q.data.origem);
    expect(ev.choices.length).toBeGreaterThanOrEqual(3);
  });

  it("não soterra: no máximo duas esperando, e a mesma reação só volta meses depois", () => {
    const { s, state, act } = setup("eco-2", { party: true });
    for (let i = 0; i < 90; i++) act(["evento_local", "militancia", "trabalhar"][i % 3]);
    const ours = s.queue.filter((q) => ECHOES.some((e) => e.def === q.def));
    expect(ours.length).toBe(2);
    expect(new Set(ours.map((q) => q.def)).size).toBe(2);
    for (const q of ours) s.seen[q.def] = { n: 1, last: state.world.game_date };
    s.queue = [];
    for (let i = 0; i < 90; i++) act(["evento_local", "militancia", "trabalhar"][i % 3]);
    for (const q of s.queue) expect(ours.some((x) => x.def === q.def)).toBe(false);
  });

  it("toda consequência acontece e toda escolha tem desfecho; nenhuma escolha é só ganho", () => {
    const { s, st, me, ctx, c, fictional, state } = setup("eco-3", { party: true, office: "DEP_ESTADUAL" });
    const rival = fictional.find((x) => x.party_id !== me.party_id)!;
    const mate = fictional.find((x) => x.party_id === me.party_id) ?? rival;
    const from = { origem: "uma ação", origem_dia: state.world.game_date };
    const city = [...state.cities!.values()].filter((x) => x.uf === "PE").sort((a, b) => b.electorate - a.electorate)[1];
    const binding: Record<string, Record<string, string | number>> = {
      cons_conversa_vazou: { who: rival.id, de: rival.party_id!, sigla: "XYZ" },
      cons_conversa_pedido: { who: rival.id, de: rival.party_id!, sigla: "XYZ", hood: "Centro" },
      cons_evento_prometeu: { hood: "Centro", coisa: "a luz da praça", quem: "Dona Cida" },
      cons_promessa_vence: { hood: "Centro", coisa: "a luz da praça", quem: "Dona Cida" },
      cons_evento_outro_bairro: { hood: "Centro", outro: "Vila Nova" },
      cons_base_panfletos: { hood: "Centro" },
      cons_base_espaco: { who: mate.id, partido: me.party_id! },
      cons_trabalho_cliente: { v: 2000 },
      cons_trabalho_falta: { hood: "Centro" },
      cons_escuta_pedido: { hood: "Centro", pedido: "posto", quem: "Seu Jorge" },
      cons_convencao_outro_lado: { who: mate.id },
      cons_liderancas_foto: {},
      cons_redes_antigo: { anos: 6, frase: "dizia que político nenhum presta" },
      cons_entrevista_corte: { frase: "quer fechar escola" },
      cons_fiscalizar_emenda: {},
      cons_fiscalizar_pedidos: { n: 120 },
      cons_emenda_outra_cidade: { cidade: "Recife", em_cidade: "em Recife", outra: city.name, em_outra: `em ${city.name}`, alvo: city.id, municipio: 1 },
      cons_emenda_promessa: { alvo: city.id, outra: city.name },
      cons_voto_grupo: { projeto: "PL das praças", voto: "contra" },
      cons_artigo_resposta: { who: rival.id, tema: "economia" },
      cons_causa_manifesto: { eixo: "security", lado: 1 },
    };
    expect(Object.keys(binding).sort()).toEqual(CONSEQUENCE_EVENTS.map((d) => d.id).sort());
    const noOffice = new Set(["cons_trabalho_cliente", "cons_trabalho_falta"]);
    const inCampaign = new Set(["cons_escuta_pedido", "cons_convencao_outro_lado", "cons_liderancas_foto"]);
    for (const def of CONSEQUENCE_EVENTS) {
      const b = { ...binding[def.id], ...from };
      me.office_code = noOffice.has(def.id) ? null : "DEP_ESTADUAL";
      s.flags.emenda_prometida = city.id;
      if (!inCampaign.has(def.id)) expect(def.when(c(), b), def.id).toBeTruthy();
      const r = def.render(c(), b);
      const shown = `${r.title} ${r.text}`;
      expect(shown, def.id).not.toMatch(/undefined|null|NaN|por a |por o |de o /);
      expect(r.choices.length, def.id).toBeGreaterThanOrEqual(3);
      expect(r.choices.every((ch) => ch.hint), `${def.id}: escolha sem explicação`).toBe(true);
      expect(r.choices.some((ch) => ch.id === def.fallback)).toBe(true);
      // a opção que vale sem resposta nunca custa dinheiro nem energia
      expect(r.choices.find((ch) => ch.id === def.fallback)?.cost).toBeUndefined();
      for (const ch of r.choices) {
        const keep = JSON.stringify(st);
        Object.assign(st, { political_capital: 60, energy: 100, money: 50_000 });
        const out = def.resolve(c(), b, ch.id, new Effects(c(), { title: r.title, tags: def.tags }));
        expect(out.length, `${def.id}/${ch.id}`).toBeGreaterThan(10);
        expect(out).not.toMatch(/undefined|null|NaN/);
        for (const k of Object.keys(st)) delete (st as unknown as Record<string, unknown>)[k];
        Object.assign(st, JSON.parse(keep));
      }
    }
    void ctx;
  });

  it("as reações nascem das ações mais usadas, e só com personagens fictícios", () => {
    for (const a of ["conversar", "evento_local", "militancia", "trabalhar", "pre_escuta", "pre_entrevista", "pre_costurar_convencao", "pre_redes", "fiscalizar_governo", "destinar_emenda", "votar_projeto", "artigo", "voluntariado"]) expect(ECHO_ACTIONS.has(a), a).toBe(true);
    const { state, me, c } = setup("eco-4", { party: true });
    const real = [...state.t.persons.values()].find((x) => x.uf === "PE" && x.kind !== "FICTIONAL_GENERATED" && x.kind !== "PLAYER" && x.party_id && x.party_id !== me.party_id)!;
    expect(real).toBeTruthy();
    for (const e of ECHOES.filter((x) => x.actions.includes("conversar"))) expect(e.data(c(), { target: real.id })).toBeNull();
  });

  it("fiscalizar pode segurar uma emenda, e a cota do ano mostra", () => {
    const { s, st, me, ctx, c, state } = setup("eco-5", { office: "DEP_ESTADUAL" });
    const key = emendaKey(state.world.game_date);
    const def = STORY_DEFS.cons_fiscalizar_emenda;
    const fx = new Effects(c());
    def.resolve(c(), {}, "tribuna", fx);
    expect(s.flags[key]).toBe(1);
    expect(fx.deltas().some((d) => d.key === "emenda" && d.value === -1)).toBe(true);
    s.flags[key] = EMENDA_COTA.DEP_ESTADUAL!;
    expect(amendmentBlocked(ctx, me, st)).toContain("já destinou");
    // sem emenda para segurar, a reação não acontece
    expect(def.when(c(), {})).toBeNull();
  });

  it("emenda prometida: cumprir apaga a cobrança; não cumprir traz a cidade de volta", () => {
    const { s, st, me, state, act, c } = setup("eco-6", { office: "DEP_ESTADUAL" });
    const pe = [...state.cities!.values()].filter((x) => x.uf === "PE").sort((a, b) => b.electorate - a.electorate);
    const late = { alvo: pe[1].id, outra: pe[1].name };
    STORY_DEFS.cons_emenda_outra_cidade.resolve(c(), { cidade: pe[0].name, em_cidade: `em ${pe[0].name}`, outra: pe[1].name, em_outra: `em ${pe[1].name}`, alvo: pe[1].id, municipio: 1 }, "prometer", new Effects(c()));
    expect(s.flags.emenda_prometida).toBe(pe[1].id);
    expect(s.queue.some((q) => q.def === "cons_emenda_promessa")).toBe(true);
    expect(STORY_DEFS.cons_emenda_promessa.when(c(), late)).toBeTruthy();
    expect(act("destinar_emenda", { city: pe[0].id }).ok).toBe(true);
    expect(s.flags.emenda_prometida, "outra cidade não cumpre").toBe(pe[1].id);
    expect(act("destinar_emenda", { city: pe[1].id }).ok).toBe(true);
    expect(s.flags.emenda_prometida).toBeUndefined();
    expect(STORY_DEFS.cons_emenda_promessa.when(c(), late)).toBeNull();
    void st;
    void me;
  });

  it("a chance volta a zero quando uma reação é marcada", () => {
    const { s, st, me, ctx } = setup("eco-7");
    for (let i = 0; i < 6; i++) rollEcho(ctx, me, st, "evento_local", {}, { ...rngFor("x", "y", 0, "z"), chance: () => false } as never);
    expect(s.flags.acoes_sem_reacao).toBe(6);
    expect(rollEcho(ctx, me, st, "caminhada", {}, rngFor("x", "y", 0, "z"))).toBe(false);
    expect(s.flags.acoes_sem_reacao, "ação sem reação possível não conta").toBe(6);
  });
});

describe("posts de políticos fictícios", () => {
  it("quase nunca para desconhecidos, cerca de um por semana para quem todo mundo conhece", () => {
    const days = (v: number) => 1 / postChance({ visibility: v, office_code: null });
    expect(days(3)).toBeGreaterThan(50);
    expect(days(20)).toBeGreaterThan(14);
    expect(days(85)).toBeLessThan(6);
    expect(days(100)).toBeGreaterThan(4);
  });

  it("quem posta é sempre fictício, do estado e de um partido; todo post tem resposta e dá para ignorar de graça", () => {
    const { st, me, c, fictional, state } = setup("posts-1", { office: "DEP_ESTADUAL" });
    me.visibility = 60;
    const def = STORY_DEFS[SOCIAL_POST];
    for (let i = 0; i < 40; i++) {
      const ctx = new Ctx(state, `sorteio-${i}`);
      const b = def.when(new StoryCtx(ctx, me, st, ctx.rng("sorteio", i)))!;
      const who = state.t.persons.get(String(b.autor))!;
      expect(canAct(who)).toBe(true);
      expect(who.uf).toBe("PE");
      expect(who.party_id).toBeTruthy();
    }
    for (const key of SOCIAL_KEYS) {
      for (const author of [fictional[0], fictional.find((x) => x.party_id === me.party_id) ?? fictional[1]]) {
        const b = { autor: author.id, post: key, curtidas: 120, comentarios: 20, hood: "Centro", pergunta: "tarifa" };
        const r = def.render(c(), b);
        expect(r.post!.text.length, key).toBeGreaterThan(20);
        expect(`${r.title} ${r.text} ${r.post!.text}`).not.toMatch(/undefined|null|NaN/);
        expect(r.choices.length, key).toBe(4);
        expect(r.choices.every((ch) => ch.hint), key).toBe(true);
        for (const ch of r.choices) {
          const fx = new Effects(c());
          const out = def.resolve(c(), b, ch.id, fx);
          expect(out, `${key}/${ch.id}`).not.toMatch(/undefined|null|NaN/);
          if (ch.id === "ignorar") expect(fx.deltas()).toEqual([]);
        }
      }
    }
  });

  it("sem resposta, o post some sozinho: sem efeito, sem histórico e sem aviso", () => {
    const { s, state, me, fictional } = setup("posts-2");
    const due = addDays(state.world.game_date, 1);
    scheduleStory(state.t.person_states.get(me.id)!, SOCIAL_POST, due, { autor: fictional[0].id, post: "feijao", curtidas: 90, comentarios: 12 });
    stepDays(state, me.id, { days: 1 });
    const ev = s.pending.find((e) => e.def === SOCIAL_POST)!;
    expect(ev.blocking).toBe(false);
    expect(ev.post?.text).toContain("feijão");
    const notices: string[] = [];
    for (let i = 0; i < 5; i++) {
      s.pending = s.pending.filter((e) => e.def === SOCIAL_POST);
      const r = stepDays(state, me.id, { days: 1 });
      notices.push(...r.days.flatMap((d) => (d.notes ?? []).map((n) => n.title)));
    }
    expect(s.pending.some((e) => e.id === ev.id)).toBe(false);
    expect(s.log.some((e) => e.id === ev.id)).toBe(false);
    expect(notices.some((t) => t.startsWith("Prazo vencido") && t.includes("postou"))).toBe(false);
  });

  it("responder muda a relação com quem postou e entra no histórico", () => {
    const { s, state, me, fictional } = setup("posts-3");
    scheduleStory(state.t.person_states.get(me.id)!, SOCIAL_POST, addDays(state.world.game_date, 1), { autor: fictional[0].id, post: "internet", curtidas: 90, comentarios: 12 });
    stepDays(state, me.id, { days: 1 });
    const ev = s.pending.find((e) => e.def === SOCIAL_POST)!;
    const r = resolveStory(new Ctx(state, "action:x"), me.id, ev.id, "wifi");
    expect(r.ok).toBe(true);
    expect(r.deltas!.some((d) => d.key === `rel:${fictional[0].id}` && d.value > 0)).toBe(true);
    expect(s.log[0].def).toBe(SOCIAL_POST);
  });
});
