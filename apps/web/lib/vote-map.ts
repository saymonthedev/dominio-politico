import { canonicalGeo, cityHousing, economyOf, geoName, OFFICES, UFS, voteScope, votesByBairro, votesByCity, votesByState, type CandidacyRow, type CityBase, type Ideology, type PartyRow, type RaceRow, type VoteCandidate } from "@dp/engine";
import { housingData } from "./sim";

export interface VoteMapCand {
  id: string;
  name: string;
  party: string;
  color: string;
  votes: number;
  me: boolean;
}

/** [id, nome, votos válidos, votos de cada nome na ordem de cands] */
export type VoteMapPlace = [string, string, number, number[]];

export interface VoteMapData {
  race: string;
  title: string;
  scope: "BR" | "UF" | "CIDADE";
  uf: string | null;
  /** 1º ou 2º turno (majoritária) */
  round: 1 | 2;
  /** proporcional: só interessam os votos do jogador, sem cor de vencedor */
  list: boolean;
  cands: VoteMapCand[];
  places: VoteMapPlace[];
  me: number;
}

interface Who {
  id: string;
  ideology?: Ideology | null;
  municipality?: string | null;
  uf?: string | null;
}

/**
 * Onde saíram os votos de uma disputa encerrada (sugestão do jogador João Vitor): por estado, por cidade
 * ou por bairro. Só vale para eleição disputada no jogo; nas factuais, o resultado por cidade é do TSE e
 * não pode ser estimado.
 */
export async function voteMap(o: { race: RaceRow; cands: CandidacyRow[]; parties: Record<string, PartyRow>; people: Map<string, Who>; cities: Map<string, CityBase>; seed: string; me: string; myUf: string }): Promise<VoteMapData | null> {
  const { race, parties } = o;
  const round = race.results.runoff ?? race.results.first;
  if (!round || !round.valid) return null;
  const rule = OFFICES[race.office_code];
  const list = rule.system === "PROPORCIONAL";
  const rows = list ? round.candidates.filter((c) => c.person_id === o.me) : round.candidates.slice(0, 8);
  if (!rows.length) return null;
  const cands: VoteMapCand[] = rows.map((c) => ({ id: c.candidacy_id, name: c.name, party: parties[c.party_id]?.acronym ?? "", color: parties[c.party_id]?.color ?? "#64748b", votes: c.votes, me: c.person_id === o.me }));
  const input: VoteCandidate[] = rows.map((c) => {
    const x = o.people.get(c.person_id);
    return {
      id: c.candidacy_id,
      votes: c.votes,
      party: parties[c.party_id]?.acronym ?? "",
      home: x?.municipality ?? null,
      uf: x?.uf ?? null,
      bases: o.cands.find((k) => k.id === c.candidacy_id)?.campaign?.redutos,
      economy: economyOf(x?.ideology),
    };
  });
  const others = list ? Math.max(0, round.valid - rows.reduce((s, c) => s + c.votes, 0)) : 0;
  const scope = voteScope(race.office_code);
  const byAcronym = new Map(Object.values(parties).map((p) => [p.acronym, p]));
  const places =
    scope === "BR"
      ? votesByState(o.seed, race.id, UFS, input, (party, uf) => byAcronym.get(party)?.territory?.[uf] ?? 0)
      : scope === "UF"
        ? votesByCity(o.seed, race.id, race.geo, o.cities.values(), input, others)
        : votesByBairro(o.seed, race.id, cityHousing({ housing: await housingData() }, canonicalGeo(race.geo)), input, others);
  if (!places.length) return null;
  return {
    race: race.id,
    title: `${rule.name}${race.geo === "BR" ? "" : ` · ${geoName(race.geo, { cities: o.cities })}`}`,
    scope,
    uf: scope === "UF" ? race.geo : null,
    round: race.results.runoff ? 2 : 1,
    list,
    cands,
    places: places.map((p) => [p.id, p.name, p.valid, p.votes.slice(0, cands.length)]),
    me: cands.findIndex((c) => c.me),
  };
}
