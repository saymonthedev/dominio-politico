import { cityNow } from "../../cities";
import { canonicalGeo, UF_BY_CODE } from "../../geo";
import { homeCityOf } from "../../housing";
import { isPresident, partyPostOf, postRank } from "../../partypost";
import { rngFor } from "../../rng";
import { OFFICES } from "../../ruleset";
import type { PartyRow, PersonRow } from "../../types";
import type { StoryCtx } from "../context";
import { brl } from "../def";
import { canAct, cityLabel, cityOf, findFigure, neighborhood, partyLeader, rel, spawnFigure } from "../world";

export { brl };

/** Pessoa amarrada ao evento (só fictícios agem nas histórias). */
export function actor(c: StoryCtx, id: string | number | undefined): PersonRow | undefined {
  const p = id ? c.ctx.person(String(id)) : undefined;
  return canAct(p) ? p : undefined;
}

export function partyOf(c: StoryCtx, id: string | number | undefined): PartyRow | undefined {
  return id ? c.ctx.t.parties.get(String(id)) : undefined;
}

/**
 * Bairro estável para o personagem e um assunto: um bairro real da cidade (IBGE), escolhido
 * com peso pela população; sem os dados (testes), um nome inventado.
 */
export function bairro(c: StoryCtx, key: string): string {
  const rng = rngFor(c.ctx.world.seed, "bairro", 0, `${c.p.id}:${key}`);
  const ch = c.ctx.s.housing?.get(homeCityOf(c.p));
  if (ch?.bairros.length) return rng.weighted(ch.bairros, (b) => Math.sqrt(b.pop) + 1).name;
  return neighborhood(rng);
}

/** O bairro onde o personagem mora (o da casa de verdade, quando já existe). */
export function home(c: StoryCtx): string {
  const h = c.s.home;
  return h && h.kind !== "RUA" && h.bairro ? h.bairro : bairro(c, "casa");
}

export function city(c: StoryCtx): string {
  return cityLabel(c.ctx, c.p);
}

