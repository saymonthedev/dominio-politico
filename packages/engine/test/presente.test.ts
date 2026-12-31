import { describe, expect, it } from "vitest";
import { createCharacter, Ctx, giftValue, giveGift, performAction, type FinanceRow, type NotificationRow, type WorldState } from "../src";
import { freshWorld } from "./helpers";

const GIFT = { id: "festas-2027", money: 100_000 };

function player(state: WorldState) {
  const ctx = new Ctx(state, "action:cria");
  const p = createCharacter(ctx, { userId: "00000000-0000-0000-0000-0000000000ab", name: "Nina Festeira", uf: "CE", age: 30, profession: "professor", origin: "classe_media", interests: [], ideology: {} }).person!;
  return { p, st: state.t.person_states.get(p.id)! };
}

describe("presente de boas festas em dinheiro do jogo", () => {
  it("cai na conta do personagem uma vez só, com aviso e lançamento no extrato", () => {
    const { state } = freshWorld();
    const { p, st } = player(state);
    state.world.stats = { ...state.world.stats, price_level: 1 };
    const before = st.money;
    const ctx = new Ctx(state, `action:${p.id}:${st.action_seq}`);
    const first = giveGift(ctx, p.id, GIFT);
    expect(first).toEqual({ ok: true, money: 100_000 });
    expect(st.money).toBe(before + 100_000);
    const notes = [...ctx.changes.get("notifications")] as NotificationRow[];
    expect(notes.map((n) => n.title)).toEqual(["Presente de boas festas"]);
    expect(notes[0].body).toContain("R$ 100.000");
    const fin = [...ctx.changes.get("finance_transactions")] as FinanceRow[];
    expect(fin).toHaveLength(1);
    expect(fin[0]).toMatchObject({ amount: 100_000, declared: true, kind: "RENDA" });
    // de novo (dois cliques, conexão que caiu): não soma
    const again = giveGift(new Ctx(state, `action:${p.id}:${st.action_seq}`), p.id, GIFT);
    expect(again).toEqual({ ok: true, money: 100_000, again: true });
    expect(st.money).toBe(before + 100_000);
    // outro presente, no futuro, entra
    expect(giveGift(new Ctx(state, "teste:outro"), p.id, { id: "outro", money: 5_000 }).ok).toBe(true);
    expect(st.money).toBe(before + 105_000);
  });

  it("não vale como ação e não atropela a próxima ação do dia", () => {
    const { state } = freshWorld();
    const { p, st } = player(state);
    const seq = st.action_seq;
    const a = new Ctx(state, `action:${p.id}:${seq}`);
    giveGift(a, p.id, GIFT);
    expect(st.action_seq).toBe(seq);
    const b = new Ctx(state, `action:${p.id}:${seq}`);
    expect(performAction(b, p.id, "trabalhar", {}).ok).toBe(true);
    const ids = (c: Ctx) => [...c.changes.get("notifications"), ...c.changes.get("finance_transactions")].map((r) => (r as { id: string }).id);
    const used = new Set(ids(a));
    expect(ids(b).filter((id) => used.has(id))).toEqual([]);
  });

  it("nunca menos que o anunciado, corrigido pela inflação nos mundos adiante de 2026", () => {
    const { state: old } = freshWorld();
    old.world.stats = { ...old.world.stats, price_level: 0.32 };
    expect(giftValue(old.world, 100_000)).toBe(100_000);
    old.world.stats = { ...old.world.stats, price_level: 5.38 };
    expect(giftValue(old.world, 100_000)).toBe(538_000);
  });

  it("só para jogador em atividade", () => {
    const { state } = freshWorld();
    const { p } = player(state);
    const npc = [...state.t.persons.values()].find((x) => x.kind !== "PLAYER")!;
    expect(giveGift(new Ctx(state, "teste:npc"), npc.id, GIFT).ok).toBe(false);
    p.status = "RETIRED";
    expect(giveGift(new Ctx(state, "teste:fim"), p.id, GIFT).ok).toBe(false);
  });
});
