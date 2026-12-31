import { BUDGET_AREAS, CAMP_LABEL, fmtBudget, INDICATOR_AREA, INDICATOR_AREAS, type AmendmentAsk, type AskForMe, type BillRow, type GovernorCity, type governorCityView, type HouseBillView, type IndicatorArea, type PartyRow, type portfolioView, type VoteChoice } from "@dp/engine";
import { ActionPanel } from "@/components/ActionPanel";
import { NavSelect } from "@/components/NavSelect";
import { PartyChip } from "@/components/ui";
import type { ActionView } from "@/lib/actions-view";
import { fmtDate } from "@/lib/format";
import { MoreList } from "./MoreList";
import { Empty, Kpi, MeterRow, Panel, Pill } from "./Page";
import { QuickAction } from "./QuickAction";

/** Painéis da tela do governo que nasceram de sugestões de jogadores: pauta da Casa, emendas, cidades do estado e a pasta. */

const VERDICT = { PASSA: { label: "Deve passar", tone: "ok" }, CAI: { label: "Deve cair", tone: "bad" }, INDEFINIDO: { label: "Voto a voto", tone: "warn" } } as const;
const LEAN = { SIM: { label: "tende ao sim", tone: "ok" }, NAO: { label: "tende ao não", tone: "bad" }, DIVIDIDA: { label: "dividida", tone: "neutral" } } as const;
const VOTERS = { FAVOR: "a maioria do eleitorado é a favor", CONTRA: "a maioria do eleitorado é contra", DIVIDIDO: "o eleitorado está dividido" } as const;
const VOTE_LABEL = { SIM: "sim", NAO: "não", ABSTENCAO: "abstenção" } as const;

/** Botões de voto num projeto. */
export function VoteButtons({ year, bill, myVote }: { year: number; bill: string; myVote?: VoteChoice }) {
  return (
    <span className="pend__actions">
      <QuickAction year={year} action="votar_projeto" params={{ bill, vote: "SIM" }} label="Sim" tone={myVote === "SIM" ? "gold" : "ghost"} />
      <QuickAction year={year} action="votar_projeto" params={{ bill, vote: "NAO" }} label="Não" tone={myVote === "NAO" ? "gold" : "ghost"} />
      <QuickAction year={year} action="votar_projeto" params={{ bill, vote: "ABSTENCAO" }} label="Abster" tone={myVote === "ABSTENCAO" ? "gold" : "ghost"} />
    </span>
  );
}

/**
 * Projeto em votação na Casa do jogador (sugestão do jogador João Vitor): quem assina, de que lado vem, o que
 * o partido e o eleitorado esperam, a previsão do placar e a articulação com cada bancada.
 */
