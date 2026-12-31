"use server";
import { giveGift } from "@dp/engine";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/game";
import { markGift, myGift, type GiftPerson } from "@/lib/gift";
import { reportError } from "@/lib/report-error";
import { asPlayer, withWorld } from "@/lib/sim";

/** Personagem que recebeu, com o valor que caiu na conta. */
export type GiftGot = Pick<GiftPerson, "world" | "year" | "name"> & { money: number };

export interface GiftResult {
  ok?: boolean;
  got?: GiftGot[];
  error?: string;
}

const RETRY = "Não deu para abrir agora. Tente de novo em instantes.";

/**
 * Abre o presente: o dinheiro entra na conta de cada personagem em atividade da conta que ainda não recebeu.
 * O personagem guarda a marca do presente junto com o dinheiro, então repetir (dois cliques, conexão que
 * caiu) não soma de novo.
 */
export async function openGift(_: GiftResult, form: FormData): Promise<GiftResult> {
  const { sb, user } = await getSession();
  if (!user) return { error: "Entre na sua conta para abrir o presente." };
  const gift = await myGift();
  if (!gift || gift.id !== form.get("gift")) return { error: "Este presente não está mais disponível." };
  if (!gift.mine) return { error: "Este presente é de quem já tinha conta quando ele começou." };
  if (!gift.open) return { error: "O prazo para abrir este presente já acabou." };
  if (!gift.people.length) return { error: "Crie o seu personagem primeiro: o presente cai na conta dele." };
  const { data } = await sb.auth.getSession();
  const got: GiftGot[] = gift.people.filter((p) => p.money !== null).map((p) => ({ world: p.world, year: p.year, name: p.name, money: p.money! }));
  const missing: string[] = [];
  for (const p of gift.people.filter((x) => x.money === null)) {
    try {
      const { result } = await asPlayer(data.session?.access_token, () =>
        withWorld(p.world, (state, mk) => (state.t.persons.get(p.person)?.user_id === user.id ? giveGift(mk(p.person), p.person, gift) : null), { maxTicks: 0 }),
      );
      if (!result?.ok) throw new Error(`presente não entrou para ${p.person}`);
      await markGift(gift.id, user.id, p, result.money);
      got.push({ world: p.world, year: p.year, name: p.name, money: result.money });
      revalidatePath(`/jogo/${p.year}`, "layout");
    } catch (e) {
      await reportError("presente", `/presente ${p.world}`, e);
      missing.push(p.name);
    }
  }
  if (missing.length) return { got, error: got.length ? `O presente de ${missing.join(" e ")} ainda não entrou. Tente de novo em instantes.` : RETRY };
  return { ok: true, got };
}
