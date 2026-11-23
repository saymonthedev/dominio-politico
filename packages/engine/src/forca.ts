import type { WorldState } from "./state";
import type { MandateRow } from "./types";

/**
 * Força dos partidos num estado (sugestão do jogador João Vitor, 23/11): governo, senadores,
 * deputados federais e estaduais eleitos pelo estado, prefeituras e vereadores. Os eleitos vêm dos
 * mandatos do mundo (em exercício; enquanto o mundo ainda não tem os em exercício de um cargo, os
 * que vão tomar posse). Prefeituras e câmaras que o mundo não acompanha vêm do ponto de partida.
 */
export interface StateStrength {
  governor: number;
  senators: number;
  federal: number;
  stateDeps: number;
  mayors: number;
  councilors: number;
  /** índice para ordenar (o governo pesa mais que uma vereança) */
  score: number;
}

const empty = (): StateStrength => ({ governor: 0, senators: 0, federal: 0, stateDeps: 0, mayors: 0, councilors: 0, score: 0 });

type Office = "GOVERNADOR" | "SENADOR" | "DEP_FEDERAL" | "DEP_ESTADUAL";
const FIELD: Record<Office, keyof StateStrength> = { GOVERNADOR: "governor", SENADOR: "senators", DEP_FEDERAL: "federal", DEP_ESTADUAL: "stateDeps" };

export function partyStrengthIn(s: Pick<WorldState, "t" | "cities">, uf: string): Map<string, StateStrength> {
  const out = new Map<string, StateStrength>();
  const of = (partyId: string | null | undefined) => {
    if (!partyId) return null;
    let x = out.get(partyId);
    if (!x) out.set(partyId, (x = empty()));
    return x;
  };
  const partyOfPerson = (id: string) => s.t.persons.get(id)?.party_id ?? null;
  const byAcronym = new Map([...s.t.parties.values()].map((p) => [p.acronym.toUpperCase(), p.id]));

  // eleitos pelo estado: em exercício; sem nenhum em exercício no cargo, os que vão tomar posse
  const state = [...s.t.mandates.values()].filter((m) => m.geo === uf && m.office_code in FIELD);
  for (const office of Object.keys(FIELD) as Office[]) {
    const list = state.filter((m) => m.office_code === office);
    const active = list.filter((m) => m.status === "ATIVO");
    for (const m of active.length ? active : list.filter((x) => x.status === "FUTURO")) {
      const x = of(partyOfPerson(m.person_id));
      if (x) (x[FIELD[office]] as number) += 1;
    }
  }

  // prefeituras e câmaras: o que o mundo acompanha (mandatos) e, no resto, o ponto de partida
  const byCity = new Map<string, MandateRow[]>();
  for (const m of s.t.mandates.values()) {
    if (m.status !== "ATIVO" || (m.office_code !== "PREFEITO" && m.office_code !== "VEREADOR")) continue;
    const list = byCity.get(m.geo) ?? [];
    list.push(m);
    byCity.set(m.geo, list);
  }
  for (const city of s.cities?.values() ?? []) {
    if (city.uf !== uf) continue;
    const tracked = byCity.get(city.id) ?? [];
    const mayor = tracked.find((m) => m.office_code === "PREFEITO");
    if (mayor) {
      const x = of(partyOfPerson(mayor.person_id));
      if (x) x.mayors += 1;
    } else if (city.mayor?.party) {
      const x = of(byAcronym.get(city.mayor.party.toUpperCase()));
      if (x) x.mayors += 1;
    }
    const council = tracked.filter((m) => m.office_code === "VEREADOR");
    if (council.length) {
      for (const m of council) {
        const x = of(partyOfPerson(m.person_id));
        if (x) x.councilors += 1;
      }
    } else {
      for (const [acr, n] of Object.entries(city.council ?? {})) {
        const x = of(byAcronym.get(acr.toUpperCase()));
        if (x) x.councilors += n;
      }
    }
  }
  for (const x of out.values()) x.score = x.governor * 40 + x.senators * 12 + x.federal * 5 + x.stateDeps * 2 + x.mayors * 1.5 + x.councilors * 0.1;
  return out;
}

/** "1 governo · 2 senadores · 5 dep. federais..." (só o que não é zero). */
export function strengthLabel(x: StateStrength | undefined): string {
  if (!x) return "";
  const parts: string[] = [];
  const add = (n: number, one: string, many: string) => n > 0 && parts.push(`${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`);
  if (x.governor) parts.push("governo do estado");
  add(x.senators, "senador(a)", "senadores");
  add(x.federal, "dep. federal", "dep. federais");
  add(x.stateDeps, "dep. estadual", "dep. estaduais");
  add(x.mayors, "prefeitura", "prefeituras");
  add(x.councilors, "vereador(a)", "vereadores");
  return parts.join(" · ");
}

export interface CityChoice {
  value: string;
  label: string;
}

/**
 * Cidades para escolher numa ação: as maiores do estado (com a do jogador sempre na lista) e, se
 * pedido, as capitais dos outros estados. Lista curta: o Brasil tem 5.570 municípios.
 */
export function cityChoices(s: Pick<WorldState, "cities">, uf: string, opts: { include?: string; capitals?: boolean; limit?: number } = {}): CityChoice[] {
  const all = [...(s.cities?.values() ?? [])];
  // a cidade do jogador sempre em primeiro; depois as maiores do estado
  const mine = all
    .filter((c) => c.uf === uf && c.id !== opts.include)
    .sort((a, b) => b.electorate - a.electorate)
    .slice(0, opts.limit ?? 40);
  const own = opts.include ? s.cities?.get(opts.include) : undefined;
  if (own) mine.unshift(own);
  const out: CityChoice[] = mine.map((c) => ({ value: c.id, label: `${c.name}${c.capital ? " (capital)" : ""}${c.id === opts.include ? " · sua cidade" : ""}` }));
  if (opts.capitals) {
    for (const c of all.filter((x) => x.capital && x.uf !== uf).sort((a, b) => a.uf.localeCompare(b.uf))) out.push({ value: c.id, label: `${c.name} (${c.uf})` });
  }
  return out;
}
