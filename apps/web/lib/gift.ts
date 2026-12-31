import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import { simSecret, SUPABASE_KEY, SUPABASE_URL } from "./env";
import { getSession } from "./game";
import { yearOfWorld } from "./sim";

/**
 * Presente de boas festas (banco: migração 0043): dinheiro do jogo para cada personagem em atividade de quem
 * já tinha conta, aberto pelo próprio jogador em /presente até o prazo. Fora da temporada, nem pergunta ao banco.
 */
const SEASON_END = Date.UTC(2027, 1, 1);

export interface GiftPerson {
  world: string;
  year: number;
  person: string;
  name: string;
  /** quanto já caiu na conta deste personagem (null: ainda não abriu) */
  money: number | null;
}

export interface Gift {
  id: string;
  /** em reais de 2026 (os mundos que já passaram disso recebem corrigido pela inflação) */
  money: number;
  endsAt: string;
  /** ainda dentro do prazo */
  open: boolean;
  /** a conta já existia quando o presente começou */
  mine: boolean;
  /** personagens em atividade da conta */
  people: GiftPerson[];
}

export const giftSeason = (): boolean => Date.now() < SEASON_END;

export const myGift = cache(async (): Promise<Gift | null> => {
  if (!giftSeason()) return null;
  const { sb, user } = await getSession();
  if (!user) return null;
  const { data, error } = await sb.rpc("gift_status");
  if (error || !data) return null;
  const g = data as { id: string; money: number; ends_at: string; open: boolean; mine: boolean; people: Array<{ world: string; person: string; name: string; money: number | null }> };
  return { id: g.id, money: g.money, endsAt: g.ends_at, open: g.open, mine: g.mine, people: g.people.map((p) => ({ ...p, year: yearOfWorld(p.world) })) };
});

/** O presente que está esperando para ser aberto, se houver (também o de quem ainda não criou personagem). */
export async function waitingGift(): Promise<Gift | null> {
  const g = await myGift();
  return g && g.open && g.mine && (!g.people.length || g.people.some((p) => p.money === null)) ? g : null;
}

/** Registra que o personagem recebeu, depois de o dinheiro estar gravado no mundo. */
export async function markGift(gift: string, userId: string, p: Pick<GiftPerson, "world" | "person">, money: number): Promise<void> {
  const db = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await db.rpc("gift_done", { p_secret: simSecret(), p_gift: gift, p_user: userId, p_world: p.world, p_person: p.person, p_money: money });
  if (error) throw new Error(`gift_done: ${error.message}`);
}
