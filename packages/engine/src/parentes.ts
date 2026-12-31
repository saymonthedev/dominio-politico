import { endorserPopularity } from "./apoio";
import { diffDays, formatDatePt } from "./calendar";
import { politicosOf } from "./cla";
import { geoName, ufOfGeo } from "./elections";
import { familyOf, familyStateOf, roleLabel } from "./family";
import { genderOf, officeTitle, personWord } from "./gender";
import { UF_CODES } from "./geo";
import { clanOf, relativesOf } from "./kin";
import { OFFICES } from "./ruleset";
import type { Ctx } from "./state";
import { projectList, type ListProjection } from "./story/campaign";
import type { CandidacyRow, ElectionRow, PersonRow, PersonStateRow, RaceRow } from "./types";

/**
 * Campanha dos parentes (sugestões dos jogadores João Vitor e Igor Rodrigues). Quem o jogador lança na
 * política não fica parado: toda semana, da pré-campanha à votação, cada parente faz a própria agenda e
 * ganha nome, voluntários e apoio nos grupos de eleitores. Cresce sozinho, e cresce mais quando o
 * jogador ajuda: apoio declarado, doações e fundo do partido aceleram a agenda, e uma agenda em
 * conjunto leva a popularidade do jogador para a rua. Tudo fica na candidatura (campaign), sem tabela
 * nova; só personagens fictícios da família entram aqui.
 */

const LIVE = ["PRE", "HOMOLOGADA", "SEGUNDO_TURNO"];
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

/** Compromissos da agenda e os grupos de eleitores que eles alcançam. `pre`: cabe na pré-campanha (sem pedir voto). */
const STOPS: Array<{ text: string; segs: string[]; pre?: boolean }> = [
  { text: "caminhada no comércio do centro", segs: ["informais", "trabalhadores_formais"] },
  { text: "porta a porta num conjunto habitacional", segs: ["trabalhadores_formais", "informais"] },
  { text: "carreata no fim de semana", segs: ["informais", "classe_media"] },
  { text: "panfletagem na porta de fábrica", segs: ["trabalhadores_formais"] },
  { text: "roda de conversa com professores", segs: ["classe_media", "jovens_urbanos"], pre: true },
  { text: "encontro com alunos de uma escola técnica", segs: ["jovens_urbanos"], pre: true },
  { text: "café da manhã com aposentados", segs: ["aposentados"], pre: true },
  { text: "visita a uma cooperativa rural", segs: ["agro"], pre: true },
  { text: "reunião com lideranças de igrejas", segs: ["evangelicos"], pre: true },
  { text: "entrevista numa rádio local", segs: ["classe_media", "aposentados"], pre: true },
  { text: "conversa com motoristas e entregadores", segs: ["informais"], pre: true },
  { text: "reunião com comerciantes", segs: ["classe_media"], pre: true },
  { text: "mutirão de voluntários nas redes", segs: ["jovens_urbanos", "classe_media"], pre: true },
];

/** Gente na rua que uma campanha comporta (a mesma medida da força na lista, em elections.ts). */
const streetRoom = (race: RaceRow | undefined) => Math.max(150, (race?.electorate ?? 0) / 1500);

const ufsOf = (c: CandidacyRow): readonly string[] => (c.geo === "BR" ? UF_CODES : [ufOfGeo(c.geo)]);

function grow(st: PersonStateRow, uf: string, v: number): void {
  const now = st.reach[uf] ?? 0;
  st.reach[uf] = Math.round(Math.min(0.98, now + v * (1 - 0.6 * now)) * 10_000) / 10_000;
}

/** A votação que decide a disputa agora. */
const decisiveDay = (c: CandidacyRow, e: ElectionRow) => (c.status === "SEGUNDO_TURNO" ? e.runoff : e.first_round);

/** O jogador da família de quem está na disputa (quem o lançou ou herdou o clã). */
function playerOf(ctx: Ctx, personId: string): PersonRow | undefined {
  return relativesOf(ctx, personId).find((r) => r.kind === "PLAYER" && r.status === "ACTIVE");
}

/** Proximidade (0 a 1) entre o jogador e o parente. */
function bondWith(ctx: Ctx, player: PersonRow | undefined, relativeId: string): number {
  const st = player ? ctx.pstate(player.id) : undefined;
  if (!player || !st) return 0.5;
  const mid = Object.entries(politicosOf(st)).find(([, id]) => id === relativeId)?.[0];
  const m = mid ? familyOf(ctx, player, st).find((x) => x.id === mid) : undefined;
  return (m?.bond ?? 60) / 100;
}

