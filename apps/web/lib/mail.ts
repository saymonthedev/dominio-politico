/**
 * E-mails do jogo fora do Supabase Auth (avisos e presentes), pela API da Resend.
 * Sem RESEND_API_KEY no ambiente, nada é enviado.
 */
const FROM = process.env.MAIL_FROM ?? "Domínio Político <nao-responda@dominio-politico.com.br>";

export interface MailExtra {
  headers?: Record<string, string>;
  /** chave de repetição: o mesmo e-mail pedido duas vezes (tarefa interrompida) só sai uma */
  key?: string;
}

export interface MailReceipt {
  id: string | null;
  /** quanto do limite de envio já foi usado, como a Resend informa ("dia 12 · mês 340") */
  quota: string | null;
}

/** Recusa da Resend, com o código dela ("daily_quota_exceeded", "rate_limit_exceeded", "validation_error"...). */
export class MailError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const quotaOf = (h: Headers): string | null => {
  const parts = [["dia", h.get("x-resend-daily-quota")], ["mês", h.get("x-resend-monthly-quota")]].filter(([, v]) => v).map(([k, v]) => `${k} ${v}`);
  return parts.length ? parts.join(" · ") : null;
};

/** Manda um e-mail e devolve o recibo; recusas e falhas viram MailError. */
export async function deliver(to: string, subject: string, html: string, text: string, extra: MailExtra = {}): Promise<MailReceipt> {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new MailError(0, "sem_chave", "RESEND_API_KEY não configurada");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(extra.key ? { "Idempotency-Key": extra.key } : {}) },
    body: JSON.stringify({ from: FROM, to: [to], subject, html, text, ...(extra.headers ? { headers: extra.headers } : {}) }),
    signal: AbortSignal.timeout(12_000),
  });
  const raw = await res.text();
  let body: { id?: string; name?: string; message?: string } = {};
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    // resposta sem JSON (serviço fora do ar): vale o código HTTP
  }
  if (!res.ok) throw new MailError(res.status, body.name ?? "erro", `Resend ${res.status}: ${(body.message ?? raw).slice(0, 200)}`);
  return { id: body.id ?? null, quota: quotaOf(res.headers) };
}

/** Aviso simples: false quando o e-mail não está configurado. */
export async function sendMail(to: string, subject: string, html: string, text: string): Promise<boolean> {
  if (!process.env.RESEND_API_KEY) return false;
  await deliver(to, subject, html, text);
  return true;
}
