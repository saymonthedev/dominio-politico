import { crisisView, Ctx, operationName, SOURCE_LABEL, STAGE_LABEL, type CrisisSource, type CrisisVersion } from "@dp/engine";
import { ActionPanel } from "@/components/ActionPanel";
import { Empty, GameHeader, Panel, Pill } from "@/components/game/Page";
import { Icon } from "@/components/Icon";
import { actionsFor } from "@/lib/actions-view";
import { fmtDate, fmtDec } from "@/lib/format";
import { playerState, requireMe } from "@/lib/game";

const SOURCE_ICON: Record<CrisisSource, string> = { REPORTAGEM: "newspaper", DELACAO: "chat", INVESTIGACAO: "search", JUSTICA: "gavel", HISTORIA: "alert", RESPOSTA: "megaphone", TEMPO: "clock" };
const VERSION: Record<CrisisVersion["status"], { label: string; tone: "ok" | "bad" | "warn" }> = {
  DE_PE: { label: "de pé, pode ser confrontada", tone: "warn" },
  MANTIDA: { label: "não foi desmentida", tone: "ok" },
  DESMENTIDA: { label: "desmentida", tone: "bad" },
};
/** Faixas da exposição: de onde até onde vai cada nível. */
const BANDS = [
  { from: 0, label: "calmo" },
  { from: 15, label: "conversa" },
  { from: 35, label: "manchetes" },
  { from: 60, label: "crise" },
];

const signed = (v: number) => `${v > 0 ? "+" : "−"}${fmtDec(Math.abs(v), Math.abs(v) % 1 ? 1 : 0)}`;

