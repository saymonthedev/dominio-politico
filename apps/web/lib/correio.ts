import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { AUTHOR } from "./author";
import { simSecret, SITE_URL, SUPABASE_KEY, SUPABASE_URL } from "./env";
import { fmtDay, fmtRound } from "./format";
import { deliver, MailError } from "./mail";
import { TRIAL_LABEL } from "./price";

/**
 * Correio dos jogadores (banco: migração 0042): e-mails para muita gente saem de uma fila, um punhado a
 * cada 15 minutos, dentro do limite diário do serviço. Quem sai da lista não recebe os próximos; os
 * e-mails da conta (senha, aviso de mundo parado) não passam por aqui.
 */

/** e-mails por rodada da tarefa e a pausa entre eles (o serviço aceita poucos por segundo) */
const BATCH = 25;
const GAP_MS = 400;

const anon = () => createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

// ---------------------------------------------------------------- sair da lista

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sign = (userId: string) => createHmac("sha256", createHash("sha256").update(`${simSecret()}:lista-de-avisos`).digest()).update(userId.toLowerCase()).digest("base64url").slice(0, 27);

/** Código do link "sair da lista": só vale para a conta que recebeu o e-mail. */
export const optoutCode = (userId: string): string => `${userId}.${sign(userId)}`;

/** A conta do código, se ele confere. */
export function readOptout(code: string | null | undefined): string | null {
  const [id, mac] = (code ?? "").split(".");
  if (!id || !mac || !UUID.test(id)) return null;
  const want = Buffer.from(sign(id));
  const got = Buffer.from(mac);
  return got.length === want.length && timingSafeEqual(got, want) ? id : null;
}

export async function setOptout(userId: string, out: boolean): Promise<void> {
  const { error } = await anon().rpc("mail_optout", { p_secret: simSecret(), p_user: userId, p_out: out });
  if (error) throw new Error(`mail_optout: ${error.message}`);
}

// ---------------------------------------------------------------- modelos

export interface Letter {
  subject: string;
  html: string;
  text: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const FONT = "font-family:Poppins,'Segoe UI',Arial,Helvetica,sans-serif";

/** Moldura dos e-mails do jogo: imagem de abertura, texto e o rodapé com a saída da lista. */
function frame(o: { title: string; preheader: string; image?: { src: string; alt: string }; body: string; email: string; leave: string }): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(o.title)}</title>
</head>
<body style="margin:0;padding:0;background:#f4efe4">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4efe4">
<tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#fffdf8;border:1px solid #ddd4c2;border-radius:18px;overflow:hidden">
${o.image ? `<tr><td style="background:#0b1f3a;border-radius:18px 18px 0 0"><img src="${o.image.src}" width="560" alt="${esc(o.image.alt)}" style="display:block;width:100%;max-width:560px;height:auto;border:0;border-radius:18px 18px 0 0;color:#f4d58d;${FONT};font-size:20px;font-weight:700;line-height:28px"></td></tr>` : ""}
<tr><td style="padding:30px 30px 32px;${FONT};color:#12161d">
${o.body}
</td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
<tr><td style="padding:18px 22px 6px;${FONT};font-size:12px;line-height:19px;color:#6b7280;text-align:center">
Você recebeu este e-mail em ${esc(o.email)} porque tem uma conta no Domínio Político.<br>
Não quer mais receber avisos como este? <a href="${o.leave}" style="color:#6b7280;text-decoration:underline">Sair da lista</a> &middot; <a href="${SITE_URL}/privacidade" style="color:#6b7280;text-decoration:underline">Privacidade</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

