import { cache } from "react";
import { getSession } from "./game";

/**
 * Presente de boas festas (banco: migração 0042): dias de jogo para quem já tinha conta, abertos pelo
 * próprio jogador em /presente até o prazo. Fora da temporada, nem pergunta ao banco.
 */
const SEASON_END = Date.UTC(2027, 1, 1);

export interface Gift {
  id: string;
  days: number;
  endsAt: string;
  /** ainda dentro do prazo */
  open: boolean;
  /** a conta já existia quando o presente começou */
  mine: boolean;
  openedAt: string | null;
  /** até quando a conta ficou podendo jogar depois de abrir */
  until: string | null;
}

export const giftSeason = (): boolean => Date.now() < SEASON_END;

export const myGift = cache(async (): Promise<Gift | null> => {
  if (!giftSeason()) return null;
  const { sb, user } = await getSession();
  if (!user) return null;
  const { data, error } = await sb.rpc("gift_status");
  if (error || !data) return null;
  const g = data as { id: string; days: number; ends_at: string; open: boolean; mine: boolean; opened_at: string | null; until: string | null };
  return { id: g.id, days: g.days, endsAt: g.ends_at, open: g.open, mine: g.mine, openedAt: g.opened_at, until: g.until };
});

/** O presente que está esperando para ser aberto, se houver. */
export async function waitingGift(): Promise<Gift | null> {
  const g = await myGift();
  return g && g.open && g.mine && !g.openedAt ? g : null;
}
