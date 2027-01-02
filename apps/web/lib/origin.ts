/**
 * De onde vem cada conta nova (01/01/2027). Na primeira visita, o navegador guarda só o nome do site ou
 * aplicativo que trouxe a pessoa ("google.com", "instagram.com") ou o que o link diz em utm_source; o
 * cadastro grava esse nome na conta e o apaga do navegador. Nunca o endereço da página de onde ela
 * veio, e nada vai para terceiros (está na Política de Privacidade).
 *
 * Leitura, sempre em totais (contas de antes não têm a anotação e ficam de fora):
 *
 *   select case when u.raw_user_meta_data ? 'convite' then 'convite de amigo'
 *               else u.raw_user_meta_data->>'origem' end as origem,
 *          count(*) as contas_novas,
 *          count(*) filter (where exists (
 *            select 1 from private.payments p where p.user_id = u.id and p.status = 'approved')) as pagantes
 *     from auth.users u
 *    where u.raw_user_meta_data ? 'origem'
 *    group by 1 order by 2 desc, 1;
 */

/** Cookie que guarda a origem enquanto a pessoa ainda não criou a conta. */
export const ORIGIN_COOKIE = "dp_origem";
/** Digitou o endereço, ou veio de um lugar que não se identifica. */
export const DIRECT = "direto";

const VALID = /^[a-z0-9][a-z0-9.-]{1,39}$/;

/** Como os links costumam chamar cada lugar em utm_source. */
const NAMES: Record<string, string> = {
  chatgpt: "chatgpt.com",
  openai: "chatgpt.com",
  google: "google.com",
  bing: "bing.com",
  instagram: "instagram.com",
  insta: "instagram.com",
  ig: "instagram.com",
  tiktok: "tiktok.com",
  tt: "tiktok.com",
  facebook: "facebook.com",
  fb: "facebook.com",
  whatsapp: "whatsapp.com",
  zap: "whatsapp.com",
  wa: "whatsapp.com",
  youtube: "youtube.com",
  yt: "youtube.com",
  twitter: "x.com",
  x: "x.com",
  threads: "threads.com",
  telegram: "telegram.org",
  discord: "discord.com",
  reddit: "reddit.com",
  linkedin: "linkedin.com",
  email: "e-mail",
  "e-mail": "e-mail",
};

/** Endereços diferentes do mesmo lugar: encurtador, versão do celular, buscador de cada país. */
const SAME: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(mail\.google|outlook\.(live|office|office365)|mail\.yahoo|[a-z]+\.mail\.yahoo|mail\.proton)\.[a-z.]+$/, "e-mail"],
  [/^google\.[a-z]{2,3}(\.[a-z]{2})?$/, "google.com"],
  [/(^|\.)(chatgpt|openai)\.com$/, "chatgpt.com"],
  [/(^|\.)instagram\.com$/, "instagram.com"],
  [/(^|\.)(facebook|messenger|fb)\.(com|me)$/, "facebook.com"],
  [/(^|\.)tiktok\.com$/, "tiktok.com"],
  [/(^|\.)(whatsapp\.(com|net)|wa\.me)$/, "whatsapp.com"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube.com"],
  [/(^|\.)(twitter\.com|x\.com|t\.co)$/, "x.com"],
  [/(^|\.)threads\.(net|com)$/, "threads.com"],
  [/(^|\.)(telegram\.(org|me)|t\.me)$/, "telegram.org"],
  [/(^|\.)(discord|discordapp)\.com$/, "discord.com"],
  [/(^|\.)reddit\.com$/, "reddit.com"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, "linkedin.com"],
  [/(^|\.)bing\.com$/, "bing.com"],
  [/(^|\.)yahoo\.com$/, "yahoo.com"],
  [/(^|\.)perplexity\.ai$/, "perplexity.ai"],
];

/** Aplicativos do Android que abrem o link com o próprio nome (android-app://…). */
const APPS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^com\.google\.android\.gm$/, "e-mail"],
  [/googlequicksearchbox/, "google.com"],
  [/openai/, "chatgpt.com"],
  [/instagram/, "instagram.com"],
  [/musically|\.trill$|tiktok/, "tiktok.com"],
  [/whatsapp/, "whatsapp.com"],
  [/facebook/, "facebook.com"],
  [/youtube/, "youtube.com"],
  [/twitter/, "x.com"],
  [/telegram/, "telegram.org"],
  [/discord/, "discord.com"],
  [/reddit/, "reddit.com"],
  [/linkedin/, "linkedin.com"],
];

/** Navegador de dentro do aplicativo: quase nunca diz de que site veio, mas diz de que aplicativo é. */
const INSIDE: ReadonlyArray<readonly [RegExp, string]> = [
  [/Barcelona/, "threads.com"],
  [/Instagram/, "instagram.com"],
  [/musical_ly|BytedanceWebview|TikTok|\btrill\b/i, "tiktok.com"],
  [/FBAN|FBAV|FB_IAB/, "facebook.com"],
  [/Twitter for/, "x.com"],
  [/LinkedInApp/, "linkedin.com"],
  [/\bKwai\b/i, "kwai.com"],
  [/\bGSA\//, "google.com"],
];

const match = (list: ReadonlyArray<readonly [RegExp, string]>, v: string): string | null => list.find(([re]) => re.test(v))?.[1] ?? null;

/** O nome do lugar, a partir do endereço do site: "l.instagram.com" e "www.instagram.com" são o mesmo. */
function place(host: string): string | null {
  const h = host.toLowerCase().replace(/^(www|m|l|lm|mobile|amp)\./, "");
  const name = match(SAME, h) ?? h;
  return VALID.test(name) ? name : null;
}

function fromLink(utm: string | null | undefined): string | null {
  const v = (utm ?? "").trim().toLowerCase();
  // com arroba pode ser o e-mail de alguém: não guarda
  if (!v || v.includes("@")) return null;
  if (NAMES[v]) return NAMES[v];
  const plain = v.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return place(plain.replace(/[^a-z0-9.-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 40));
}

function fromReferrer(referrer: string, ownHost: string): string | null {
  if (!referrer) return null;
  try {
    const u = new URL(referrer);
    if (u.protocol === "android-app:") {
      const app = (u.hostname || u.pathname.replace(/^\/+/, "").split("/")[0]).toLowerCase();
      return match(APPS, app) ?? (VALID.test(app) ? app : null);
    }
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const own = (h: string) => h.replace(/^www\./, "");
    // de uma página do próprio jogo para outra não é origem
    if (own(u.hostname) === own(ownHost) || /^dominio-politico[a-z0-9-]*\.vercel\.app$|^dominio-politico\.com\.br$/.test(own(u.hostname))) return null;
    return place(u.hostname);
  } catch {
    return null;
  }
}

/** De onde a visita veio: o que o link diz, o site anterior ou o aplicativo; nulo quando não dá para saber. */
export function originOf(visit: { referrer: string; utm?: string | null; agent: string; host: string }): string | null {
  return fromLink(visit.utm) ?? fromReferrer(visit.referrer, visit.host) ?? match(INSIDE, visit.agent);
}

/** O que vai para a conta: o nome guardado no navegador, se for um nome de verdade, ou "direto". */
export const savedOrigin = (v: string | null | undefined): string => (v && VALID.test(v) ? v : DIRECT);