/** Quanto do dinheiro que uma campanha competitiva gasta já entrou no caixa (0 a 1): doações e fundo aceleram a agenda. */
function funding(ctx: Ctx, c: CandidacyRow, race: RaceRow | undefined): number {
  const target = Math.max(1, ctx.s.ruleset.spendingCapPerVoter[c.office_code] * (race?.electorate ?? 0) * 0.3);
  return Math.min(1, c.campaign.budget / target);
}

/** O ritmo da agenda: carisma, proximidade da família, apoio declarado e dinheiro no caixa. */
export function relativeDrive(ctx: Ctx, c: CandidacyRow): { drive: number; backed: boolean; funded: number } {
  const player = playerOf(ctx, c.person_id);
  const backed = !!player && (c.campaign.apoios ?? []).some((a) => a.id === player.id);
  const funded = funding(ctx, c, ctx.t.races.get(c.race_id));
  const charisma = ctx.pstate(c.person_id)?.traits.charisma ?? 0.5;
  const drive = (0.5 + 0.3 * charisma + 0.2 * bondWith(ctx, player, c.person_id)) * (1 + (backed ? 0.6 : 0) + 0.4 * funded);
  return { drive, backed, funded };
}

/** Toda segunda, da pré-campanha à votação: a agenda da semana de cada parente candidato. */
export function weeklyRelatives(ctx: Ctx): void {
  for (const c of ctx.t.candidacies.values()) {
    if (c.is_player || !LIVE.includes(c.status)) continue;
    const e = ctx.t.elections.get(c.election_id);
    if (!e || e.status === "ENCERRADA" || ctx.date < e.calendar.preCampaignStart || ctx.date >= decisiveDay(c, e)) continue;
    if (!clanOf(ctx, c.person_id)) continue;
    const x = ctx.person(c.person_id);
    const st = ctx.pstate(c.person_id);
    if (!x || !st || x.kind !== "FICTIONAL_GENERATED") continue;
    const race = ctx.t.races.get(c.race_id);
    const rng = ctx.rng("agenda-parente", c.id);
    const full = ctx.date >= e.calendar.campaignStart;
    const { drive } = relativeDrive(ctx, c);
    // a sorte da semana: de vez em quando enche o salão, de vez em quando não aparece ninguém
    const roll = rng.float();
    const luck = roll < 0.12 ? 1.7 : roll > 0.92 ? 0.3 : 1;
    const g = drive * luck;
    const stop = rng.pick(STOPS.filter((s) => full || s.pre));
    for (const uf of ufsOf(c)) grow(st, uf, (full ? 0.009 : 0.003) * g * (c.geo === "BR" ? 0.4 : 1));
    c.campaign.volunteers += Math.round(streetRoom(race) * (full ? 0.022 : 0.003) * g);
    const seg = (c.campaign.seg ??= {});
    for (const k of stop.segs) seg[k] = Math.round(Math.min(0.7, (seg[k] ?? 0) + ((full ? 0.045 : 0.01) * g) / Math.sqrt(stop.segs.length)) * 1000) / 1000;
    c.campaign.momentum = Math.max(-1, Math.min(1, c.campaign.momentum + (full ? 0.03 : 0.006) * g - (luck < 1 ? 0.03 : 0)));
    x.reputation = clamp(Math.round((x.reputation + (full ? 0.3 : 0.08) * g) * 10) / 10);
    if (!full) st.party_standing = Math.max(st.party_standing, Math.min(70, Math.round((st.party_standing + g) * 10) / 10));
    c.campaign.agenda = [...(c.campaign.agenda ?? []), { on: ctx.date, text: `${stop.text}${luck > 1 ? ", com casa cheia" : luck < 1 ? ", com pouca gente" : ""}` }].slice(-4);
    ctx.save("person_states", st);
    ctx.save("persons", x);
    ctx.save("candidacies", c);
    // reta final: o jogador recebe um retrato da disputa e do que ainda dá para fazer
    const left = diffDays(e.first_round, ctx.date);
    const player = playerOf(ctx, c.person_id);
    if (player && c.status === "HOMOLOGADA" && left > 14 && left <= 21) ctx.notify(player.id, `Reta final de ${x.name}`, `${standingText(ctx, c)} Ainda dá tempo de ajudar: doe para a campanha, faça uma agenda em conjunto ou declare apoio.`, "/jogo/familia");
  }
}

