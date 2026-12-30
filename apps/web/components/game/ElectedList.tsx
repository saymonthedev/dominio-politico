import { OFFICES, type PartyRow, type RaceRow } from "@dp/engine";
import { PartyChip } from "../ui";
import { fmtNum, fmtPct } from "@/lib/format";
import { Pill } from "./Page";

/**
 * Eleitos e suplentes de uma disputa proporcional (sugestão do jogador Khyu Araújo): todos os
 * eleitos, do mais votado ao menos, e os primeiros da fila. Quando uma cadeira vaga, assume o
 * primeiro suplente do partido.
 */
export function ElectedList({ race, parties, year, me }: { race: RaceRow; parties: Record<string, PartyRow | undefined>; year: number; me?: string }) {
  if (OFFICES[race.office_code].system === "MAJORITARIO") return null;
  const all = race.results.first?.candidates ?? [];
  const elected = new Set(race.results.elected ?? []);
  const won = all.filter((c) => !c.sub && elected.has(c.person_id));
  const subs = all.filter((c) => c.sub);
  if (!won.length || (!subs.length && won.length <= 8)) return null;
  const row = (c: (typeof all)[number], i: number) => (
    <li key={c.candidacy_id} className={me && c.person_id === me ? "is-me" : ""}>
      <span className="mono">{i + 1}º</span>
      <div>
        {c.person_id ? <a href={`/jogo/${year}/pessoa/${c.person_id}`}>{c.name}</a> : <b>{c.name}</b>} <PartyChip party={parties[c.party_id]} /> {me && c.person_id === me && <Pill tone="gold">você</Pill>}
      </div>
      <span className="mono">{fmtNum(c.votes)}</span>
      <small className="mono">{fmtPct(c.share, 2)}</small>
    </li>
  );
  return (
    <details className="pr-fold elist">
      <summary>{subs.length ? `Ver os ${won.length} eleitos e ${subs.length} suplentes` : `Ver os ${won.length} mais votados`}</summary>
      <div className="elist__cols">
        <section>
          <h3>Eleitos</h3>
          <ol>{won.map(row)}</ol>
        </section>
        {subs.length > 0 && (
          <section>
            <h3>Suplentes</h3>
            <ol>{subs.map(row)}</ol>
            <p className="muted small">Quando uma cadeira fica vaga, assume o suplente mais votado do mesmo partido, não o primeiro desta lista.</p>
          </section>
        )}
      </div>
    </details>
  );
}
