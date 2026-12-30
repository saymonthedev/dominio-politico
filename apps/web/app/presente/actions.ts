"use server";
import { getSession } from "@/lib/game";
import { reportError } from "@/lib/report-error";

export interface GiftResult {
  ok?: boolean;
  days?: number;
  /** até quando a conta pode jogar */
  until?: string;
  error?: string;
}

const WHY: Record<string, string> = {
  ENTRAR: "Entre na sua conta para abrir o presente.",
  ENCERRADO: "O prazo para abrir este presente já acabou.",
  CONTA_NOVA: "Este presente é de quem já tinha conta quando ele começou.",
  NAO_EXISTE: "Este presente não está mais disponível.",
};

/** Abre o presente da conta: soma os dias uma vez só (o banco confere conta, prazo e repetição). */
export async function openGift(_: GiftResult, form: FormData): Promise<GiftResult> {
  const { sb, user } = await getSession();
  if (!user) return { error: WHY.ENTRAR };
  const { data, error } = await sb.rpc("gift_open", { p_gift: String(form.get("gift") ?? "") });
  if (error) {
    await reportError("presente", "/presente", new Error(`gift_open: ${error.message}`));
    return { error: "Não deu para abrir agora. Tente de novo em instantes." };
  }
  const r = data as { ok: boolean; why?: string; days?: number; until?: string };
  return r.ok ? { ok: true, days: r.days, until: r.until } : { error: WHY[r.why ?? ""] ?? "Não deu para abrir agora. Tente de novo em instantes." };
}