export function HouseBill({ year, bill, view, myVote, canVote, presides, parties, house }: { year: number; bill: BillRow; view: HouseBillView; myVote?: VoteChoice; canVote: boolean; presides: boolean; parties: Record<string, PartyRow>; house: string }) {
  const f = view.forecast;
  const author = bill.author_party_id ? parties[bill.author_party_id] : undefined;
  const verdict = VERDICT[f.verdict];
  return (
    <article className="bill bill--house">
      <div className="bill__head">
        <b>{bill.title}</b>
        <span className="mono">vota em {fmtDate(bill.vote_on)}</span>
      </div>
      <p>{bill.summary}</p>
      <div className="pcard__tags">
        <Pill>{house}</Pill>
        {view.camp && <Pill tone={view.camp === "BASE" ? "ok" : view.camp === "OPOSICAO" ? "bad" : "gold"}>{CAMP_LABEL[view.camp]}</Pill>}
        {author && <PartyChip party={author} />}
        {myVote && <Pill tone="gold">seu voto: {VOTE_LABEL[myVote]}</Pill>}
      </div>
      <ul className="bill__facts">
        {view.author && (
          <li>
            Quem assina: <b>{view.author}</b>
          </li>
        )}
        {view.polemic && (
          <li>
            Polêmica: <b>{view.polemic}</b>
          </li>
        )}
        <li>
          Na rua, <b>{VOTERS[view.voters]}</b>
          {view.partyLine ? (
            <>
              ; o seu partido orienta o voto <b>{view.partyLine === "SIM" ? "sim" : "não"}</b>
            </>
          ) : null}
        </li>
      </ul>
      <div className="fcast">
        <div className="fcast__top">
          <Pill tone={verdict.tone}>{verdict.label}</Pill>
          <span className="mono">
            previsão: {f.yes} sim · {f.no} não · {f.needed === 1 ? "precisa de 1" : `precisa de ${f.needed}`}
          </span>
        </div>
        <div className="vote-split" aria-hidden="true">
          <span className="y" style={{ flex: f.yes }} />
          <span className="n" style={{ flex: f.no }} />
          <span className="a" style={{ flex: Math.max(0, f.seats - f.yes - f.no) }} />
        </div>
      </div>
      {canVote && (
        <div className="bill__foot">
          <span className="muted small">Seu voto</span>
          <VoteButtons year={year} bill={bill.id} myVote={myVote} />
        </div>
      )}
      {presides && (
        <div className="bill__foot">
          <span className="muted small">
            Você preside a Casa
            {view.hold ? (view.held ? " · já segurou uma vez" : " · segurar custa 6 de capital político") : " · já segurou duas vezes: agora tem de votar"}
          </span>
          {(view.rush || view.hold) && (
            <span className="pend__actions">
              {view.rush && <QuickAction year={year} action="comandar_pauta" params={{ bill: bill.id, move: "PAUTAR" }} label="Pautar já" tone="ghost" icon="calendar" />}
              {view.hold && <QuickAction year={year} action="comandar_pauta" params={{ bill: bill.id, move: "SEGURAR" }} label="Segurar 60 dias" tone="ghost" icon="lock" />}
            </span>
          )}
        </div>
      )}
      <details className="pr-fold">
        <summary>Articular com as bancadas</summary>
        <p className="muted small">{canVote ? "Escolha o voto que você quer pedir a cada bancada. " : ""}Cada conversa custa 12 de energia e 4 de capital político, e bancada próxima das suas ideias rende mais.</p>
        <ul className="benchlist">
          {f.benches.map((b) => (
            <li key={b.id}>
              <span className="benchlist__who">
                <i style={{ background: b.color }} aria-hidden="true" />
                <b>{b.acronym}</b>
                <small>
                  {b.seats} {b.seats === 1 ? "cadeira" : "cadeiras"} · {LEAN[b.lean].label}
                  {b.lobby ? ` · você já articulou pelo ${b.lobby > 0 ? "sim" : "não"}` : ""}
                </small>
              </span>
              {canVote && (
                <span className="pend__actions">
                  <QuickAction year={year} action="articular_votos" params={{ bill: bill.id, bench: b.id, side: "SIM" }} label={`Pedir sim ao ${b.acronym}`} short="Sim" tone="ghost" />
                  <QuickAction year={year} action="articular_votos" params={{ bill: bill.id, bench: b.id, side: "NAO" }} label={`Pedir não ao ${b.acronym}`} short="Não" tone="ghost" />
                </span>
              )}
            </li>
          ))}
        </ul>
      </details>
    </article>
  );
}

const ASK: Record<AmendmentAsk["status"], { label: string; tone: "ok" | "bad" | "gold" | "neutral" }> = {
  ABERTO: { label: "esperando resposta", tone: "gold" },
  ACEITO: { label: "atendido", tone: "ok" },
  NEGADO: { label: "negado", tone: "bad" },
  EXPIRADO: { label: "sem resposta", tone: "neutral" },
};

