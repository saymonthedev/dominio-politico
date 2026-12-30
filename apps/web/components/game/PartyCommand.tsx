import { OFFICES, type OfficeCode, type PersonRow, type SlateEntry, type SupportView } from "@dp/engine";
import { PersonAvatar } from "../PersonAvatar";
import { fmtDate } from "@/lib/format";
import { Empty, MeterRow, Panel, Pill } from "./Page";

const tone = (v: number): "ok" | "bad" | undefined => (v >= 58 ? "ok" : v < 42 ? "bad" : undefined);
const RISK = { baixo: "ok", "médio": "warn", alto: "bad" } as const;
const STATUS: Record<SlateEntry["status"], { label: string; tone: "ok" | "bad" | "gold" | "sim" }> = {
  INDICADO: { label: "indicado(a)", tone: "sim" },
  PRE: { label: "pré-candidatura", tone: "gold" },
  HOMOLOGADA: { label: "na chapa", tone: "ok" },
  BARRADO: { label: "não pode concorrer", tone: "bad" },
};

/**
 * Apoio dentro do partido (sugestão do jogador Khyu Araújo): o total, os quatro grupos, os estados,
 * o que ele decide e o que mexeu nos últimos meses.
 */
export function InternalSupportPanel({ v, party }: { v: SupportView; party: string }) {
  const diff = v.before === null ? 0 : Math.round(v.total) - Math.round(v.before);
  const national = v.states.length > 1;
  return (
    <Panel title="Apoio interno" icon="users" aside={<Pill tone={v.tone}>{v.label}</Pill>}>
      <div className="isup">
        <div className={`isup__total isup__total--${v.tone}`}>
          <b className="mono">{Math.round(v.total)}%</b>
          <span>do {party} com você</span>
          {diff !== 0 && (
            <small className={diff > 0 ? "up" : "down"}>
              {diff > 0 ? "+" : "−"}
              {Math.abs(diff)} no mês
            </small>
          )}
        </div>
        <div className="isup__groups">
          {v.groups.map((g) => (
            <MeterRow key={g.id} label={g.label} value={g.value} tone={tone(g.value)} unit="%" />
          ))}
        </div>
      </div>

      <ul className="isup__what">
        <li>
          <span>Votação no plenário</span>
          <b>{v.obedience}% da bancada segue a sua orientação</b>
        </li>
        <li>
          <span>Saída de gente com mandato</span>
          <Pill tone={RISK[v.leaving]}>risco {v.leaving}</Pill>
        </li>
        {v.risk && (
          <li>
            <span>Oposição tentar derrubar a presidência</span>
            <Pill tone={RISK[v.risk]}>risco {v.risk}</Pill>
          </li>
        )}
        {v.risk && (
          <li>
            <span>Convenções</span>
            <b>quanto maior o apoio, mais fácil confirmar os nomes que você indica</b>
          </li>
        )}
      </ul>

      {national && (
        <>
          <h3 className="isup__h">Apoio em cada estado</h3>
          <ul className="isup__ufs">
            {v.states.map((s) => (
              <li key={s.uf} className={tone(s.value) ? `is-${tone(s.value)}` : ""} title={`${s.name}: com mandato ${Math.round(s.groups[0])}%, sem mandato ${Math.round(s.groups[1])}%, militância ${Math.round(s.groups[2])}%, juventude ${Math.round(s.groups[3])}%`}>
                <span>{s.uf}</span>
                <b className="mono">{Math.round(s.value)}</b>
                <i style={{ width: `${Math.max(4, s.value)}%` }} aria-hidden="true" />
              </li>
            ))}
          </ul>
          <p className="muted small">Os primeiros da lista pesam mais no total, porque o partido é maior neles. Converse com cada grupo de um estado em &quot;Reunir um grupo do partido&quot;.</p>
        </>
      )}

      {v.log.length > 0 && (
        <details className="pr-fold isup__log">
          <summary>O que mexeu no seu apoio</summary>
          <ul>
            {v.log.map((l, i) => (
              <li key={`${l.on}:${i}`}>
                <time className="mono">{fmtDate(l.on)}</time>
                <span>{l.text}</span>
                <b className={`mono ${l.delta >= 0 ? "up" : "down"}`}>
                  {l.delta >= 0 ? "+" : "−"}
                  {Math.abs(l.delta).toLocaleString("pt-BR")}
                </b>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}

/** A chapa que a presidência está montando para a próxima eleição, cargo por cargo. */
export function SlatePanel({ slate, deadline, year }: { slate: SlateEntry[]; deadline: string | null; year: number }) {
  const offices = [...new Set(slate.map((x) => x.office))].sort((a, b) => OFFICES[b].rank - OFFICES[a].rank) as OfficeCode[];
  return (
    <Panel title="Chapa do partido" icon="star">
      {deadline && <p className="muted small slate__when">{deadline}</p>}
      {!slate.length ? (
        <Empty icon="star" title="Ninguém indicado ainda">
          Escolha os nomes em &quot;Indicar nomes para a chapa&quot;, no comando do partido. Faltou gente? &quot;Visitar lideranças de uma cidade&quot; traz nomes novos do interior.
        </Empty>
      ) : (
        <div className="slate">
          {offices.map((o) => (
            <section key={o}>
              <h3>{OFFICES[o].name}</h3>
              <ul>
                {slate
                  .filter((x) => x.office === o)
                  .map((x) => (
                    <li key={x.value}>
                      <div>
                        <a href={`/jogo/${year}/pessoa/${x.id}`}>{x.name}</a>
                        {x.self && <Pill tone="gold">você</Pill>}
                        <small>
                          {x.place} · {x.note}
                        </small>
                      </div>
                      <Pill tone={STATUS[x.status].tone}>{STATUS[x.status].label}</Pill>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Panel>
  );
}

/** A executiva nomeada por quem preside: um cargo por linha, com quem está nele. */
export function ExecutivePanel({ rows, year, color }: { rows: Array<{ key: string; label: string; person: PersonRow | null }>; year: number; color: string }) {
  const filled = rows.filter((r) => r.person).length;
  return (
    <Panel title="Sua executiva" icon="users" aside={<span className="muted small">{filled} de {rows.length} cargos</span>}>
      <ul className="execs">
        {rows.map((r) => (
          <li key={r.key} className={r.person ? "" : "is-empty"}>
            {r.person ? <PersonAvatar name={r.person.name} color={color} size={34} /> : <i aria-hidden="true" />}
            <div>
              <span>{r.label}</span>
              {r.person ? <a href={`/jogo/${year}/pessoa/${r.person.id}`}>{r.person.name}</a> : <b>vago</b>}
            </div>
          </li>
        ))}
      </ul>
      {filled < rows.length && <p className="muted small">Cada nomeação agrada um grupo do partido: a Juventude, por exemplo, pela secretaria da juventude.</p>}
    </Panel>
  );
}