export default async function Page({ params }: { params: Promise<{ ano: string }> }) {
  const year = Number((await params).ano);
  const me = await requireMe(year);
  const state = await playerState(year);
  const p = state.t.persons.get(me.person.id) ?? me.person;
  const st = state.t.person_states.get(me.person.id) ?? me.state;
  const v = crisisView(new Ctx(state, "view"), p, st);
  // "voltar aos holofotes" só faz sentido para quem saiu deles
  const actions = actionsFor(state, me.person.id, ["CRISE"]).filter((a) => a.id !== "crise_voltar" || !a.reason);
  const clean = v.exposure < 3 && !v.inv && !v.causes.length;

  return (
    <>
      <GameHeader
        kicker="Bastidores"
        icon="alert"
        title="Escândalos"
        lede="O que pesa contra você, por que pesa e o que dá para fazer. A exposição pública esfria quando o assunto sai das manchetes; a investigação anda conforme as provas aparecem."
      />

      <div className="crise mb">
        <section className="crise__card">
          <div className="crise__top">
            <span>
              <Icon name="newspaper" size={15} /> Exposição pública
            </span>
            <Pill tone={v.exposure >= 35 ? "bad" : v.exposure >= 15 ? "warn" : v.exposure >= 3 ? "neutral" : "ok"}>{v.level}</Pill>
          </div>
          <b className="crise__num mono">
            {Math.round(v.exposure)}
            <small> de 100</small>
          </b>
          <div className="crise__bar" role="img" aria-label={`Exposição pública em ${Math.round(v.exposure)} de 100: ${v.level}`}>
            <em className={v.exposure >= 35 ? "is-bad" : v.exposure >= 15 ? "is-warn" : ""} style={{ width: `${v.exposure}%` }} />
            {BANDS.slice(1).map((b) => (
              <i key={b.from} style={{ left: `${b.from}%` }} />
            ))}
          </div>
          <div className="crise__bands" aria-hidden="true">
            {BANDS.map((b, i) => (
              <span key={b.from} style={{ width: `${(BANDS[i + 1]?.from ?? 100) - b.from}%` }}>
                {b.label}
              </span>
            ))}
          </div>
          <p>
            {v.quietUntil ? (
              <>
                Você está <b>fora dos holofotes até {fmtDate(v.quietUntil)}</b>: o assunto esfria cerca de duas vezes mais rápido.
              </>
            ) : v.exposure < 3 ? (
              "Nenhum assunto seu está na imprensa."
            ) : v.sinceUp != null && v.sinceUp < 10 ? (
              `O caso ganhou força há ${v.sinceUp <= 0 ? "menos de um dia" : v.sinceUp === 1 ? "1 dia" : `${v.sinceUp} dias`}: nos primeiros 10, ele não cai sozinho.`
            ) : v.weeks ? (
              `Se nada novo aparecer, o assunto é esquecido em cerca de ${v.weeks} ${v.weeks === 1 ? "semana" : "semanas"}.`
            ) : (
              "O assunto está perto de ser esquecido."
            )}
            {v.month !== 0 && (
              <>
                {" "}
                Nos últimos 30 dias: <b className={v.month > 0 ? "neg" : "pos"}>{signed(v.month)}</b>.
              </>
            )}
          </p>
        </section>

        <section className="crise__card">
          <div className="crise__top">
            <span>
              <Icon name="search" size={15} /> Avanço da investigação
            </span>
            {v.inv ? <Pill tone={v.inv.stage === "PROCESSO" ? "bad" : "warn"}>{STAGE_LABEL[v.inv.stage]}</Pill> : <Pill tone="ok">nenhuma aberta</Pill>}
          </div>
          <b className="crise__num mono">
            {v.inv ? Math.round(v.inv.evidence * 100) : 0}
            <small>% das provas</small>
          </b>
          <div className="crise__bar" role="img" aria-label={v.inv ? `Provas reunidas: ${Math.round(v.inv.evidence * 100)}%` : "Nenhuma investigação aberta"}>
            <em className={v.inv && v.inv.evidence >= 0.5 ? "is-bad" : "is-warn"} style={{ width: `${v.inv ? v.inv.evidence * 100 : 0}%` }} />
          </div>
          <p>
            {v.inv ? (
              <>
                {v.inv.stage === "INVESTIGACAO" || v.inv.stage === "PROCESSO" ? `Operação ${operationName(v.inv)}. ` : ""}
                Próximo passo por volta de <b>{fmtDate(v.inv.next_step_on)}</b>
                {v.cases > 1 ? `, e mais ${v.cases - 1} ${v.cases === 2 ? "caso aberto" : "casos abertos"}` : ""}. Mesmo longe das manchetes, prova nova traz o caso de volta.{" "}
                <a href={`/jogo/${year}/investigacoes`}>Cuidar da defesa</a>
              </>
            ) : (
              "Ninguém apura nada contra você. Se um caso for aberto, ele aparece aqui e segue o próprio ritmo, com ou sem manchete."
            )}
          </p>
        </section>
      </div>

      <div className="ggrid ggrid--main">
        <div className="gstack">
          <Panel title="O que dá para fazer" icon="play">
            {clean ? (
              <Empty icon="shield" title="Nada para conter">
                Quando um caso ganhar as manchetes, as saídas aparecem aqui: sair dos holofotes, dar entrevista, pedir a defesa de um aliado ou mudar a pauta.
              </Empty>
            ) : (
              <ActionPanel year={year} actions={actions} empty="Nenhuma saída disponível agora." />
            )}
          </Panel>

          <Panel title="O que mexeu na exposição" icon="trending">
            {v.causes.length ? (
              <ol className="causes">
                {v.causes.slice(0, 14).map((c, i) => (
                  <li key={i}>
                    <span className={`causes__icon is-${c.source.toLowerCase()}`} aria-hidden="true">
                      <Icon name={SOURCE_ICON[c.source]} size={15} />
                    </span>
                    <span className="causes__text">
                      {c.cause}
                      <small>
                        {fmtDate(c.on)} · {SOURCE_LABEL[c.source]}
                      </small>
                    </span>
                    {c.delta !== 0 && <b className={`mono ${c.delta > 0 ? "neg" : "pos"}`}>{signed(c.delta)}</b>}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted small" style={{ margin: 0 }}>
                Nada pesou contra você até agora.
              </p>
            )}
          </Panel>
        </div>

        <div className="gstack">
          <Panel title="Dicas para este momento" icon="info" tone="gold">
            <ul className="tips">
              {v.tips.map((t, i) => (
                <li key={i}>
                  {t.text}{" "}
                  {t.href && (
                    <a href={`/jogo/${year}${t.href}`}>
                      {t.link} <Icon name="arrow" size={13} />
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </Panel>

          {v.versions.length > 0 && (
            <Panel title="O que você já disse" icon="megaphone">
              <ul className="quotes">
                {v.versions.map((x) => (
                  <li key={x.id}>
                    <blockquote>{x.quote}</blockquote>
                    <small>
                      Entrevista de {fmtDate(x.on)}, sobre {x.topic}
                    </small>
                    <Pill tone={VERSION[x.status].tone}>{VERSION[x.status].label}</Pill>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <Panel title="Como funciona" icon="book">
            <ul className="bhelp">
              <li>A exposição sobe com reportagem, delação, operação e decisão da Justiça. Ela pesa no voto, no partido e na aprovação.</li>
              <li>Depois de 10 dias sem novidade, o assunto perde espaço toda segunda-feira. Quem é réu ou muito conhecido esfria mais devagar.</li>
              <li>A investigação não depende das manchetes: quem decide são as provas e a sua defesa.</li>
              <li>O que você diz em entrevista fica gravado. Se um depoimento disser outra coisa, a imprensa retoma o caso e o partido cobra explicações.</li>
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}