/** Emendas: os pedidos de quem governa a cidade e, para parlamentares, os pedidos à espera da resposta. */
export function AmendmentsPanel({ year, mine, forMe, quota }: { year: number; mine: AmendmentAsk[] | null; forMe: AskForMe[]; quota: { used: number; total: number } | null }) {
  if (!mine && !forMe.length) return null;
  const got = (mine ?? []).reduce((s, x) => s + (x.value ?? 0), 0);
  return (
    <div id="emendas" className="anchor">
      <Panel title="Emendas parlamentares" icon="coins" tone={forMe.length ? "gold" : undefined} aside={<span className="muted small">{mine ? (got ? `${fmtBudget(got)} conquistados` : "peça na ação Pedir emenda") : quota ? `${quota.used} de ${quota.total} usadas no ano` : ""}</span>}>
        {forMe.length > 0 && (
          <ul className="agenda">
            {forMe.map((x) => (
              <li key={x.ask.id} className="req">
                <div>
                  <b>
                    {x.mayor.name}, {x.cityName}
                  </b>
                  <span>
                    Pede emenda para {BUDGET_AREAS[x.ask.area].label.toLowerCase()} · responda até {fmtDate(x.ask.until)}
                  </span>
                </div>
                <span className="pend__actions">
                  <QuickAction year={year} action="responder_pedido_emenda" params={{ pedido: x.ask.id, resposta: "ACEITAR" }} label="Destinar" tone="gold" icon="check" />
                  <QuickAction year={year} action="responder_pedido_emenda" params={{ pedido: x.ask.id, resposta: "RECUSAR" }} label="Recusar" tone="ghost" />
                </span>
              </li>
            ))}
          </ul>
        )}
        {mine &&
          (mine.length ? (
            <ul className="agenda">
              {mine.map((x) => (
                <li key={x.id} className="req">
                  <div>
                    <b>{x.toName.replace(/^./, (c) => c.toUpperCase())}</b>
                    <span>
                      {BUDGET_AREAS[x.area].label} · pedido em {fmtDate(x.on)}
                      {x.status === "ABERTO" ? ` · resposta até ${fmtDate(x.until)}` : x.value ? ` · ${fmtBudget(x.value)}` : ""}
                    </span>
                  </div>
                  <Pill tone={ASK[x.status].tone}>{ASK[x.status].label}</Pill>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon="coins" title="Nenhum pedido ainda">
              Deputados, senadores e bancadas podem mandar dinheiro para a sua cidade. Use a ação Pedir emenda parlamentar: a resposta chega em algumas semanas.
            </Empty>
          ))}
      </Panel>
    </div>
  );
}

const relTone = (v: number): "ok" | "bad" | "gold" => (v >= 18 ? "ok" : v <= -18 ? "bad" : "gold");
const signed = (v: number) => `${v > 0 ? "+" : ""}${Math.round(v)}`;

/** As cidades do estado, para quem governa (sugestão do jogador Carlos guth 2.0): relação, problemas e investimento. */
export function StateCitiesPanel({ year, list, city, options, sizes }: { year: number; list: GovernorCity[]; city: NonNullable<ReturnType<typeof governorCityView>>; options: Array<{ value: string; label: string }>; sizes: Array<{ value: string; label: string }> }) {
  const base = `/jogo/${year}/governo`;
  const ask = city.tie?.ask;
  const area = city.tie?.promise?.area ?? ask;
  const facts = [city.tie?.visited && `Última visita em ${fmtDate(city.tie.visited)}${city.visitAgain ? ` (dá para voltar a partir de ${fmtDate(city.visitAgain)})` : ""}`, city.tie?.invested && `${fmtBudget(city.tie.invested)} investidos pelo estado`].filter(Boolean).join(" · ");
  return (
    <div id="cidades" className="anchor">
      <Panel title="Cidades do estado" icon="map" aside={<span className="muted small">{list.length ? `${list.length} ${list.length === 1 ? "cidade acompanhada" : "cidades acompanhadas"}` : ""}</span>}>
        <p className="muted small" style={{ marginTop: 0 }}>
          Visite as cidades para ver os problemas de perto, reúna os prefeitos e anuncie investimentos. Boa relação com as prefeituras rende base, força política e aprovação.
        </p>
        <NavSelect label="Escolha uma cidade" value={city.id} options={options} hrefFor={Object.fromEntries(options.map((o) => [o.value, `${base}?cidade=${o.value}#cidades`]))} />
        <div className="citybox">
          <div className="citybox__top">
            <div>
              <h3>{city.name}</h3>
              <small>
                Prefeitura{city.mayor ? `: ${city.mayor}` : ""}
                {city.party ? ` (${city.party})` : ""}
                {city.player ? " · jogador" : ""}
              </small>
            </div>
            <Pill tone={relTone(city.rel)}>{city.label}</Pill>
          </div>
          <MeterRow label="Relação com a prefeitura" value={(city.rel + 100) / 2} display={signed(city.rel)} tone={relTone(city.rel)} />
          {city.indicators ? (
            (Object.keys(INDICATOR_AREAS) as IndicatorArea[]).map((a) => (
              <MeterRow key={a} label={INDICATOR_AREAS[a]} value={city.indicators![a]} tone={city.indicators![a] >= 65 ? "ok" : city.indicators![a] < 45 ? "bad" : "gold"} hint={a === ask ? "é o que a prefeitura mais pede" : undefined} />
            ))
          ) : (
            <p className="muted small">Você ainda não conhece os problemas desta cidade. Faça uma visita oficial ou ouça os prefeitos numa reunião.</p>
          )}
          {city.tie?.promise && (
            <p className="hint-band">
              Você prometeu investir em <b>{INDICATOR_AREAS[city.tie.promise.area].toLowerCase()}</b> até <b>{fmtDate(city.tie.promise.until)}</b>.
            </p>
          )}
          {facts && <p className="muted small">{facts}</p>}
          {!city.visitAgain && (
            <div className="citybox__acts">
              <QuickAction year={year} action="visita_oficial" params={{ cidade: city.id }} label="Fazer visita oficial" icon="pin" />
            </div>
          )}
          {area && (
            <div className="citybox__acts">
              <span className="muted small">
                Investir em <b>{INDICATOR_AREAS[area].toLowerCase()}</b> agora:
              </span>
              {sizes.map((s) => (
                <QuickAction key={s.value} year={year} action="anunciar_investimento" params={{ cidade: city.id, area: INDICATOR_AREA[area], porte: s.value }} label={s.label.match(/R\$ [^(]+/)?.[0].trim() ?? s.label} tone="ghost" icon="coins" />
              ))}
            </div>
          )}
        </div>
        {list.some((x) => x.id !== city.id) && (
          <div className="citylist">
          <MoreList count={list.length} label="cidades">
            {list.map((x) => (
              <a key={x.id} className={`cityrow${x.id === city.id ? " is-me" : ""}`} href={`${base}?cidade=${x.id}#cidades`}>
                <span>
                  <b>{x.name}</b>
                  <small>
                    {x.tie.promise ? `promessa até ${fmtDate(x.tie.promise.until)}` : x.tie.ask ? `pede ${INDICATOR_AREAS[x.tie.ask].toLowerCase()}` : x.tie.invested ? `${fmtBudget(x.tie.invested)} investidos` : x.label}
                  </small>
                </span>
                <em className={`mono is-${relTone(x.tie.rel)}`}>{signed(x.tie.rel)}</em>
              </a>
            ))}
          </MoreList>
          </div>
        )}
      </Panel>
    </div>
  );
}

/** A secretaria ou o ministério que o jogador comanda (sugestão do jogador khyu Araújo). */
export function PortfolioPanel({ year, view, actions }: { year: number; view: NonNullable<ReturnType<typeof portfolioView>>; actions: ActionView[] }) {
  return (
    <div id="pasta" className="anchor">
      <Panel title="Sua pasta no governo" icon="briefcase" aside={<Pill tone={view.perf >= 55 ? "ok" : view.perf < 30 ? "bad" : "gold"}>desempenho: {view.label}</Pill>}>
        <div className="citybox__top">
          <div>
            <h3>{view.post}</h3>
            <small>
              Governo de {view.boss} · desde {fmtDate(view.since)}
            </small>
          </div>
        </div>
        <MeterRow label="Desempenho da pasta" value={view.perf} tone={view.perf >= 55 ? "ok" : view.perf < 30 ? "bad" : "gold"} hint="Cai 3 pontos por mês sem trabalho. Abaixo de 15, você perde o cargo; a partir de 65, rende nome e confiança." />
        <div className="kpis kpis--slim">
          <Kpi label="Entregas" value={view.done} />
          <Kpi label="Reforços de verba" value={`${view.verba} de 3`} hint="valem até dezembro" />
          <Kpi label="Relação com quem nomeou" value={signed(view.relation)} />
        </div>
        {view.programs.length > 0 ? (
          <ul className="gab">
            {view.programs.map((x) => (
              <li key={x.id} className="gab__item">
                <div className="gab__top">
                  <b>{x.title}</b>
                  <Pill tone="gold">{x.own ? "projeto seu" : "programa"}</Pill>
                </div>
                <div className="gab__bar" aria-label={`Andamento: ${Math.round(x.progress)}%`}>
                  <i>
                    <em style={{ width: `${Math.round(x.progress)}%` }} />
                  </i>
                  <span className="mono">
                    entrega prevista para {fmtDate(x.due)}
                    {x.late ? " · prazo já adiado" : ""}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">Nenhum programa em andamento. Lance um da lista ou leve um projeto seu ao governante.</p>
        )}
        <div className="mt">
          <ActionPanel year={year} actions={actions} />
        </div>
      </Panel>
    </div>
  );
}
