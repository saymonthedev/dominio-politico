"use server";
import { getSession, mySubscription } from "@/lib/game";
import { createPix, paywallOn, syncPayment, type PaymentCheck, type PixCharge } from "@/lib/payments";
import { reportError } from "@/lib/report-error";

/** Gera o Pix do jogo completo para a conta que está jogando. */
export async function startPix(): Promise<{ ok: true; charge: PixCharge } | { ok: false; message: string }> {
  const { user } = await getSession();
  if (!user?.email) return { ok: false, message: "Entre na sua conta para comprar." };
  if (!paywallOn()) return { ok: false, message: "As vendas ainda não abriram." };
  // pagamento único: quem já tem o jogo completo (comprou em outra aba, por exemplo) não paga de novo
  if ((await mySubscription())?.full) return { ok: false, message: "Sua conta já tem o jogo completo. Atualize a página para jogar." };
  try {
    return { ok: true, charge: await createPix({ id: user.id, email: user.email }) };
  } catch (e) {
    await reportError("pagamento", "gerar pix", e);
    return { ok: false, message: "Não deu para gerar o Pix agora. Tente de novo em instantes." };
  }
}

/** Confere o Pix (a tela pergunta de poucos em poucos segundos): pago, libera o jogo na hora. */
export async function checkPix(id: string): Promise<PaymentCheck> {
  const { user } = await getSession();
  if (!user) return { status: "error", paidUntil: null };
  try {
    return await syncPayment(id, user.id);
  } catch (e) {
    await reportError("pagamento", `conferir ${id}`, e);
    return { status: "error", paidUntil: null };
  }
}
