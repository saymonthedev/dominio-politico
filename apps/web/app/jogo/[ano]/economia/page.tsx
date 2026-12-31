import Link from "next/link";
import {
  approvalLabel,
  canonicalGeo,
  cityChoices,
  cityEconomies,
  cityIndicators,
  cityNow,
  genderize,
  genderOf,
  INDICATOR_AREAS,
  isMunicipality,
  localDrivers,
  localEconomy,
  localHistory,
  mainSector,
  ofState,
  publicApproval,
  stateEconomies,
  UF_BY_CODE,
  type EconomyRow,
  type IndicatorArea,
  type LocalEconomy,
  type WorldState,
} from "@dp/engine";
import { MoreList } from "@/components/game/MoreList";
import { Empty, GameHeader, Kpi, MeterRow, Panel } from "@/components/game/Page";
import { Icon } from "@/components/Icon";
import { NavSelect } from "@/components/NavSelect";
import { Sparkline } from "@/components/ui";
import { fmtDec, fmtMoney, fmtNum, fmtPct } from "@/lib/format";
import { getSession, getWorld, playerState, requireMe } from "@/lib/game";

interface Indicator<T> {
  key: keyof T;
  label: string;
  fmt: (v: number) => string;
  /** sobe = bom? (para colorir a variação) */
  upIsGood: boolean;
  about: string;
  /** a variação em % do valor (dinheiro), e não em pontos */
  relative?: boolean;
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const fmtMonth = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1] ?? ""} ${m.slice(0, 4)}`;

const INDICATORS: Array<Indicator<EconomyRow>> = [
  { key: "selic", label: "Selic", fmt: (v) => fmtPct(v, 2), upIsGood: false, about: "Juros básicos do Banco Central. Altos seguram a inflação e esfriam a economia." },
  { key: "inflation_12m", label: "Inflação (IPCA 12m)", fmt: (v) => fmtPct(v), upIsGood: false, about: "Alta de preços em 12 meses. Corrói a renda e derruba a aprovação do governo." },
  { key: "unemployment", label: "Desemprego", fmt: (v) => fmtPct(v), upIsGood: false, about: "Parte da força de trabalho sem ocupação. Pesa muito no humor do eleitor." },
  { key: "gdp_growth", label: "Crescimento do PIB", fmt: (v) => fmtPct(v), upIsGood: true, about: "Ritmo anual da atividade. Crescimento favorece quem está no governo." },
  { key: "debt_gdp", label: "Dívida bruta / PIB", fmt: (v) => fmtPct(v), upIsGood: false, about: "Endividamento do governo. Muito alta pressiona juros e câmbio." },
  { key: "fx", label: "Dólar", fmt: (v) => `R$ ${fmtDec(v, 2)}`, upIsGood: false, about: "Câmbio. Dólar caro encarece importados e alimenta a inflação." },
  { key: "confidence", label: "Confiança", fmt: (v) => fmtDec(v, 0), upIsGood: true, about: "Humor de empresas e consumidores, de 0 a 200. Puxa investimento e consumo." },
  { key: "primary_balance", label: "Resultado primário", fmt: (v) => fmtPct(v, 2), upIsGood: true, about: "Receitas menos despesas do governo, sem juros, em % do PIB." },
];

const localIndicators = (city: boolean, debt: boolean): Array<Indicator<LocalEconomy>> => [
  { key: "growth", label: "Crescimento do PIB", fmt: (v) => fmtPct(v), upIsGood: true, about: `Ritmo anual da economia ${city ? "da cidade" : "do estado"}. Pesa na aprovação de quem governa.` },
  { key: "unemployment", label: "Desemprego", fmt: (v) => fmtPct(v), upIsGood: false, about: "Parte da força de trabalho sem ocupação. Cai quando o lugar cresce mais que o país." },
  { key: "income", label: "Renda média", fmt: fmtMoney, upIsGood: true, relative: true, about: "O que ganha por mês, em média, quem trabalha." },
  { key: "gdp_pc", label: "PIB por habitante", fmt: fmtMoney, upIsGood: true, relative: true, about: `Tudo o que ${city ? "a cidade" : "o estado"} produz em um ano, dividido pela população. Lugar mais rico tem orçamento maior.` },
  ...(debt ? [{ key: "debt" as const, label: "Dívida / receita", fmt: (v: number) => fmtPct(v, 0), upIsGood: false, about: v0(city) }] : []),
];
const v0 = (city: boolean) => `Quanto ${city ? "a prefeitura" : "o governo do estado"} deve em relação ao que arrecada em um ano. Abaixo de zero, tem mais dinheiro em caixa do que dívida.`;

/** "R$ 4,2 trilhões", "R$ 801 bilhões", "R$ 96 milhões" */
function fmtGdp(v: number): string {
  if (v >= 1e12) return `R$ ${fmtDec(v / 1e12)} trilhões`;
  if (v >= 1e9) return `R$ ${v >= 1e11 ? fmtNum(v / 1e9) : fmtDec(v / 1e9)} ${v < 2e9 ? "bilhão" : "bilhões"}`;
  return `R$ ${fmtNum(v / 1e6)} milhões`;
}

/** Um indicador com a variação em 12 meses e a linha dos últimos meses. */
function Card<T>({ ind, now, before, values }: { ind: Indicator<T>; now: number; before: number; values: number[] }) {
  const d = ind.relative ? (before ? (now / before - 1) * 100 : 0) : now - before;
  const flat = Math.abs(d) < 0.005;
  const good = ind.upIsGood ? d > 0 : d < 0;
  return (
    <Panel className="eco">
      <div className="eco__top">
        <span>{ind.label}</span>
        {!flat && <em className={good ? "up" : "down"}>{`${d > 0 ? "▲" : "▼"} ${ind.relative ? fmtPct(Math.abs(d)) : fmtDec(Math.abs(d), 2)}`}</em>}
      </div>
      <b className="eco__value mono">{ind.fmt(now)}</b>
      <Sparkline values={values} color={flat ? "var(--apagado)" : good ? "var(--mata)" : "var(--urgente)"} />
      <p>{ind.about}</p>
    </Panel>
  );
}

const signed = (v: number) => `${v > 0 ? "+" : "−"}${fmtDec(Math.abs(v))}`;
/** Quem mais cresce, em relação ao país: "acima do país", "no ritmo do país". */
const versus = (v: number, nat: number) => (Math.abs(v - nat) < 0.25 ? "no ritmo do país" : v > nat ? "acima do país" : "abaixo do país");

/** Economia do país, dos estados e das cidades (sugestão do jogador Pietro Brasil). */
export default async function Page({ params, searchParams }: { params: Promise<{ ano: string }>; searchParams: Promise<{ ver?: string; uf?: string; cidade?: string }> }) {
  const year = Number((await params).ano);
  const q = await searchParams;
  const me = await requireMe(year);
  const { sb } = await getSession();
  const [world, state, { data }] = await Promise.all([
    getWorld(year),
    playerState(year),
    sb.from("economy_snapshots").select("*").eq("world_id", me.worldId).order("month", { ascending: false }).limit(60),
  ]);
  const rows = ((data ?? []) as EconomyRow[]).reverse();
  const e = rows[rows.length - 1];
  const ref = rows.length > 12 ? rows[rows.length - 13] : rows[0];
  const home = canonicalGeo(me.person.municipality);
  const view = q.ver === "estado" || q.ver === "cidade" ? q.ver : "pais";
  const wanted = q.cidade && state.cities?.has(q.cidade) ? q.cidade : null;
  const uf = q.uf && UF_BY_CODE[q.uf] ? q.uf : wanted ? state.cities!.get(wanted)!.uf : me.person.uf;
  const city = wanted && state.cities!.get(wanted)!.uf === uf ? wanted : isMunicipality(home) && state.cities?.get(home)?.uf === uf ? home : (cityChoices(state, uf, { limit: 1 })[0]?.value ?? home);
  const base = `/jogo/${year}/economia`;

  return (
    <>
      <GameHeader
        kicker="O país"
        icon="chart"
        title="Economia"
        lede="O ponto de partida usa números reais do Banco Central, do IBGE e do Tesouro Nacional. Daí em diante, a economia é modelada pelo jogo: juros, gasto público, confiança, choques e o que cada governo entrega."
      />
      <div className="eco-nav">
        <nav className="seg" aria-label="Economia de onde">
          <Link href={base} prefetch={false} className={view === "pais" ? "on" : undefined} aria-current={view === "pais" ? "page" : undefined}>
            País
          </Link>
          <Link href={`${base}?ver=estado&uf=${uf}`} prefetch={false} className={view === "estado" ? "on" : undefined} aria-current={view === "estado" ? "page" : undefined}>
            Estado
          </Link>
          <Link href={`${base}?ver=cidade&uf=${uf}&cidade=${city}`} prefetch={false} className={view === "cidade" ? "on" : undefined} aria-current={view === "cidade" ? "page" : undefined}>
            Cidade
          </Link>
        </nav>
        {view !== "pais" && <StateSelect view={view} uf={uf} base={base} />}
        {view === "cidade" && <CitySelect state={state} uf={uf} city={city} home={home} base={base} />}
      </div>
      {!e ? (
        <Panel>
          <Empty icon="chart" title="Sem dados econômicos ainda" />
        </Panel>
      ) : view === "pais" ? (
        <>
          <div className="hint-band">
            <Icon name="info" size={18} />
            <span>
              Aprovação do governo federal: <b>{fmtPct(world?.gov.approval ?? 0, 0)}</b>. Inflação e desemprego altos derrubam a aprovação e ajudam a oposição nas eleições. Dados de <b>{fmtMonth(e.month)}</b>
              {ref && ref !== e ? <>, comparados a {fmtMonth(ref.month)}</> : null}.
            </span>
          </div>
          <div className="ecogrid">
            {INDICATORS.map((ind) => (
              <Card key={ind.key} ind={ind} now={Number(e[ind.key])} before={Number((ref ?? e)[ind.key])} values={rows.map((r) => Number(r[ind.key]))} />
            ))}
          </div>
          <States state={state} base={base} mine={me.person.uf} />
        </>
      ) : (
        <Local state={state} rows={rows} geo={view === "estado" ? uf : city} base={base} year={year} />
      )}
    </>
  );
}

function StateSelect({ view, uf, base }: { view: string; uf: string; base: string }) {
  const options = Object.values(UF_BY_CODE).map((u) => ({ value: u.code, label: u.name }));
  return <NavSelect label="Estado" value={uf} options={options} hrefFor={Object.fromEntries(options.map((o) => [o.value, `${base}?ver=${view}&uf=${o.value}`]))} />;
}

function CitySelect({ state, uf, city, home, base }: { state: WorldState; uf: string; city: string; home: string; base: string }) {
  const options = cityChoices(state, uf, { include: state.cities?.get(home)?.uf === uf ? home : undefined, limit: 80 });
  if (!options.some((o) => o.value === city)) options.unshift({ value: city, label: state.cities?.get(city)?.name ?? city });
  return <NavSelect label="Cidade" value={city} options={options} hrefFor={Object.fromEntries(options.map((o) => [o.value, `${base}?ver=cidade&uf=${uf}&cidade=${o.value}`]))} />;
}

/** Os 27 estados, do que mais cresce ao que menos cresce. */
function States({ state, base, mine }: { state: WorldState; base: string; mine: string }) {
  const list = stateEconomies(state);
  return (
    <Panel title="Economia dos estados" icon="map" className="mt" aside={<span className="muted small">do que mais cresce ao que menos cresce</span>}>
      <MoreList count={list.length} label="estados">
        <ol className="ecorank">
          {list.map((x, i) => (
            <li key={x.geo}>
              <Link href={`${base}?ver=estado&uf=${x.geo}`} prefetch={false} className={x.geo === mine ? "is-me" : undefined}>
                <span className="ecorank__pos mono">{i + 1}</span>
                <span className="ecorank__who">
                  <b>{UF_BY_CODE[x.geo].name}</b>
                  <span>{fmtMoney(x.gdp_pc)} por habitante</span>
                </span>
                <span className="ecorank__num">
                  <b className={`mono ${x.growth >= 0 ? "is-ok" : "is-bad"}`}>{fmtPct(x.growth)}</b>
                  <span>PIB</span>
                </span>
                <span className="ecorank__num">
                  <b className="mono">{fmtPct(x.unemployment)}</b>
                  <span>desemprego</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </MoreList>
    </Panel>
  );
}

/** A economia de um estado ou de uma cidade. */
function Local({ state, rows, geo, base, year }: { state: WorldState; rows: EconomyRow[]; geo: string; base: string; year: number }) {
  const isCity = isMunicipality(geo);
  const uf = isCity ? state.cities?.get(geo)?.uf ?? "SP" : geo;
  const x = localEconomy(state, geo);
  const nat = localEconomy(state, "BR");
  const hist = localHistory(state, geo, rows);
  const last = hist[hist.length - 1] ?? x;
  const ref = hist.length > 12 ? hist[hist.length - 13] : (hist[0] ?? x);
  const name = isCity ? state.cities?.get(geo)?.name ?? "Cidade" : UF_BY_CODE[uf].name;
  const drivers = localDrivers(state, geo);
  const indicators = isCity ? cityIndicators(state, geo) : null;
  const list = isCity ? [] : cityEconomies(state, uf, 10);
  const ranking = isCity ? null : stateEconomies(state).findIndex((s) => s.geo === uf) + 1;

  // quem governa o lugar
  const governor = isCity ? null : [...state.t.mandates.values()].find((m) => m.office_code === "GOVERNADOR" && m.geo === uf && m.status === "ATIVO");
  const mayor = isCity ? cityNow(state, geo)?.mayor : null;
  const ruler = state.t.persons.get((isCity ? mayor?.personId : governor?.person_id) ?? "");
  const approval = ruler ? publicApproval(state, ruler) : null;
  const rulerName = ruler?.name ?? mayor?.name ?? null;

  return (
    <>
      <div className="hint-band">
        <Icon name="info" size={18} />
        <span>
          <b>{name}</b> {last.growth < 0 ? `encolheu ${fmtPct(Math.abs(last.growth))}` : `cresceu ${fmtPct(last.growth)}`} em 12 meses, {versus(last.growth, nat.growth)} ({fmtPct(nat.growth)})
          {ranking ? `: ${ranking}º lugar entre os estados` : ""}. O que mais move {isCity ? "a cidade" : "o estado"} é {mainSector(x) === "comércio e serviços" ? "o comércio e os serviços" : mainSector(x) === "setor público" ? "o setor público" : `a ${mainSector(x)}`}.{" "}
          {rulerName && (
            <>
              {isCity ? "Prefeitura" : "Governo"}: {ruler ? <Link href={`/jogo/${year}/pessoa/${ruler.id}`} prefetch={false}>{rulerName}</Link> : <b>{rulerName}</b>}
              {approval != null && ruler ? `, ${genderize(approvalLabel(approval), genderOf(ruler))} (${approval}%)` : ""}.
            </>
          )}
        </span>
      </div>
      <div className="ecogrid">
        {localIndicators(isCity, x.debt != null).map((ind) => (
          <Card key={ind.key} ind={ind} now={Number(last[ind.key] ?? 0)} before={Number(ref[ind.key] ?? 0)} values={hist.map((h) => Number(h[ind.key] ?? 0))} />
        ))}
      </div>
      <div className="ecocols mt">
        <Panel title={isCity ? "Retrato da cidade" : "Retrato do estado"} icon="scale">
          <div className="kpis">
            <Kpi label="PIB" value={fmtGdp(x.gdp)} hint="em um ano" />
            <Kpi label="População" value={fmtNum(x.population)} hint="habitantes" />
            <Kpi label="Sabem ler e escrever" value={fmtPct(x.literacy)} hint="de quem tem 15 anos ou mais" />
            <Kpi label="Casas com esgoto" value={fmtPct(x.sewage)} hint="rede ou fossa séptica" />
          </div>
          <h3 className="ecosub">O que produz</h3>
          <MeterRow label="Comércio e serviços" value={x.services} display={fmtPct(x.services, 0)} />
          <MeterRow label="Indústria" value={x.industry} display={fmtPct(x.industry, 0)} />
          <MeterRow label="Agropecuária" value={x.agro} display={fmtPct(x.agro, 0)} />
          <MeterRow label="Setor público" value={x.public} display={fmtPct(x.public, 0)} />
        </Panel>
        <div className="ecocols__side">
          <Panel title={Math.abs(last.growth - nat.growth) < 0.25 ? "O que puxa e o que segura" : last.growth > nat.growth ? "Por que cresce mais que o país" : "Por que cresce menos que o país"} icon="trending">
            {drivers.length ? (
              <ul className="ecodrv">
                {drivers.map((d) => (
                  <li key={d.label}>
                    <span>{d.label}</span>
                    <b className={`mono ${d.pts > 0 ? "is-ok" : "is-bad"}`}>{signed(d.pts)}</b>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Anda no mesmo ritmo do país.</p>
            )}
            <p className="muted small">Em pontos de crescimento. Obras entregues e investimentos {isCity ? "da prefeitura e do governo do estado" : "do governo do estado"} entram na conta por alguns meses.</p>
          </Panel>
          {indicators && (
            <Panel title="Condições da cidade" icon="heart">
              {(Object.keys(INDICATOR_AREAS) as IndicatorArea[]).map((a) => (
                <MeterRow key={a} label={INDICATOR_AREAS[a]} value={indicators[a]} tone={indicators[a] < 45 ? "bad" : indicators[a] >= 70 ? "ok" : undefined} />
              ))}
              <p className="muted small">De 0 a 100, a partir do Censo. Obras e investimentos melhoram cada um.</p>
            </Panel>
          )}
        </div>
      </div>
      {list.length > 0 && (
        <Panel title={`Maiores economias ${ofState(uf)}`} icon="landmark" className="mt">
          <ol className="ecorank">
            {list.map((c, i) => (
              <li key={c.geo}>
                <Link href={`${base}?ver=cidade&uf=${uf}&cidade=${c.geo}`} prefetch={false}>
                  <span className="ecorank__pos mono">{i + 1}</span>
                  <span className="ecorank__who">
                    <b>{c.name}</b>
                    <span>PIB de {fmtGdp(c.gdp)}</span>
                  </span>
                  <span className="ecorank__num">
                    <b className={`mono ${c.growth >= 0 ? "is-ok" : "is-bad"}`}>{fmtPct(c.growth)}</b>
                    <span>PIB</span>
                  </span>
                  <span className="ecorank__num">
                    <b className="mono">{fmtPct(c.unemployment)}</b>
                    <span>desemprego</span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </Panel>
      )}
      <p className="muted small mt">
        {x.known ? "Ponto de partida: IBGE (PIB dos Municípios, Censo 2022 e PNAD Contínua) e Tesouro Nacional." : "Sem dado do IBGE para este lugar: vale a média do estado."} A partir daí, os números são do jogo.
      </p>
    </>
  );
}