const WEEKDAY = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** "sábado, 14/03" */
export function dayLabel(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return `${WEEKDAY[d.getUTCDay()]}, ${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function first(p: PersonRow | undefined): string {
  return p ? p.name.split(" ")[0] : "alguém";
}

/** "Fulano (papel)" ou só o nome. */
export function named(p: PersonRow | undefined): string {
  if (!p) return "alguém";
  return p.role_label ? `${p.name}, ${p.role_label},` : p.name;
}

export function officeLabel(p: PersonRow): string | null {
  return p.office_code ? OFFICES[p.office_code].name.toLowerCase() : null;
}

/** Partidos ativos com presença na UF, dos mais afins ao personagem para os menos. */
export function partiesNear(c: StoryCtx, opts: { exclude?: string | null; min?: number } = {}): PartyRow[] {
  return [...c.ctx.t.parties.values()]
    .filter((x) => x.status === "ATIVO" && x.id !== opts.exclude && !x.founder_id && (x.territory[c.p.uf] ?? 0) > (opts.min ?? 0.01))
    .sort((a, b) => c.affinity(b) - c.affinity(a) || (b.territory[c.p.uf] ?? 0) - (a.territory[c.p.uf] ?? 0));
}

/**
 * Político fictício da cidade (de preferência com o cargo pedido); se não
 * houver, a liderança local de um partido com presença no estado.
 */
export function localPolitician(c: StoryCtx, opts: { office?: string; partyId?: string | null; exclude?: string[] } = {}): PersonRow | undefined {
  const cityId = cityOf(c.p);
  const pool = [...c.ctx.t.persons.values()].filter(
    (x) => canAct(x) && x.uf === c.p.uf && !!x.party_id && !(opts.exclude ?? []).includes(x.id) && (!opts.partyId || x.party_id === opts.partyId),
  );
  const inCity = pool.filter((x) => canonicalGeo(x.municipality) === cityId);
  const withOffice = inCity.filter((x) => (opts.office ? x.office_code === opts.office : !!x.office_code));
  const list = withOffice.length ? withOffice : inCity;
  if (list.length) return c.rng.pick(list.sort((a, b) => a.id.localeCompare(b.id)));
  const party = opts.partyId ? c.ctx.t.parties.get(opts.partyId) : partiesNear(c)[0];
  if (!party) return undefined;
  return partyLeader(c.ctx, c.p, party);
}

/**
 * O(a) prefeito(a) da cidade do personagem, o mesmo do mapa. Antes as histórias pegavam qualquer
 * político da cidade quando ninguém tinha o cargo na memória e o chamavam de prefeito(a), e o nome
 * não batia com o eleito (relato do jogador Gabriel do Valle). Agora: a pessoa eleita no jogo, se
 * estiver em atividade; nas cidades com resultado calculado (só nome e partido), uma figura
 * fictícia com esse nome e partido, a mesma até a próxima eleição. Prefeito(a) real e eleito(a) que
 * saiu da vida pública não entram nas histórias: o acontecimento segue sem prefeito(a) com nome.
 */
export function cityMayor(c: StoryCtx): PersonRow | undefined {
  const city = cityOf(c.p);
  const now = cityNow(c.ctx.s, city);
  const m = now?.mayor;
  if (!now || !m) return undefined;
  if (m.personId) {
    const p = c.ctx.t.persons.get(m.personId);
    return canAct(p) ? p : undefined;
  }
  if (!m.simulated) return undefined;
  const ref = `story:prefeito:${city}:${m.electedIn}`;
  const known = [...c.ctx.t.persons.values()].find((x) => x.external_ref === ref);
  if (known) return canAct(known) ? known : undefined;
  return spawnFigure(c.ctx, { ref, roleLabel: `prefeito(a) de ${now.name}`, uf: c.p.uf, municipality: city, partyId: m.partyId, name: m.name, age: [38, 66], reputation: 50 });
}

/** Liderança comunitária recorrente de um bairro (a mesma pessoa volta nas histórias). */
export function communityLeader(c: StoryCtx, hood: string): PersonRow {
  return findFigure(c.ctx, c.p, `lideranca:${hood}`, `presidente da associação de moradores do ${hood}`, { age: [40, 68], reputation: 52 });
}

/** Relação do personagem com alguém. */
export function relWith(c: StoryCtx, id: string | number | undefined): number {
  return id ? rel(c.ctx, c.p.id, String(id)) : 0;
}

/** Contato fictício do personagem com relação mínima (o mais próximo). */
export function bestContact(c: StoryCtx, min = 25, filter: (p: PersonRow) => boolean = () => true): PersonRow | undefined {
  let best: PersonRow | undefined;
  let score = min - 1;
  for (const r of c.ctx.t.relationships.values()) {
    if (r.a_id !== c.p.id || r.score <= score) continue;
    const other = c.ctx.person(r.b_id);
    if (!canAct(other) || !filter(other)) continue;
    best = other;
    score = r.score;
  }
  return best;
}

/** Posição do personagem na direção do partido: 0 sem cargo, 1 secretaria, 2 presidência municipal, 3 estadual, 4 nacional. */
export function postRankOf(c: StoryCtx): number {
  return postRank(partyPostOf(c.ctx.s, c.p, c.st)?.level);
}

/** O diretório que o personagem preside, com as palavras certas para cada nível (null para quem não preside). */
export function directory(c: StoryCtx): { rank: number; adj: string; place: string; people: string; court: string; above: string | null } | null {
  const level = partyPostOf(c.ctx.s, c.p, c.st)?.level;
  if (!isPresident(level)) return null;
  const state = UF_BY_CODE[c.p.uf]?.name ?? c.p.uf;
  if (level === "PRES_NACIONAL") return { rank: 4, adj: "nacional", place: "no Brasil", people: "presidentes de diretórios estaduais", court: "TSE", above: null };
  if (level === "PRES_ESTADUAL") return { rank: 3, adj: "estadual", place: `em ${state}`, people: "presidentes de diretórios municipais", court: "TRE", above: "a executiva nacional" };
  return { rank: 2, adj: "municipal", place: `em ${city(c)}`, people: "coordenadores de bairro", court: "TRE", above: "a executiva estadual" };
}

/** Primeira letra maiúscula. */
export function cap(s: string): string {
  return s ? s[0].toLocaleUpperCase("pt-BR") + s.slice(1) : s;
}

/** Texto curto de um valor com sinal ("+3,2" / "−1,5"). */
export function signed(v: number, d = 1): string {
  const s = Math.abs(v).toFixed(d).replace(".", ",");
  return v >= 0 ? `+${s}` : `−${s}`;
}

export function pct(v: number): string {
  return `${v.toFixed(1).replace(".", ",")}%`;
}

/** Junta frases sem pontuação dobrada. */
export function join(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