/** Presente de boas festas: dinheiro do jogo para o personagem e até quando dá para abrir. */
export function giftLetter(o: { money: number; endsAt: string; name: string | null; email: string; leave: string }): Letter {
  const value = fmtRound(o.money);
  const until = fmtDay(o.endsAt);
  const link = `${SITE_URL}/presente`;
  const wish = o.name ? `Que o ano novo traga tudo de bom para você e muitos votos para ${o.name}.` : "Que o ano novo traga tudo de bom para você e muitos votos para o seu político.";
  const wishHtml = o.name ? `Que o ano novo traga tudo de bom para você e muitos votos para <b>${esc(o.name)}</b>.` : wish;
  const thanks = "O Domínio Político cresceu em 2026 com as ideias de quem joga: o plenário, as secretarias, os ministérios e o orçamento nasceram de sugestões de jogadores. Obrigado por fazer parte disso.";
  const who = o.name ? "em dinheiro do jogo, para o seu personagem" : "em dinheiro do jogo, para o personagem que você criar";
  const use = o.name ? "Use na campanha, na casa, no carro ou no que vier. Quem joga em mais de um mundo recebe em cada um." : "Crie o seu em poucos minutos: o dinheiro já cai na conta dele, para a campanha, a casa, o carro ou o que vier.";
  const keep = "É dinheiro do jogo, sem valor fora dele. Se o seu tempo de jogo acabou, ele fica guardado no personagem para quando você voltar.";
  const subject = "Feliz 2027! Tem um presente seu no Domínio Político";
  const p = `margin:0 0 16px;font-size:15px;line-height:25px;color:#3d434e`;
  const body = `<h1 style="margin:0 0 12px;font-size:26px;line-height:32px;color:#0b1f3a">Feliz 2027!</h1>
<p style="${p}">${wishHtml}</p>
<p style="${p}">${thanks}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 8px;background:#0b1f3a;border-radius:16px">
<tr><td align="center" style="padding:26px 22px 28px;${FONT}">
<div style="font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:#d4a53c">Seu presente</div>
<div style="margin:8px 0 2px;font-size:36px;line-height:42px;font-weight:800;color:#ffffff">${value}</div>
<div style="margin:0 0 12px;font-size:15px;line-height:22px;font-weight:600;color:#f4d58d">${who}</div>
<div style="margin:0 0 20px;font-size:14px;line-height:22px;color:#c7d2e3">${use}</div>
<a href="${link}" style="display:inline-block;padding:14px 28px;border-radius:12px;background:#d4a53c;color:#0b1f3a;font-size:16px;font-weight:700;text-decoration:none">Abrir meu presente</a>
</td></tr>
</table>
<p style="margin:12px 0 22px;font-size:13px;line-height:21px;color:#6b7280;text-align:center">Abra até <b>${until}</b>. ${keep}</p>
<p style="margin:0;font-size:15px;line-height:24px;color:#3d434e">Boas festas,<br><b style="color:#0b1f3a">Saymon</b>, criador do Domínio Político<br><a href="${AUTHOR.instagram}" style="color:#7d5c0e;text-decoration:none">${AUTHOR.handle}</a></p>`;
  const text = `Feliz 2027!

${wish}

${thanks}

SEU PRESENTE: ${value} ${who}.
${use}

Abrir meu presente: ${link}

Abra até ${until}. ${keep}

Boas festas,
Saymon, criador do Domínio Político (${AUTHOR.handle})

--
Você recebeu este e-mail em ${o.email} porque tem uma conta no Domínio Político.
Para não receber mais avisos como este: ${o.leave}`;
  return {
    subject,
    html: frame({ title: subject, preheader: `Um presente em dinheiro do jogo para o seu personagem. É só abrir até ${until}.`, image: { src: `${SITE_URL}/imagens/presente-2027.jpg`, alt: "Feliz 2027! Um presente do Domínio Político" }, body, email: o.email, leave: o.leave }),
    text,
  };
}

/** Para quem já tinha pago a assinatura: a conta ganhou o jogo completo e não paga mais nada (01/01/2027). */
export function fullGameLetter(o: { name: string | null; email: string; leave: string }): Letter {
  const link = `${SITE_URL}/jogo`;
  const invite = `${SITE_URL}/conta#convite`;
  const subject = "O Domínio Político completo agora é seu";
  const why = "O Domínio Político não tem mais mensalidade. Como você já tinha pago, sua conta ganhou o jogo completo: não precisa renovar nem pagar de novo.";
  const back = o.name ? `Seu personagem, ${o.name}, está esperando por você. É só entrar e seguir a carreira.` : "É só entrar, criar um personagem novo e começar a carreira.";
  const backHtml = o.name ? `Seu personagem, <b>${esc(o.name)}</b>, está esperando por você. É só entrar e seguir a carreira.` : back;
  const news = "Se faz tempo que você não joga, tem bastante coisa nova: a noite da eleição ao vivo, a disputa pelo comando do partido, e prefeitos e governadores cuidando das obras e da economia de cada lugar.";
  const friends = "Conhece alguém que ia gostar?";
  const friendsMore = `quem chega por ele joga ${TRIAL_LABEL} de graça, e vocês podem disputar a mesma eleição.`;
  const fine = "O jogo completo vale para esta conta, enquanto o Domínio Político estiver no ar.";
  const p = `margin:0 0 16px;font-size:15px;line-height:25px;color:#3d434e`;
  const body = `<h1 style="margin:0 0 12px;font-size:26px;line-height:32px;color:#0b1f3a">O jogo completo é seu</h1>
<p style="${p}">${why}</p>
<p style="${p}">${backHtml}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 22px;background:#0b1f3a;border-radius:16px">
<tr><td align="center" style="padding:26px 22px 28px;${FONT}">
<div style="font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:#d4a53c">Sua conta</div>
<div style="margin:8px 0 2px;font-size:32px;line-height:38px;font-weight:800;color:#ffffff">Jogo completo</div>
<div style="margin:0 0 20px;font-size:15px;line-height:22px;font-weight:600;color:#f4d58d">não vence mais</div>
<a href="${link}" style="display:inline-block;padding:14px 28px;border-radius:12px;background:#d4a53c;color:#0b1f3a;font-size:16px;font-weight:700;text-decoration:none">Entrar no jogo</a>
</td></tr>
</table>
<p style="${p}">${news}</p>
<p style="${p}">${friends} Mande o <a href="${invite}" style="color:#7d5c0e;font-weight:700">seu link de convite</a>: ${friendsMore}</p>
<p style="margin:0 0 20px;font-size:15px;line-height:24px;color:#3d434e">Obrigado por apoiar o jogo desde o começo,<br><b style="color:#0b1f3a">Saymon</b>, criador do Domínio Político<br><a href="${AUTHOR.instagram}" style="color:#7d5c0e;text-decoration:none">${AUTHOR.handle}</a></p>
<p style="margin:0;font-size:13px;line-height:20px;color:#6b7280">${fine}</p>`;
  const text = `O jogo completo é seu

${why}

${back}

Entrar no jogo: ${link}

${news}

${friends} Mande o seu link de convite (${invite}): ${friendsMore}

Obrigado por apoiar o jogo desde o começo,
Saymon, criador do Domínio Político (${AUTHOR.handle})

${fine}

--
Você recebeu este e-mail em ${o.email} porque tem uma conta no Domínio Político.
Para não receber mais avisos como este: ${o.leave}`;
  return {
    subject,
    html: frame({ title: subject, preheader: "Sem mensalidade e sem vencimento. Você não paga mais nada: é só entrar e jogar.", image: { src: `${SITE_URL}/imagens/jogo-completo.jpg`, alt: "O jogo completo é seu" }, body, email: o.email, leave: o.leave }),
    text,
  };
}

