import type { CityRaceView } from "@dp/engine";
import type { ActionView } from "@/lib/actions-view";
import { ActionPanel } from "../ActionPanel";
import { Panel } from "./Page";
import { QuickAction } from "./QuickAction";

const num = (v: number) => v.toLocaleString("pt-BR");

/**
 * Eleição nas cidades (sugestão do jogador Khyu Araújo): quem tem o estado escolhe cidades, vê quem
 * disputa a prefeitura, declara apoio e sobe no palanque.
 */
export function CityRaces({ year, views, actions, colors }: { year: number; views: CityRaceView[]; actions: ActionView[]; colors: Map<string, string> }) {
  return (
    <Panel title="Eleição nas cidades do seu território" icon="landmark" tone={views.length ? undefined : "gold"}>
      <p className="muted small" style={{ marginTop: 0 }}>
        Apoie quem você quer ver na prefeitura e suba no palanque com a pessoa. Se ela vencer, você sai mais forte no estado.
      </p>
      {views.length > 0 && (
        <ul className="crace">
          {views.map((v) => {
            const max = Math.max(1, ...v.cands.map((c) => c.pct ?? 0));
            return (
              <li key={v.city} className="crace__city">
                <div className="crace__top">
                  <b>
                    {v.name} <small>({v.uf})</small>
                  </b>
                  <span className="muted small mono">{num(v.electorate)} eleitores</span>
                </div>
                {v.cands.length ? (
                  <ul className="crace__list">
                    {v.cands.map((c) => (
                      <li key={c.id} className={c.backed ? "is-backed" : undefined} style={{ ["--c" as string]: colors.get(c.partyId) ?? "var(--apagado)" }}>
                        <div className="crace__who">
                          <a href={`/jogo/${year}/pessoa/${c.person}`}>{c.name}</a>
                          <small>
                            <i /> {c.party}
                            {c.mine ? " · seu partido" : ""}
                            {c.status === "PRE" ? " · pré-candidatura" : ""}
                            {c.backed && <strong> · com o seu apoio</strong>}
                          </small>
                        </div>
                        {c.pct !== null && (
                          <div className="crace__pct">
                            <b className="mono">{c.pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</b>
                            <i>
                              <em style={{ width: `${(c.pct / max) * 100}%` }} />
                            </i>
                          </div>
                        )}
                        <div className="crace__acts">
                          {c.canRally && <QuickAction year={year} action="palanque" params={{ candidatura: c.id }} label="Subir no palanque" tone="gold" icon="megaphone" />}
                          {c.canBack && <QuickAction year={year} action="declarar_apoio" params={{ candidatura: c.id }} label="Apoiar" tone="ghost" icon="heart" />}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted small">As candidaturas saem das convenções.</p>
                )}
                {v.cands.length > 0 && v.cands.every((c) => c.pct === null) && <p className="muted small">Ainda sem pesquisa divulgada nesta cidade.</p>}
              </li>
            );
          })}
        </ul>
      )}
      <ActionPanel year={year} actions={actions} />
    </Panel>
  );
}
