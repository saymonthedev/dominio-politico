import { bestScenario, geoName, OFFICES, type CityBase, type ScenarioPoll, type ScenarioResult } from "@dp/engine";
import { fmtDate } from "@/lib/format";
import { Pill } from "./Page";

const pct = (v: number) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

function Card({ r, best, cities }: { r: ScenarioResult; best: boolean; cities: Map<string, CityBase> }) {
  const at = r.rows.findIndex((x) => x.me);
  const mine = r.rows[at];
  const top = r.rows.filter((x, i) => i < 5 || x.me);
  const max = Math.max(1, ...r.rows.map((x) => x.pct));
  const rival = r.rows.find((x) => !x.me);
  const gap = mine && rival ? mine.pct - rival.pct : 0;
  return (
    <li className={`cen${best ? " is-best" : ""}`}>
      <div className="cen__top">
        <div>
          <b>{OFFICES[r.office].name}</b>
          <small>
            {r.geo === "BR" ? "Brasil" : geoName(r.geo, { cities })} · {r.year}
          </small>
        </div>
        {best && <Pill tone="gold">melhor cenário</Pill>}
      </div>
      <p className="cen__me">
        <strong className="mono">{pct(mine?.pct ?? 0)}</strong>
        <span>
          {at + 1}º lugar{rival ? (gap >= 0 ? `, ${pct(gap)} à frente de ${rival.name}` : `, ${pct(-gap)} atrás de ${rival.name}`) : ""}
        </span>
      </p>
      <ul className="cen__rows">
        {top.map((x) => (
          <li key={x.id} className={x.me ? "is-me" : ""}>
            <span>
              {x.name} <small>{x.party}{x.live && !x.me ? " · na disputa" : ""}</small>
            </span>
            <b className="mono">{pct(x.pct)}</b>
            <i>
              <em style={{ width: `${(x.pct / max) * 100}%` }} />
            </i>
          </li>
        ))}
      </ul>
      {r.note && <p className="cen__note">{r.note}</p>}
    </li>
  );
}

/** Pesquisas de cenário (sugestão do jogador Daniel Correa): o nome do jogador testado para cada cargo, lado a lado. */
export function ScenarioPolls({ polls, cities }: { polls: ScenarioPoll[]; cities: Map<string, CityBase> }) {
  const [last, ...older] = polls;
  if (!last) return null;
  const best = bestScenario(last.results);
  return (
    <>
      <p className="muted small" style={{ marginTop: 0 }}>
        {last.institute}, {fmtDate(last.on)} · {last.sample.toLocaleString("pt-BR")} entrevistas · margem ±{pct(last.margin)} · indecisos {last.undecided}%
      </p>
      <ul className="cens">
        {last.results.map((r) => (
          <Card key={r.office} r={r} best={best?.office === r.office} cities={cities} />
        ))}
      </ul>
      {older.length > 0 && (
        <details className="pr-fold">
          <summary>Pesquisas anteriores</summary>
          <ul className="cen__old">
            {older.map((p, i) => (
              <li key={p.on + i}>
                <time dateTime={p.on}>{fmtDate(p.on)}</time>{" "}
                {p.results
                  .map((r) => {
                    const at = r.rows.findIndex((x) => x.me);
                    return `${OFFICES[r.office].name}: ${pct(r.rows[at]?.pct ?? 0)} (${at + 1}º)`;
                  })
                  .join(" · ")}
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="muted small">Os nomes testados são os mais fortes de cada partido hoje. Até a convenção, a disputa pode mudar.</p>
    </>
  );
}