// ---------------------------------------------------------------- fila

interface Queued {
  mailing: string;
  user: string;
  email: string;
  template: string;
  params: { money?: number; endsAt?: string };
  /** nome do personagem em atividade, se houver */
  name: string | null;
}

function letterFor(m: Queued, leave: string): Letter {
  if (m.template === "presente" && m.params.money && m.params.endsAt) return giftLetter({ money: m.params.money, endsAt: m.params.endsAt, name: m.name, email: m.email, leave });
  if (m.template === "jogo-completo") return fullGameLetter({ name: m.name, email: m.email, leave });
  throw new MailError(400, "modelo", `modelo de e-mail desconhecido: ${m.template}`);
}

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/**
 * Manda os próximos e-mails da fila (tarefa de 15 em 15 minutos). Serviço no limite: os que faltam voltam
 * para a fila e a remessa espera. Falha de rede: o e-mail fica separado e sai de novo em 10 minutos, com a
 * mesma chave (o serviço não manda duas vezes). Devolve quantos saíram.
 */
export async function runMailQueue(budgetMs = 20_000): Promise<number> {
  if (!process.env.RESEND_API_KEY) return 0;
  const deadline = Date.now() + budgetMs;
  const db = anon();
  const { data, error } = await db.rpc("mail_take", { p_secret: simSecret(), p_max: BATCH });
  if (error) throw new Error(`mail_take: ${error.message}`);
  const list = (data ?? []) as Queued[];
  if (!list.length) return 0;
  const results: Array<{ mailing: string; user: string; status: "ENVIADO" | "FALHOU" | "PENDENTE"; id?: string | null; error?: string }> = [];
  let quota: string | null = null;
  let hold = 0;
  let sent = 0;
  for (const m of list) {
    const row = { mailing: m.mailing, user: m.user };
    if (hold || Date.now() > deadline) {
      results.push({ ...row, status: "PENDENTE" });
      continue;
    }
    try {
      const code = optoutCode(m.user);
      const mail = letterFor(m, `${SITE_URL}/avisos?c=${code}`);
      const r = await deliver(m.email, mail.subject, mail.html, mail.text, {
        key: `${m.mailing}/${m.user}`,
        headers: { "List-Unsubscribe": `<${SITE_URL}/api/avisos?c=${code}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      });
      quota = r.quota ?? quota;
      results.push({ ...row, status: "ENVIADO", id: r.id });
      sent++;
    } catch (e) {
      const err = e instanceof MailError ? e : null;
      if (err?.status === 429) {
        // limite por segundo: volta na próxima rodada; limite do dia: em 3 horas; do mês: no dia seguinte
        hold = err.code === "rate_limit_exceeded" ? 5 : /month/.test(err.code) ? 24 * 60 : 180;
        results.push({ ...row, status: "PENDENTE", error: err.message });
      } else if (err && err.status >= 400 && err.status < 500) {
        results.push({ ...row, status: "FALHOU", error: err.message });
      }
      // rede ou serviço fora do ar: sem registro, o banco tenta de novo (até 4 vezes)
    }
    await wait(GAP_MS);
  }
  const done = await db.rpc("mail_done", { p_secret: simSecret(), p_results: results, p_quota: quota, p_hold: hold });
  if (done.error) throw new Error(`mail_done: ${done.error.message}`);
  return sent;
}
