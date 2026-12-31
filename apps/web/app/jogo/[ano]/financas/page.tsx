import { Ctx, genderOf, geoName, LAUNDER_AMOUNTS, LAUNDER_NET, loansOf, monthlyStatement, netWorth, officeTitle, personWord, salaryTable, scaledAmount, worldPriceLevel, type FinanceRow, type LedgerItem } from "@dp/engine";
import { ActionPanel } from "@/components/ActionPanel";
import { QuickAction } from "@/components/game/QuickAction";
import { Empty, GameHeader, Kpi, Panel, Pill } from "@/components/game/Page";
import { Sparkline } from "@/components/ui";
import { actionsFor } from "@/lib/actions-view";
import { fmtDate, fmtMoney } from "@/lib/format";
import { getSession, playerState, requireMe } from "@/lib/game";
import { citiesFor } from "@/lib/sim";
import { Term } from "@/components/Term";

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const monthLabel = (m: string | null) => (m ? `${MONTHS[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}` : "");

const KIND_LABEL: Record<string, string> = {
  RENDA: "Renda",
  SUBSIDIO: "Subsídio",
  IMPOSTO: "Imposto",
  RENDIMENTO: "Rendimento",
  CUSTO_VIDA: "Custo de vida",
  CONTRIBUICAO_PARTIDO: "Partido",
  JUROS: "Juros",
  EMPRESTIMO: "Empréstimo",
  AMORTIZACAO: "Dívida paga",
  DESPESA: "Despesa",
  DOACAO: "Doação",
  FEFC: "Fundo eleitoral",
  FUNDACAO_PARTIDO: "Fundação",
  COLETA_ASSINATURAS: "Coleta",
  LAVAGEM: "Lavagem",
  NAO_DECLARADO: "Por fora",
  RECURSO_PROPRIO: "Recurso próprio",
  MULTA: "Multa",
  MORADIA: "Moradia",
  VEICULO: "Carro",
  BENS: "Bens",
  LAZER: "Lazer",
  SAUDE: "Saúde",
};

function LedgerRows({ items }: { items: LedgerItem[] }) {
  return (
    <ul className="ledger">
      {items.map((i, n) => (
        <li key={n} className={i.amount >= 0 ? "in" : "out"}>
          <span>{i.label}</span>
          {i.amount === 0 ? (
            <b className="mono muted">—</b>
          ) : (
            <b className="mono">
              {i.amount >= 0 ? "+" : "−"} {fmtMoney(Math.abs(i.amount))}
            </b>
          )}
        </li>
      ))}
    </ul>
  );
}

