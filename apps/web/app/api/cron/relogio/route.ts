import { NextResponse, type NextRequest } from "next/server";
import { runMailQueue } from "@/lib/correio";
import { advanceSharedWorlds, logError } from "@/lib/sim";

export const maxDuration = 300;
export const dynamic = "force-dynamic";
/** roda em São Paulo, ao lado do banco (sa-east-1): o Vercel Cron chama dos EUA */
export const preferredRegion = "gru1";

/**
 * Virada das rodadas dos mundos compartilhados (Vercel Cron, vercel.json, de 15 em 15 minutos; as
 * rodadas viram nas horas pares de Brasília): leva cada mundo até o fim da rodada que terminou,
 * mesmo sem ninguém jogando. Quem joga também puxa o mundo ao abrir as telas. Mundos sem rodada
 * para fechar nem são abertos.
 */
export async function GET(request: NextRequest) {
  const auth = request.headers.get("authorization") ?? "";
  const secret = process.env.CRON_SECRET ?? process.env.SIM_SECRET;
  if (!secret || auth !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const started = Date.now();
  // correio dos jogadores: um punhado de e-mails por vez, se houver uma remessa em andamento
  let mailed = 0;
  try {
    mailed = await runMailQueue(20_000);
  } catch (e) {
    await logError("cron", "/api/cron/relogio#correio", e);
  }
  const ticks = await advanceSharedWorlds(240_000 - (Date.now() - started));
  return NextResponse.json({ ok: true, ticks, mailed });
}