/** Como está a disputa, numa frase. */
function standingText(ctx: Ctx, c: CandidacyRow): string {
  const party = ctx.t.parties.get(c.party_id)?.acronym ?? "partido";
  if (OFFICES[c.office_code].system === "PROPORCIONAL") {
    const p = projectList(ctx, c);
    if (!p) return "Sem projeção ainda.";
    return `Hoje a projeção é o ${p.position}º lugar na chapa do ${party}, que deve fazer ${p.partySeats} cadeira(s): chance ${p.chance}.`;
  }
  const pct = ctx.t.races.get(c.race_id)?.latest_poll?.[c.id];
  return pct === undefined ? "Ainda sem pesquisa divulgada para a disputa." : `Na última pesquisa, ${pct.toFixed(1).replace(".", ",")}% das intenções de voto.`;
}

/** Candidaturas vivas dos parentes do jogador. */
export function relativeCampaigns(ctx: Ctx, me: PersonRow): CandidacyRow[] {
  const ids = new Set(relativesOf(ctx, me.id).filter((r) => r.kind === "FICTIONAL_GENERATED" && r.status === "ACTIVE").map((r) => r.id));
  if (!ids.size) return [];
  return [...ctx.t.candidacies.values()].filter((c) => ids.has(c.person_id) && LIVE.includes(c.status) && ctx.t.elections.get(c.election_id)?.status !== "ENCERRADA");
}

/** Campanhas de parentes que já podem ir para a rua com o jogador (da pré-campanha à votação). */
function openCampaigns(ctx: Ctx, me: PersonRow): CandidacyRow[] {
  return relativeCampaigns(ctx, me).filter((c) => {
    const e = ctx.t.elections.get(c.election_id)!;
    return ctx.date >= e.calendar.preCampaignStart && ctx.date < decisiveDay(c, e);
  });
}

const labelOf = (ctx: Ctx, c: CandidacyRow) => `${ctx.person(c.person_id)?.name ?? "?"} — ${officeTitle(c.office_code, genderOf(ctx.person(c.person_id)))}${c.geo === "BR" ? "" : ` (${geoName(c.geo, ctx.s)})`} · ${ctx.t.parties.get(c.party_id)?.acronym ?? "sem partido"}`;

export function relativeCampaignOptions(ctx: Ctx, me: PersonRow): Array<{ value: string; label: string }> {
  return openCampaigns(ctx, me).map((c) => ({ value: c.id, label: labelOf(ctx, c) }));
}

/** Por que não dá para fazer campanha com alguém da família agora (null = dá). */
export function jointCampaignBlocked(ctx: Ctx, me: PersonRow): string | null {
  const all = relativeCampaigns(ctx, me);
  if (!all.length) return "Ninguém da sua família está em campanha. Lance alguém na política primeiro.";
  if (openCampaigns(ctx, me).length) return null;
  const next = all.map((c) => ctx.t.elections.get(c.election_id)!.calendar.preCampaignStart).sort()[0];
  return `A pré-campanha começa em ${formatDatePt(next)}.`;
}