export default async function Page({ params }: { params: Promise<{ ano: string }> }) {
  const year = Number((await params).ano);
  const me = await requireMe(year);
  const { sb } = await getSession();
  const [state, cities, txQ] = await Promise.all([
    playerState(year),
    citiesFor(year),
    sb.from("finance_transactions").select("*").eq("world_id", me.worldId).eq("person_id", me.person.id).order("game_date", { ascending: false }).limit(240),
  ]);
  // dados do personagem direto do banco (o estado do mundo em cache pode estar alguns segundos atrás)
  const person = me.person;
  const st = me.state;
  const txs = (txQ.data ?? []) as FinanceRow[];
  const view = new Ctx(state, "view");
  const preview = monthlyStatement(view, person, st);
  const salaries = salaryTable(view, person, st);
  const g = genderOf(person);
  const ledger = st.ledger ?? { month: null, items: [], net: 0 };
  // patrimônio: dinheiro + bens − dívidas no banco − saldo dos financiamentos (casa e carro)
  const worth = netWorth(st);
  const loans = loansOf(st);
  // saldo do mês (entradas − saídas declaradas) para o gráfico
  const byMonth = new Map<string, number>();
  for (const t of txs) byMonth.set(t.game_date.slice(0, 7), (byMonth.get(t.game_date.slice(0, 7)) ?? 0) + t.amount);
  const months = [...byMonth.keys()].sort().slice(-12);
  const series = months.map((m) => byMonth.get(m) ?? 0);
  const actions = actionsFor(state, me.person.id, ["FINANCAS"]);
  const pl = worldPriceLevel(state.world);
  // resgate do dinheiro não declarado: as quantias da ação que cabem no que há, e tudo de uma vez
  const dirty = Math.floor(st.dirty_money);
  const launder = [...LAUNDER_AMOUNTS.map((v) => scaledAmount(view, v)).filter((v) => v < dirty).map((v) => ({ key: String(v), amount: v, all: false })), ...(dirty > 0 ? [{ key: "tudo", amount: dirty, all: true }] : [])];
  const launderAction = dirty > 0 ? actionsFor(state, me.person.id, ["ESQUEMA"]).find((a) => a.id === "lavar_dinheiro") : undefined;
  const riskOf = (v: number) => (v > 800_000 * pl ? "risco alto: o Coaf vigia movimentações desse tamanho" : v > 200_000 * pl ? "risco médio" : "risco menor, mas cada resgate repetido aumenta o rastro");

  return (
    <>
      <GameHeader
        kicker="Você"
        icon="coins"
        title="Finanças"
        lede={
          <>
            O que entra e sai todo mês, o que você tem e o que deve. O <Term k="Fechamento do mês">fechamento</Term> acontece no dia 1. Valores de referência aproximados,
            corrigidos pela <Term k="IPCA">inflação</Term>: a real até o ponto de partida e a simulada depois.
          </>
        }
      />

      <div className="kpis mb">
        <Kpi icon="coins" label="Saldo em conta" value={fmtMoney(st.money)} hint={`rende com a Selic (${(state.economy?.selic ?? 0).toFixed(2).replace(".", ",")}%)`} />
        <Kpi icon="landmark" label="Patrimônio líquido" value={fmtMoney(worth)} hint={`bens: ${fmtMoney(st.assets)}${loans ? ` · financiamentos: ${fmtMoney(loans)}` : ""}`} tone={worth < 0 ? "down" : undefined} />
        <Kpi icon="alert" label="Dívida" value={fmtMoney(st.debt)} hint={st.debt > 0 ? "juros de Selic + 2,5% ao mês" : "nenhuma"} tone={st.debt > 0 ? "warn" : undefined} />
        <Kpi icon="trending" label="Resultado do último mês" value={`${ledger.net >= 0 ? "+" : "−"} ${fmtMoney(Math.abs(ledger.net))}`} hint={ledger.month ? monthLabel(ledger.month) : "ainda sem fechamento"} tone={ledger.net >= 0 ? "up" : "down"} />
      </div>

      {dirty > 0 && (
        <Panel title="Dinheiro não declarado" icon="alert" tone="alert" className="mb" href={`/jogo/${year}/esquemas`} hrefLabel="Esquemas">
          <div className="dirty">
            <div className="dirty__sum">
              <b className="mono">{fmtMoney(dirty)}</b>
              <span className="small">
                por fora: não aparece no saldo nem na declaração de bens. Resgatando tudo, <b>{fmtMoney(Math.round(dirty * LAUNDER_NET))}</b> entram na conta e{" "}
                {fmtMoney(dirty - Math.round(dirty * LAUNDER_NET))} ficam no caminho.
              </span>
            </div>
            <ul className="dirty__opts">
              {launder.map((o) => (
                <li key={o.key}>
                  <span>
                    <b>{o.all ? `Tudo (${fmtMoney(o.amount)})` : fmtMoney(o.amount)}</b>: entram {fmtMoney(Math.round(o.amount * LAUNDER_NET))}
                    <small>{riskOf(o.amount)}</small>
                  </span>
                  {!launderAction?.reason && <QuickAction year={year} action="lavar_dinheiro" params={{ amount: o.key }} label="Resgatar" tone="danger" icon="coins" />}
                </li>
              ))}
            </ul>
            <p className="muted small" style={{ margin: 0 }}>
              {launderAction?.reason ? `Agora não dá: ${launderAction.reason} ` : ""}
              Resgatar é lavagem de dinheiro, crime no jogo e na vida real: cada operação custa {launderAction?.energy ?? 15} de energia, deixa rastro e chama a atenção do <Term k="Coaf">Coaf</Term> e da
              Receita. Se for descoberto, vira investigação.
            </p>
          </div>
        </Panel>
      )}

      <div className="ggrid ggrid--main">
        <div className="gstack">
          <Panel title={ledger.month ? `Fechamento de ${monthLabel(ledger.month)}` : "Fechamento do mês"} icon="file" aside={series.length > 1 ? <span className="fin-spark"><Sparkline values={series} /></span> : undefined}>
            {ledger.items.length ? (
              <>
                <LedgerRows items={ledger.items} />
                <div className={`ledger-net ${ledger.net >= 0 ? "in" : "out"}`}>
                  <span>Resultado do mês</span>
                  <b className="mono">
                    {ledger.net >= 0 ? "+" : "−"} {fmtMoney(Math.abs(ledger.net))}
                  </b>
                </div>
              </>
            ) : (
              <Empty icon="file" title="Ainda não houve fechamento">
                O primeiro fechamento acontece no dia 1 do próximo mês de jogo.
              </Empty>
            )}
          </Panel>

          <Panel title="Próximo mês (estimativa)" icon="clock">
            <LedgerRows items={preview.items} />
            <div className={`ledger-net ${preview.net >= 0 ? "in" : "out"}`}>
              <span>Saldo previsto</span>
              <b className="mono">
                {preview.net >= 0 ? "+" : "−"} {fmtMoney(Math.abs(preview.net))}
              </b>
            </div>
            {preview.interest > 0 && <p className="muted small mt" style={{ marginBottom: 0 }}>Mais {fmtMoney(preview.interest)} de juros somados à dívida.</p>}
          </Panel>

          <Panel title="Extrato" icon="newspaper" aside={<span className="muted small">últimos lançamentos</span>}>
            {txs.length ? (
              <ul className="extrato">
                {txs.slice(0, 60).map((t) => (
                  <li key={t.id}>
                    <span className="mono extrato__date">{fmtDate(t.game_date)}</span>
                    <span className="extrato__desc">
                      {t.description}
                      <small>{KIND_LABEL[t.kind] ?? t.kind.toLowerCase()}</small>
                    </span>
                    <b className={`mono ${t.amount >= 0 ? "pos" : "neg"}`}>
                      {t.amount >= 0 ? "+" : "−"} {fmtMoney(Math.abs(t.amount))}
                    </b>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty icon="newspaper" title="Nenhum lançamento ainda" />
            )}
          </Panel>

          <Panel title="Quanto ganha cada cargo" icon="briefcase" aside={<span className="muted small">por mês, hoje</span>}>
            <table className="salt">
              <thead>
                <tr>
                  <th scope="col">Cargo</th>
                  <th scope="col">Bruto</th>
                  <th scope="col">Líquido</th>
                </tr>
              </thead>
              <tbody>
                {salaries.map((r) => (
                  <tr key={r.id} className={r.mine ? "is-me" : ""}>
                    <td>
                      {r.office ? officeTitle(r.office, g) : personWord(r.label, g)}
                      {r.geo ? <small>{geoName(r.geo, { cities })}</small> : r.mine ? <small>seu posto hoje</small> : null}
                    </td>
                    <td className="mono">{fmtMoney(r.gross)}</td>
                    <td className="mono">{fmtMoney(r.net)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted small mt" style={{ marginBottom: 0 }}>
              Valores de {fmtDate(state.world.game_date)}, para a sua cidade e o seu estado. O líquido é depois do Imposto de Renda; quem tem mandato ainda paga a contribuição ao partido.
            </p>
          </Panel>
        </div>

        <div className="gstack">
          <Panel title="Crédito e dívidas" icon="coins">
            <ActionPanel year={year} actions={actions} />
          </Panel>
          <Panel title="Como o dinheiro funciona" icon="info">
            <ul className="rules">
              <li>
                <b>Salário</b>
                <span>Cai todo dia 1. Com mandato, você recebe o subsídio do cargo e a profissão fica em segundo plano.</span>
              </li>
              <li>
                <b>
                  <Term k="Subsídio" />
                </b>
                <span>Muda com o cargo e a época: deputados e senadores, 75% disso para deputados estaduais, e vereadores de 20% a 75% conforme o tamanho da cidade.</span>
              </li>
              <li>
                <b>Imposto de Renda</b>
                <span>Tabela progressiva simplificada; a partir de 2026, isenção até R$ 5 mil.</span>
              </li>
              <li>
                <b>Rendimento</b>
                <span>
                  O saldo em conta rende perto da <Term k="Selic">Selic</Term> do mês, já descontado o imposto.
                </span>
              </li>
              <li>
                <b>Custo de vida e partido</b>
                <span>Despesas da casa sobem com o mandato; quem tem cargo paga a contribuição estatutária ao partido.</span>
              </li>
              <li>
                <b>Dívida</b>
                <span>Se o mês fecha no vermelho, o banco cobre e cobra juros todo mês até você pagar.</span>
              </li>
              <li>
                <b>Dinheiro não declarado</b>
                <span>Vem de esquemas e ofertas ilegais. Fica fora da conta até ser lavado (com perda) ou gasto por fora.</span>
              </li>
            </ul>
            <p className="muted small mt" style={{ marginBottom: 0 }}>
              Preços da época: {Math.round(pl * 100)}% dos de 2026.
            </p>
          </Panel>
          {st.sentence && (
            <Panel title="Condenação" icon="scale" tone="alert">
              <p className="small" style={{ margin: 0 }}>
                Multa de {fmtMoney(st.sentence.fine)}
                {st.sentence.years > 0 ? ` e ${st.sentence.years} ano(s) de pena` : ""}.{" "}
                {st.sentence.ineligible_until ? <Pill tone="bad">inelegível até {fmtDate(st.sentence.ineligible_until)}</Pill> : null}
              </p>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
