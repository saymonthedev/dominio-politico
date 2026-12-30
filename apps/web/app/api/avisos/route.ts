import { NextResponse, type NextRequest } from "next/server";
import { readOptout, setOptout } from "@/lib/correio";

/**
 * Sai da lista de avisos por e-mail (ou volta, com ?volta=1). Atende o botão da página /avisos e o atalho
 * "cancelar inscrição" dos programas de e-mail, que mandam um POST direto. Abrir o link nunca tira ninguém
 * da lista: antivírus e prévias abrem links sozinhos.
 */
export async function POST(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("c");
  const user = readOptout(code);
  if (!user) return new Response("Link inválido.", { status: 400 });
  const back = request.nextUrl.searchParams.get("volta") === "1";
  await setOptout(user, !back);
  if (!(request.headers.get("accept") ?? "").includes("text/html")) return new Response("ok");
  const url = request.nextUrl.clone();
  url.pathname = "/avisos";
  url.search = "";
  url.searchParams.set("c", code!);
  url.searchParams.set("fim", back ? "voltou" : "saiu");
  return NextResponse.redirect(url, 303);
}

export function GET(request: NextRequest) {
  const url = request.nextUrl.clone();
  url.pathname = "/avisos";
  return NextResponse.redirect(url, 303);
}