/** Agenda em conjunto: o jogador leva a popularidade dele para a campanha do parente (e aparece junto). */
export function campaignWithRelative(ctx: Ctx, me: PersonRow, st: PersonStateRow, candidacyId: string, dr: (key: string) => number): { ok: boolean; message: string } {
  const c = openCampaigns(ctx, me).find((x) => x.id === candidacyId);
  const x = c ? ctx.person(c.person_id) : undefined;
  const xst = c ? ctx.pstate(c.person_id) : undefined;
  if (!c || !x || !xst) return { ok: false, message: "Essa campanha não está na rua agora." };
  const e = ctx.t.elections.get(c.election_id)!;
  const full = ctx.date >= e.calendar.campaignStart;
  const race = ctx.t.races.get(c.race_id);
  const home = c.geo === "BR" ? me.uf : ufOfGeo(c.geo);
  const pop = endorserPopularity(ctx, me, home);
  const f = dr(`agenda-familia:${c.person_id}`);
  const k = (0.4 + 1.2 * pop) * f * (full ? 1 : 0.5);
  const rng = ctx.rng("agenda-conjunta", c.id);
  const stop = rng.pick(STOPS.filter((s) => full || s.pre));
  const before = xst.reach[home] ?? 0;
  grow(xst, home, 0.026 * k);
  c.campaign.volunteers += Math.round(streetRoom(race) * 0.04 * k);
  c.campaign.momentum = Math.min(1, c.campaign.momentum + 0.07 * k);
  const seg = (c.campaign.seg ??= {});
  for (const s of stop.segs) seg[s] = Math.round(Math.min(0.7, (seg[s] ?? 0) + (0.08 * k) / Math.sqrt(stop.segs.length)) * 1000) / 1000;
  c.campaign.agenda = [...(c.campaign.agenda ?? []), { on: ctx.date, text: `${stop.text}, com ${me.name}` }].slice(-4);
  // quem também é candidato(a) aparece junto (a dobradinha), e a família se aproxima
  const mine = [...ctx.t.candidacies.values()].find((k2) => k2.person_id === me.id && LIVE.includes(k2.status) && ctx.t.elections.get(k2.election_id)?.status !== "ENCERRADA");
  if (mine) grow(st, home, 0.004 * f);
  const mid = Object.entries(politicosOf(st)).find(([, id]) => id === x.id)?.[0];
  const member = mid ? familyOf(ctx, me, st).find((m) => m.id === mid) : undefined;
  if (mid && member) familyStateOf(st, me, ctx.date).bonds[mid] = Math.round(clamp(member.bond + 4 * f));
  ctx.save("candidacies", c);
  ctx.save("person_states", xst);
  ctx.save("person_states", st);
  const gain = Math.round(((xst.reach[home] ?? 0) - before) * 1000) / 10;
  return {
    ok: true,
    message: `Você e ${x.name} fizeram ${stop.text}. ${f > 0.7 ? "Muita gente parou para ouvir os dois." : "Rendeu menos que da última vez: espace as agendas."} Mais ${gain.toString().replace(".", ",")}% dos eleitores passaram a conhecer ${x.name.split(" ")[0]}.${mine ? " A sua campanha também apareceu." : ""}`,
  };
}

// ---------------------------------------------------------------------------
// Avisos ao jogador: convenção, início da campanha e resultado
// ---------------------------------------------------------------------------

/** Candidaturas de parentes de jogadores numa eleição, com o jogador e o papel na família. */
function* byPlayer(ctx: Ctx, e: ElectionRow): Generator<{ me: PersonRow; c: CandidacyRow; x: PersonRow; role: string }> {
  for (const c of [...ctx.t.candidacies.values()]) {
    if (c.election_id !== e.id || c.is_player || !clanOf(ctx, c.person_id)) continue;
    const x = ctx.person(c.person_id);
    const me = playerOf(ctx, c.person_id);
    const st = me ? ctx.pstate(me.id) : undefined;
    if (!x || !me || !st) continue;
    const mid = Object.entries(politicosOf(st)).find(([, id]) => id === x.id)?.[0];
    const m = mid ? familyOf(ctx, me, st).find((k) => k.id === mid) : undefined;
    yield { me, c, x, role: m ? roleLabel(m) : "Parente" };
  }
}

/** "deputada estadual (Ceará)": o cargo no gênero de quem disputa. */
const officeAt = (ctx: Ctx, c: CandidacyRow) => `${officeTitle(c.office_code, genderOf(ctx.person(c.person_id))).toLowerCase()}${c.geo === "BR" ? "" : ` (${geoName(c.geo, ctx.s)})`}`;

/** Depois das convenções: quem da família entrou na chapa e quem ficou de fora. */
export function relativesAfterConvention(ctx: Ctx, e: ElectionRow): void {
  for (const { me, c, x } of byPlayer(ctx, e)) {
    const party = ctx.t.parties.get(c.party_id)?.acronym ?? "partido";
    if (c.status === "HOMOLOGADA") ctx.notify(me.id, `${x.name} é ${personWord("candidato(a)", genderOf(x))}!`, `A convenção do ${party} confirmou o nome para ${officeAt(ctx, c)}. A campanha começa em ${formatDatePt(e.calendar.campaignStart)}: na tela Família você acompanha a agenda e ajuda com apoio, doação e agenda em conjunto.`, "/jogo/familia");
    else if ((c.status === "INDEFERIDA" || c.status === "DESISTENTE") && !c.note?.startsWith("Trocou")) ctx.notify(me.id, `${x.name} ficou fora da disputa`, c.note ?? `A convenção do ${party} não confirmou o nome para ${officeAt(ctx, c)}.`, "/jogo/familia");
  }
}

