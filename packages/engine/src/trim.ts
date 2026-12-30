import { addDays } from "./calendar";
import type { WorldState } from "./state";

/** Data ISO `years` anos antes (29/2 vira 28/2, como no banco). */
function yearsBefore(d: string, years: number): string {
  const md = d.slice(5, 10) === "02-29" ? "02-28" : d.slice(5, 10);
  return `${String(Number(d.slice(0, 4)) - years).padStart(4, "0")}-${md}`;
}

/**
 * As mesmas regras da carga completa do banco (sim_world_part, migração 0041) para o que fica na
 * memória: quem mantém o mundo por atualizações incrementais termina com o mesmo estado de quem
 * acabou de carregá-lo inteiro (e a memória não cresce com o tempo). O que sai daqui some para o
 * motor: uma regra que precisa de uma linha encerrada precisa que ela fique nas duas listas.
 */
export function trimToLoad(state: WorldState): void {
  const t = state.t;
  const keep = <V>(m: Map<string, V>, ok: (v: V) => boolean) => {
    for (const [id, v] of m) if (!ok(v)) m.delete(id);
  };
  keep(t.persons, (p) => p.status === "ACTIVE" || p.kind === "PLAYER");
  keep(t.person_states, (s) => t.persons.has(s.id));
  keep(t.memberships, (m) => m.status === "ATIVA");
  keep(t.affiliation_requests, (r) => r.status === "PENDENTE");
  const open = new Set<string>();
  for (const e of t.elections.values()) if (e.status !== "ENCERRADA") open.add(e.id);
  keep(t.races, (r) => open.has(r.election_id));
  keep(t.candidacies, (c) => open.has(c.election_id));
  keep(t.debates, (d) => d.status === "AGENDADO" || d.status === "AO_VIVO");
  const mandFloor = yearsBefore(state.world.game_date, 9);
  keep(t.mandates, (m) => m.status === "ATIVO" || m.status === "FUTURO" || (!!m.end_on && m.end_on > mandFloor));
  keep(t.bills, (b) => b.status === "TRAMITANDO");
  keep(t.policies, (p) => p.status === "EM_ANDAMENTO" || p.status === "ATRASADA");
  keep(t.rumors, (r) => r.status === "ATIVO");
  const actFloor = yearsBefore(state.world.game_date, 6);
  keep(t.illicit_acts, (a) => !a.discovered || a.created_on > actFloor);
  // condenação recente fica: é dela que saem o recurso (até 30 dias) e o julgamento na 2ª instância
  const caseFloor = addDays(state.world.game_date, -30);
  keep(t.investigations, (i) => i.outcome == null || (i.outcome === "CONDENADO" && i.next_step_on > caseFloor));
}
