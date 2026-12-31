import { worldPriceLevel, type PricedWorld } from "./finance";
import type { Ctx } from "./state";
import { storyOf } from "./story/state";

/**
 * Presente do jogo para os jogadores (boas festas): dinheiro na conta do personagem, uma vez por presente.
 * A marca fica na ficha do personagem e é gravada junto com o dinheiro: abrir de novo (dois cliques, conexão
 * que caiu no meio) não soma outra vez. É dinheiro declarado, que entra no extrato e não gera suspeita.
 */

/** Quanto vale no mundo: nunca menos que o anunciado, e corrigido pela inflação de quem já passou de 2026. */
export function giftValue(world: PricedWorld, base: number): number {
  return Math.round((base * Math.max(1, worldPriceLevel(world))) / 1000) * 1000;
}

const giftFlag = (id: string) => `presente:${id}`;

export function giveGift(ctx: Ctx, personId: string, gift: { id: string; money: number }): { ok: boolean; money: number; again?: boolean } {
  const p = ctx.person(personId);
  const st = ctx.pstate(personId);
  if (!p || !st || p.kind !== "PLAYER" || p.status !== "ACTIVE") return { ok: false, money: 0 };
  const s = storyOf(st, p, ctx.date);
  const had = Number(s.flags[giftFlag(gift.id)] ?? 0);
  if (had > 0) return { ok: true, money: had, again: true };
  const money = giftValue(ctx.world, gift.money);
  s.flags[giftFlag(gift.id)] = money;
  st.money += money;
  ctx.save("person_states", st);
  ctx.insert("finance_transactions", { id: ctx.id("fin", p.id, "presente", gift.id), world_id: ctx.world.id, person_id: p.id, candidacy_id: null, kind: "RENDA", amount: money, declared: true, game_date: ctx.date, description: "Presente de boas festas do Domínio Político" });
  if (p.user_id) {
    // identificação própria: abrir o presente não conta como ação, e a próxima ação do dia usa a mesma fase
    ctx.insert("notifications", {
      id: ctx.id("ntf", p.id, "presente", gift.id),
      world_id: ctx.world.id,
      user_id: p.user_id,
      person_id: p.id,
      tick: ctx.tick,
      game_date: ctx.date,
      title: "Presente de boas festas",
      body: `R$ ${money.toLocaleString("pt-BR")} caíram na sua conta. Feliz 2027! Use como quiser: campanha, casa, carro ou o que vier.`,
      link: "/jogo/financas",
      read_at: null,
    });
  }
  return { ok: true, money };
}