/** Depois da votação: o resultado de cada parente chega ao jogador (e pesa no nome da família). */
export function relativesAfterVote(ctx: Ctx, e: ElectionRow, round: 1 | 2): void {
  for (const { me, c, x, role } of byPlayer(ctx, e)) {
    const race = ctx.t.races.get(c.race_id);
    if (!race?.results.first) continue;
    // no 2º turno, só as disputas que foram para ele
    if (round === 2 && !race.results.runoff) continue;
    if (round === 2 && !race.results.runoff!.candidates.some((r) => r.candidacy_id === c.id)) continue;
    const votes = `${c.votes.toLocaleString("pt-BR")} votos`;
    if (c.status === "SEGUNDO_TURNO") {
      ctx.notify(me.id, `${x.name} está no 2º turno`, `${votes} para ${officeAt(ctx, c)}. A votação final é em ${formatDatePt(e.runoff)}: a agenda em conjunto e as doações continuam valendo.`, "/jogo/familia");
      continue;
    }
    const won = c.status === "ELEITO";
    if (!won && c.status !== "NAO_ELEITO" && c.status !== "SUPLENTE") continue;
    const st = ctx.pstate(me.id);
    if (won && st) {
      st.political_capital = clamp(st.political_capital + 3);
      ctx.save("person_states", st);
      ctx.careerNews(me.id, `${x.name} vence a eleição`, `Da família de ${me.name}, ${x.name} se elege para ${officeAt(ctx, c)} com ${votes}.`);
    }
    ctx.notify(
      me.id,
      won ? `${role === "Parente" ? "A família venceu" : `${role} no poder`}: ${x.name} se elegeu!` : `${x.name} não se elegeu`,
      won
        ? `${votes} para ${officeAt(ctx, c)}. O nome da família cresce (capital político +3), e na próxima eleição dá para lançar de novo, no mesmo cargo ou em outro.`
        : `${votes} para ${officeAt(ctx, c)}.${c.status === "SUPLENTE" ? " Ficou na suplência e assume se uma cadeira do partido vagar." : ""} Na próxima eleição, dá para lançar de novo.`,
      "/jogo/familia",
    );
  }
}

// ---------------------------------------------------------------------------
// Tela Família: o retrato de cada campanha
// ---------------------------------------------------------------------------

export interface RelativeCampaignView {
  cand: CandidacyRow;
  person: PersonRow;
  role: string;
  election: ElectionRow;
  place: string;
  /** apoio declarado pelo jogador */
  backed: boolean;
  /** dinheiro no caixa em relação a uma campanha competitiva (0 a 1) */
  funded: number;
  reach: number;
  projection: ListProjection | null;
  /** última pesquisa (disputas majoritárias) */
  poll: number | null;
  open: boolean;
}

export function relativeCampaignViews(ctx: Ctx, me: PersonRow, st: PersonStateRow): RelativeCampaignView[] {
  const members = familyOf(ctx, me, st);
  const mine = politicosOf(st);
  const open = new Set(openCampaigns(ctx, me).map((c) => c.id));
  return relativeCampaigns(ctx, me).map((cand) => {
    const person = ctx.person(cand.person_id)!;
    const mid = Object.entries(mine).find(([, id]) => id === person.id)?.[0];
    const m = mid ? members.find((x) => x.id === mid) : undefined;
    const { backed, funded } = relativeDrive(ctx, cand);
    return {
      cand,
      person,
      role: m ? roleLabel(m) : "Parente",
      election: ctx.t.elections.get(cand.election_id)!,
      place: cand.geo === "BR" ? "Brasil" : geoName(cand.geo, ctx.s),
      backed,
      funded,
      reach: ctx.pstate(person.id)?.reach[cand.geo === "BR" ? person.uf : ufOfGeo(cand.geo)] ?? 0,
      projection: OFFICES[cand.office_code].system === "PROPORCIONAL" ? projectList(ctx, cand) : null,
      poll: ctx.t.races.get(cand.race_id)?.latest_poll?.[cand.id] ?? null,
      open: open.has(cand.id),
    };
  });
}
