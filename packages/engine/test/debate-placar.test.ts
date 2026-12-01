import { describe, expect, it } from "vitest";
import { createCharacter, Ctx, finishDebate, type CandidacyRow, type DebateRow, type RaceRow } from "../src";
import { storyOf } from "../src/story/state";
import { freshWorld } from "./helpers";

type World = ReturnType<typeof freshWorld>["state"];

/**
 * Relato do jogador Carlos Daniel (01/12): com preparo 100, ficava sempre em último nos debates. O
 * cansaço vinha da energia das ações, que só o jogador gasta (e que, no mundo compartilhado, já foi
 * gasta quando a virada processa o debate).
 */
function arena(seed: string) {
  const { state } = freshWorld(seed);
  const r = createCharacter(new Ctx(state, "action:novo"), { userId: "00000000-0000-4000-8000-0000000000aa", name: "Debatedor Teste", uf: "SP", age: 40, profession: "advogado", origin: "classe_media", interests: [], ideology: {} });
  expect(r.ok, r.ok ? "" : r.error).toBe(true);
  const me = r.person!;
  const st = state.t.person_states.get(me.id)!;
  st.debate_prep = 100;
  st.scandal = 0;
  const rivals = [...state.t.persons.values()].filter((x) => x.uf === "SP" && x.kind !== "PLAYER" && x.party_id && x.status === "ACTIVE").slice(0, 5);
  const race = { id: "race_deb", world_id: state.world.id, election_id: "e_deb", office_code: "PREFEITO", geo: "3550308", seats: 1, electorate: 9_000_000, status: "ABERTA", results: {}, latest_poll: null } as unknown as RaceRow;
  state.t.races.set(race.id, race);
  const mk = (id: string, personId: string, partyId: string | null, player: boolean): CandidacyRow =>
    ({ id, world_id: state.world.id, election_id: "e_deb", race_id: race.id, person_id: personId, party_id: partyId, office_code: "PREFEITO", geo: "3550308", status: "HOMOLOGADA", is_player: player, ballot_number: 10, campaign: { budget: 0, spent: 0, fefc: 0, donations: 0, volunteers: 0, team: {}, momentum: 0, debate_score: 0, proposals: [], rumor_damage: 0 }, votes: 0, vote_share: 0, note: null }) as unknown as CandidacyRow;
  const cands = [mk("c_me", me.id, me.party_id, true), ...rivals.map((x, i) => mk(`c_r${i}`, x.id, x.party_id, false))];
  for (const c of cands) state.t.candidacies.set(c.id, c);
  return { state, me, st, cands };
}

function debate(state: World, cands: CandidacyRow[], id: string): DebateRow {
  const d = { id, world_id: state.world.id, race_id: "race_deb", outlet: "Rede Teste", scheduled_on: state.world.game_date, status: "AO_VIVO", participants: cands.map((c) => c.id), player_choices: {}, results: null } as unknown as DebateRow;
  state.t.debates.set(d.id, d);
  return d;
}

const rankOf = (d: DebateRow, cid: string) => Object.entries(d.results as Record<string, number>).sort((a, b) => b[1] - a[1]).findIndex(([id]) => id === cid) + 1;

describe("placar dos debates", () => {
  it("a energia gasta nas ações não derruba o jogador no debate", () => {
    const a = arena("deb-energia");
    a.st.energy = 5;
    const d1 = debate(a.state, a.cands, "deb_1");
    finishDebate(new Ctx(a.state, "tick:deb"), d1);
    const b = arena("deb-energia");
    b.st.energy = 100;
    const d2 = debate(b.state, b.cands, "deb_1");
    finishDebate(new Ctx(b.state, "tick:deb"), d2);
    expect((d1.results as Record<string, number>).c_me).toBe((d2.results as Record<string, number>).c_me);
  });

  it("com preparo 100 e sem escândalos, o jogador fica na metade de cima na maioria dos debates", () => {
    const a = arena("deb-preparo");
    a.st.energy = 5;
    let top = 0;
    const n = 20;
    for (let i = 0; i < n; i++) {
      for (const c of a.cands) c.status = "HOMOLOGADA";
      const d = debate(a.state, a.cands, `deb_p${i}`);
      finishDebate(new Ctx(a.state, `tick:deb${i}`), d);
      if (rankOf(d, "c_me") <= 3) top++;
    }
    expect(top).toBeGreaterThanOrEqual(14);
  });

  it("o aviso explica o que pesou: cansaço acima do normal aparece", () => {
    const a = arena("deb-aviso");
    storyOf(a.st).fatigue = 95;
    a.st.scandal = 80;
    a.st.debate_prep = 30;
    const d = debate(a.state, a.cands, "deb_av");
    const ctx = new Ctx(a.state, "tick:aviso");
    finishDebate(ctx, d);
    const note = ctx.changes.get("notifications").find((x) => x.person_id === a.me.id && x.title === "Resultado do debate");
    expect(note?.body).toMatch(/Pesou contra você: .*escândalos.*cansaço/);
  });
});
