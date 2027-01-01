import { approvalLabel, OFFICES, geoName, PROPOSAL_RESULT_LABEL, PROPOSAL_STAGE_LABEL, stageProgress, type BillRow, type MandateRow, type PolicyRow, type Proposal, genderOf, officeTitle, cabinetView, budgetView, chamberName, chamberOf, Ctx, isImpeachment, presidentialLine, viceOf, askedBy, asksFor, EMENDA_COTA, emendaKey, enterPersonalDay, executiveMandate, governorCities, governorCityView, houseBillView, investOptions, portfolioView, presidedChamber, stateCityOptions } from "@dp/engine";
import { AmendmentsPanel, HouseBill, PortfolioPanel, StateCitiesPanel, VoteButtons } from "@/components/game/GovernoPanels";
import { VotePanel } from "@/components/game/VotePanel";
import { ShareButton } from "@/components/ShareButton";
import { careerShare, sharePack } from "@/lib/share";
import { ActionPanel } from "@/components/ActionPanel";
import { Empty, GameHeader, Kpi, MeterRow, Panel, Pill } from "@/components/game/Page";
import { QuickAction } from "@/components/game/QuickAction";
import { PersonAvatar } from "@/components/PersonAvatar";
import { PartyChip } from "@/components/ui";
import { actionsFor } from "@/lib/actions-view";
import { fmtDate, fmtPct } from "@/lib/format";
import { daysBetween } from "@/lib/game-view";
import { getParties, getSession, mySubscription, partyMap, playerState, requireMe } from "@/lib/game";
import { photoOf } from "@/lib/photos";
import { citiesFor } from "@/lib/sim";

const MANDATE: Record<string, { label: string; tone: "ok" | "gold" | "neutral" }> = {
  ATIVO: { label: "mandato em curso", tone: "ok" },
  FUTURO: { label: "posse marcada", tone: "gold" },
  ENCERRADO: { label: "encerrado", tone: "neutral" },
};

const POLICY: Record<string, { label: string; tone: "ok" | "bad" | "warn" | "neutral" }> = {
  EM_ANDAMENTO: { label: "em andamento", tone: "warn" },
  CONCLUIDA: { label: "concluída", tone: "ok" },
  ATRASADA: { label: "atrasada", tone: "bad" },
  CANCELADA: { label: "cancelada", tone: "neutral" },
};

const VOTE_LABEL = { SIM: "sim", NAO: "não", ABSTENCAO: "abstenção" } as const;

export default async function Page({ params, searchParams }: { params: Promise<{ ano: string }>; searchParams: Promise<{ cidade?: string }> }) {
  const year = Number((await params).ano);
  const pick = (await searchParams).cidade;
  const cities = await citiesFor(year);
  const me = await requireMe(year);
  const { sb } = await getSession();
  const [state, parties, bQ, mQ, pQ] = await Promise.all([
    playerState(year),
    getParties(me.worldId),
    sb.from("bills").select("*").eq("world_id", me.worldId).order("vote_on", { ascending: false }).limit(60),
    sb.from("mandates").select("*").eq("world_id", me.worldId).eq("person_id", me.person.id).order("start_on", { ascending: false }),
    sb.from("policies").select("*").eq("world_id", me.worldId).eq("owner_person_id", me.person.id).order("started_on", { ascending: false }),
  ]);
  const today = state.world.game_date;
  const gov = state.world.gov;
  const pm = partyMap(parties);
  // o que interessa ao jogador: Câmara e Senado, a Assembleia do estado, a Câmara da cidade e um processo contra ele
  const myChamber = chamberOf(me.person);
  const relevant = (b: BillRow) =>
    b.chamber === "CAMARA" || b.chamber === "SENADO" || b.chamber === myChamber || b.chamber === `ASSEMBLEIA:${me.person.uf}` || b.chamber === `MUNICIPAL:${me.person.municipality}` || b.votes?.impeachment?.target === me.person.id;
  const bills = ((bQ.data ?? []) as BillRow[]).filter(relevant).slice(0, 24);
  const againstMe = bills.find((b) => b.status === "TRAMITANDO" && b.votes?.impeachment?.target === me.person.id);
  const open = bills.filter((b) => b.status === "TRAMITANDO").sort((a, b) => a.vote_on.localeCompare(b.vote_on));
  const done = bills.filter((b) => b.status !== "TRAMITANDO");
  const mandates = (mQ.data ?? []) as MandateRow[];
  const policies = (pQ.data ?? []) as PolicyRow[];
  const actions = actionsFor(state, me.person.id, ["MANDATO"]);
  const canVote = actions.some((a) => a.id === "votar_projeto" && !a.reason);
  const votesHere = (b: BillRow) => canVote && b.chamber === myChamber && b.votes?.impeachment?.target !== me.person.id;
  const colors = Object.fromEntries(parties.map((p) => [p.id, p.color]));
  // secretariado ou ministérios de quem governa
  const meNow = state.t.persons.get(me.person.id) ?? me.person;
  const stNow = state.t.person_states.get(me.person.id) ?? me.state;
  // tudo abaixo vale no dia do jogador (nas rodadas, ele pode estar à frente do mundo)
  const back = enterPersonalDay(state, me.person.id);
  const view = new Ctx(state, "view");
  const cab = cabinetView(view, meNow, stNow);
  // orçamento de investimento do ano (sugestão do jogador Rian Andrade)
  const budget = budgetView(view, meNow, stNow);
  // projetos da Casa do jogador com previsão de placar, pedidos de emenda, cidades do estado e a pasta no governo
  const house = new Map(open.filter((b) => b.chamber === myChamber && !isImpeachment(b)).map((b) => [b.id, houseBillView(view, meNow, b)]));
  const presides = !!presidedChamber(meNow, stNow, view.date);
  const governs = executiveMandate(view, me.person.id);
  const asks = asksFor(view, meNow);
  const myAsks = governs?.office_code === "PREFEITO" ? (stNow.story?.emendas_pedidas ?? []) : null;
  const quota = meNow.office_code && EMENDA_COTA[meNow.office_code] ? { used: Number(stNow.story?.flags[emendaKey(view.date)] ?? 0), total: EMENDA_COTA[meNow.office_code]! } : null;
  const stateCities = governs?.office_code === "GOVERNADOR" ? governorCities(view, meNow, stNow) : [];
  const cityOptions = governs?.office_code === "GOVERNADOR" ? stateCityOptions(view, meNow, stNow) : [];
  const stateCity = cityOptions.length ? (governorCityView(view, meNow, stNow, pick ?? "") ?? governorCityView(view, meNow, stNow, stateCities[0]?.id ?? cityOptions[0].value)) : null;
  const investSizes = stateCity ? investOptions(view, meNow, stNow) : [];
  const portfolio = portfolioView(view, meNow, stNow);
  back?.();
  const portfolioActions = portfolio ? actionsFor(state, me.person.id, ["PASTA"]) : [];
  const base = parties.filter((p) => gov.base_party_ids.includes(p.id));
  const baseSeats = base.reduce((s, p) => s + (p.seats.camara ?? 0), 0);
  const bench = [...parties].filter((p) => (p.seats.camara ?? 0) > 0).sort((a, b) => (b.seats.camara ?? 0) - (a.seats.camara ?? 0));
  const pres = gov.president_id ? state.t.persons.get(gov.president_id) : undefined;
  const presParty = pres?.party_id ? pm[pres.party_id] : undefined;
  const fiscal = gov.fiscal_stance > 0.1 ? "expansionista" : gov.fiscal_stance < -0.1 ? "contracionista" : "neutra";
  // com mais de um mandato em curso (eleito para outro cargo), vale o do cargo de agora
  const running = mandates.filter((m) => m.status === "ATIVO");
  const active = running.find((m) => m.office_code === meNow.office_code && m.geo === meNow.office_geo) ?? running[0] ?? mandates.find((m) => m.status === "FUTURO");
  // linha de sucessão (relato do jogador Tiberio Lima)
  const myVice = active ? viceOf(state, active) : null;
  const line = presidentialLine(state);
  // quem tem cargo (ou ganhou a eleição) compartilha o mandato, com o link de convite da conta
  const [code, sub] =
    meNow.office_code || active
      ? await Promise.all([sb.rpc("referral_code").then((r) => (typeof r.data === "string" ? r.data : null)), mySubscription()])
      : [null, null];
  const shareBase = code ? careerShare(state, meNow, year) : null;
  const sp = code && shareBase ? sharePack(code, shareBase.card, shareBase.text) : null;
  const story = me.state.story;
  const approval = story?.approval ?? null;
  const approvalLog = story?.approval_log ?? [];
  const proposals: Proposal[] = [...(story?.proposals ?? [])].sort((a, b) => Number(a.stage === "FIM") - Number(b.stage === "FIM") || (b.on ?? "").localeCompare(a.on ?? ""));
  const activeProps = proposals.filter((x) => x.stage !== "FIM");

  return (
    <>
      <GameHeader kicker="O país" icon="landmark" title="Governo e Congresso" lede={portfolio ? "A sua pasta no governo, quem comanda o país e o que está em votação." : "Quem governa, a força da base na Câmara e o que está em votação. Com mandato, é aqui que você vota, propõe e fiscaliza."}>
        {sp && <ShareButton share={{ link: sp.link, text: sp.text, story: sp.story }} full={!!sub?.full} label="Compartilhar meu mandato" tone="gold" />}
      </GameHeader>

      <div className="kpis mb">
        <Kpi icon="star" label="Aprovação do governo" value={fmtPct(gov.approval, 0)} tone={gov.approval < 35 ? "warn" : undefined} />
        <Kpi icon="users" label="Base na Câmara" value={`${baseSeats} / 513`} hint={baseSeats >= 257 ? "maioria simples" : "sem maioria"} tone={baseSeats >= 257 ? "up" : "down"} />
        <Kpi icon="coins" label="Postura fiscal" value={fiscal} />
        <Kpi icon="ballot" label="Projetos em pauta" value={open.length} />
      </div>

      <div className="ggrid ggrid--main">
        <div className="gstack">
          {againstMe?.votes.impeachment && (
            <Panel title="Processo de impeachment contra você" icon="alert" tone="gold">
              <div className="imp-alert">
                <p>
                  {chamberName(againstMe.chamber, { cities })} vota em <b>{fmtDate(againstMe.vote_on)}</b>
                  {againstMe.votes.impeachment.stage === "ADMISSIBILIDADE" ? ", decidindo se o processo segue para o Senado" : ""}. Motivos: {againstMe.votes.impeachment.reason}. Para afastar você, são precisos 2/3 da Casa.
                </p>
                <p>
                  Converse com as bancadas e dê espaço no {cab?.title === "Ministérios" ? "ministério" : "secretariado"} a partidos aliados: cada bancada aliada vota menos pelo impeachment. Articulação feita até agora: {againstMe.votes.impeachment.lobby}%.
                </p>
                <QuickAction year={year} action="articular_contra_impeachment" label="Articular votos contra o impeachment" tone="gold" />
              </div>
            </Panel>
          )}
          {portfolio && <PortfolioPanel year={year} view={portfolio} actions={portfolioActions} />}
          {active ? (
            <Panel tone="dark">
              <div className="ehero">
                <div>
                  <div className="ehero__tags">
                    <Pill tone={MANDATE[active.status].tone}>{MANDATE[active.status].label}</Pill>
                  </div>
                  <h2>
                    {officeTitle(active.office_code, genderOf(me.person))} · {geoName(active.geo, { cities })}
                  </h2>
                  <p className="mono">
                    {fmtDate(active.start_on)} → {fmtDate(active.end_on)}
                  </p>
                  {myVice && (
                    <p className="small">
                      Vice na chapa: <b>{myVice.name}</b>
                      {myVice.party_id && pm[myVice.party_id] ? ` (${pm[myVice.party_id].acronym})` : ""}
                    </p>
                  )}
                </div>
                <div className="ehero__count">
                  {active.status === "FUTURO" ? (
                    <>
                      <b>{daysBetween(today, active.start_on)}</b>
                      <span>dias para a posse</span>
                    </>
                  ) : (
                    <>
                      <b>{daysBetween(today, active.end_on)}</b>
                      <span>dias de mandato pela frente</span>
                    </>
                  )}
                </div>
              </div>
            </Panel>
          ) : portfolio ? null : (
            <Panel>
              <Empty icon="landmark" title="Você ainda não tem mandato">
                Ações de governo e de plenário liberam depois da posse. Até lá, acompanhe a pauta e a correlação de forças.
              </Empty>
            </Panel>
          )}

          {me.person.office_code && approval != null && (
            <Panel title="Aprovação popular" icon="users" aside={<Pill tone={approval >= 55 ? "ok" : approval < 42 ? "warn" : undefined}>{approvalLabel(approval)}</Pill>}>
              <div className="apv">
                <div className="apv__big">
                  <b className="mono">{Math.round(approval)}%</b>
                  <span>aprovam o seu mandato</span>
                  <i aria-hidden="true">
                    <em style={{ width: `${approval}%` }} />
                  </i>
                </div>
                <div>
                  <p className="muted small" style={{ marginTop: 0 }}>
                    Sobe com entregas (leis aprovadas, obras, emendas, indicações atendidas) e cai com escândalo, voto contra o eleitorado e promessa esquecida. Na reeleição, pesa direto no voto.
                  </p>
                  {approvalLog.length > 0 && (
                    <ul className="apv__log">
                      {approvalLog.slice(0, 8).map((e, i) => (
                        <li key={i} className={e.delta > 0 ? "up" : e.delta < 0 ? "down" : ""}>
                          <span className="mono">{e.delta > 0 ? `+${e.delta.toFixed(1)}` : e.delta < 0 ? e.delta.toFixed(1) : "·"}</span>
                          <span>{e.cause}</span>
                          <small className="mono">{fmtDate(e.on)}</small>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </Panel>
          )}

          {cab && (
            <Panel title={cab.title} icon="users" aside={<span className="muted small">{cab.cabinet.posts.length} pastas{cab.cabinet.posts.length > cab.base ? ` · ${cab.cabinet.posts.length - cab.base} além das ${cab.base} iniciais` : ""}</span>}>
              <p className="muted small" style={{ marginTop: 0 }}>
                Técnico melhora a gestão; nome do seu partido agrada a direção; indicação de outro partido traz a bancada dele para o lado do governo, nas votações e contra um impeachment. Pasta vaga e máquina inchada pesam na aprovação. Nomeie, crie e extinga pastas nas ações de mandato.
                {cab.draft ? " A equipe inicial é montada na primeira nomeação ou na virada do mês." : ""}
              </p>
              <ul className="cab">
                {cab.cabinet.posts.map((x) => (
                  <li key={x.id} className={x.holder || cab.draft ? undefined : "is-empty"}>
                    <div>
                      <b>{x.name}</b>
                      <small>
                        {x.holder
                          ? `${x.holder} · ${x.kind === "TECNICO" ? "técnico" : x.kind === "PARTIDO" ? "do seu partido" : "indicação aliada"}${x.since ? ` · desde ${fmtDate(x.since)}` : ""}`
                          : cab.draft
                            ? "a definir"
                            : "vaga: nomeie alguém"}
                      </small>
                    </div>
                    <span className="pend__actions">
                      {x.party_id && pm[x.party_id] && <PartyChip party={pm[x.party_id]} />}
                      {x.holder && <QuickAction year={year} action="exonerar_secretario" params={{ pasta: x.id }} label="Exonerar" tone="ghost" />}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {budget && (
            <Panel
              title={`Orçamento de ${budget.year}`}
              icon="coins"
              tone={budget.over > 0 ? "gold" : undefined}
              aside={<span className="muted small">{budget.fmt(budget.total)} para investir no ano</span>}
            >
              <p className="muted small" style={{ marginTop: 0 }}>
                Escolha onde vai a verba de investimento na ação Investir o orçamento. Cada área rende aprovação e nome; insistir na mesma área rende menos. Passar do orçamento põe as contas no vermelho: a aprovação cai todo mês e, no fim do ano, o Tribunal de Contas pode rejeitar as contas.
              </p>
              <div className="pcard__nums" style={{ marginBottom: 12 }}>
                <div>
                  <b>{budget.fmt(budget.spent)}</b>
                  <span>investidos</span>
                </div>
                <div>
                  <b>{budget.fmt(budget.left)}</b>
                  <span>disponíveis</span>
                </div>
                <div>
                  <b style={budget.over > 0 ? { color: "var(--perigo, #c0392b)" } : undefined}>{budget.fmt(budget.over)}</b>
                  <span>acima do orçamento</span>
                </div>
              </div>
              {budget.areas.map((a) => (
                <MeterRow key={a.id} label={a.label} value={budget.total ? Math.min(100, (a.amount / budget.total) * 100) : 0} display={budget.fmt(a.amount)} />
              ))}
              {budget.extra > 0 && (
                <p className="small" style={{ margin: "10px 0 0" }}>
                  O total já soma <b>{budget.fmt(budget.extra)}</b> de emendas e repasses recebidos neste ano.
                </p>
              )}
              {budget.rejectedYear && <p className="small" style={{ margin: "10px 0 0" }}>As contas de {budget.rejectedYear} foram rejeitadas pelo Tribunal de Contas: a oposição pode usar isso num pedido de impeachment.</p>}
            </Panel>
          )}

          {stateCity && <StateCitiesPanel year={year} list={stateCities} city={stateCity} options={cityOptions} sizes={investSizes} />}

          <AmendmentsPanel year={year} mine={myAsks} forMe={asks} quota={quota} />

          {me.person.office_code && (
            <Panel title="Gabinete: propostas" icon="inbox" aside={<span className="muted small">{activeProps.length} em andamento</span>}>
              {proposals.length ? (
                <ul className="gab">
                  {proposals.slice(0, 12).map((x) => (
                    <li key={x.id} className={`gab__item${x.stage === "FIM" ? " is-done" : ""}${x.result === "LEI" || x.result === "INAUGURADA" || x.result === "ATENDIDA" ? " is-win" : x.result && x.result !== "ARQUIVADA" ? " is-loss" : ""}`}>
                      <div className="gab__top">
                        <b>{x.title}</b>
                        <Pill tone={x.stage === "FIM" ? (x.result === "LEI" || x.result === "INAUGURADA" || x.result === "ATENDIDA" ? "ok" : "warn") : "gold"}>
                          {x.stage === "FIM" ? PROPOSAL_RESULT_LABEL[x.result!] : PROPOSAL_STAGE_LABEL[x.stage]}
                        </Pill>
                      </div>
                      <small>
                        {x.kind === "INDICACAO" ? "Indicação" : x.kind === "OBRA" ? "Obra / programa" : "Projeto de lei"} · {x.own ? "ideia sua" : `pedido ${askedBy(x, "de")}`}
                        {x.shared ? " · em coautoria" : ""}
                        {x.amended ? " · com emendas" : ""}
                      </small>
                      {x.stage !== "FIM" && (
                        <div className="gab__bar" aria-label={`Andamento: ${Math.round(stageProgress(x) * 100)}%`}>
                          <i>
                            <em style={{ width: `${Math.round(stageProgress(x) * 100)}%` }} />
                          </i>
                          <span className="mono">{x.next ? `próxima etapa em ${fmtDate(x.next)}` : ""} · chance {Math.round(x.support * 100)}%</span>
                        </div>
                      )}
                      {x.log[0] && <span className="gab__last">{x.log[0].text}</span>}
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty icon="inbox" title="Nenhuma proposta ainda">
                  Com o passar do tempo, moradores, entidades e colegas trazem pedidos ao gabinete. Você também pode apresentar um projeto{governs ? " ou propor uma obra do seu jeito" : ""} nas ações abaixo.
                </Empty>
              )}
            </Panel>
          )}

          {actions.length > 0 && active && (
            <Panel title="Ações de mandato" icon="play">
              <ActionPanel year={year} actions={actions} />
            </Panel>
          )}

          <div id="pauta" className="anchor">
          <Panel title="Em votação" icon="ballot" aside={<span className="muted small">{myChamber && myChamber !== "CAMARA" && myChamber !== "SENADO" ? `Congresso e ${chamberName(myChamber, { cities })}` : "Câmara e Senado"}</span>}>
            {open.length ? (
              <div className="bills">
                {open.map((b) => {
                  const myVote = b.player_votes[me.person.id];
                  const author = b.author_party_id ? pm[b.author_party_id] : undefined;
                  const mine = house.get(b.id);
                  if (mine) return <HouseBill key={b.id} year={year} bill={b} view={mine} myVote={myVote} canVote={votesHere(b)} presides={presides} parties={pm} house={chamberName(b.chamber, { cities })} />;
                  return (
                    <article key={b.id} className="bill">
                      <div className="bill__head">
                        <b>{b.title}</b>
                        <span className="mono">vota em {fmtDate(b.vote_on)}</span>
                      </div>
                      <p>{b.summary}</p>
                      <div className="bill__foot">
                        <span className="pcard__tags">
                          <Pill>{chamberName(b.chamber, { cities })}</Pill>
                          {isImpeachment(b) && <Pill tone="bad">impeachment</Pill>}
                          {author && <PartyChip party={author} />}
                          {!isImpeachment(b) && (
                            <Pill tone={b.gov_position > 0 ? "ok" : b.gov_position < 0 ? "bad" : "neutral"}>
                              governo {b.gov_position > 0 ? "a favor" : b.gov_position < 0 ? "contra" : "liberou"}
                            </Pill>
                          )}
                          {myVote && <Pill tone="gold">seu voto: {VOTE_LABEL[myVote]}</Pill>}
                        </span>
                        {votesHere(b) && <VoteButtons year={year} bill={b.id} myVote={myVote} />}
                      </div>
                      {(b.votes?.panels ?? []).length > 0 && (
                        <details className="vpanels">
                          <summary>Como foi a votação anterior</summary>
                          {(b.votes.panels ?? []).map((pn, i) => (
                            <VotePanel key={i} panel={pn} me={me.person.id} colors={colors} />
                          ))}
                        </details>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <Empty icon="ballot" title="Nenhum projeto em pauta agora">
                Novos projetos entram na pauta com o passar das semanas.
              </Empty>
            )}
          </Panel>
          </div>

          {done.length > 0 && (
            <Panel title="Votações recentes" icon="clock">
              <div className="bills" id="votacoes">
                {done.map((b) => {
                  const total = b.votes.yes + b.votes.no + b.votes.abstain || 1;
                  const panels = [...(b.votes.panels ?? [])].reverse();
                  if (panels.length)
                    return (
                      <article key={b.id} className="bill bill--done">
                        <div className="bill__head">
                          <b>{b.title}</b>
                          <Pill tone={b.status === "APROVADO" ? "ok" : "bad"}>{isImpeachment(b) ? (b.status === "APROVADO" ? "afastado" : "rejeitado") : b.status === "APROVADO" ? "aprovado" : "rejeitado"}</Pill>
                        </div>
                        <div className="vpanels">
                          <VotePanel panel={panels[0]} me={me.person.id} colors={colors} />
                          {panels.length > 1 && (
                            <details>
                              <summary>Votação anterior: {panels[1].house}</summary>
                              {panels.slice(1).map((pn, i) => (
                                <VotePanel key={i} panel={pn} me={me.person.id} colors={colors} />
                              ))}
                            </details>
                          )}
                        </div>
                      </article>
                    );
                  return (
                    <article key={b.id} className="bill bill--done">
                      <div className="bill__head">
                        <b>{b.title}</b>
                        <Pill tone={b.status === "APROVADO" ? "ok" : "bad"}>{b.status === "APROVADO" ? "aprovado" : "rejeitado"}</Pill>
                      </div>
                      <div className="vote-split" aria-label={`${b.votes.yes} sim, ${b.votes.no} não, ${b.votes.abstain} abstenções`}>
                        <span className="y" style={{ flex: b.votes.yes / total }} />
                        <span className="n" style={{ flex: b.votes.no / total }} />
                        <span className="a" style={{ flex: b.votes.abstain / total }} />
                      </div>
                      <small className="mono muted">
                        {b.votes.yes} sim · {b.votes.no} não · {b.votes.abstain} abst. · {fmtDate(b.vote_on)}
                      </small>
                    </article>
                  );
                })}
              </div>
            </Panel>
          )}
        </div>

        <div className="gstack">
          {pres && (
            <Panel title="Presidência" icon="flag">
              <a className="presbox" href={`/jogo/${year}/pessoa/${pres.id}`} style={{ textDecoration: "none" }}>
                <PersonAvatar name={pres.name} color={presParty?.color} photo={photoOf(pres)} size={52} />
                <div>
                  <b style={{ color: "var(--tinta)" }}>{pres.name}</b>
                  <span>{presParty ? `${presParty.acronym} · ` : ""}aprovação de {fmtPct(gov.approval, 0)}</span>
                </div>
              </a>
              <MeterRow label="Aprovação" value={gov.approval} tone={gov.approval >= 40 ? "ok" : "bad"} goal={50} />
              <div className="linhasuc">
                <h3>Linha de sucessão</h3>
                <ol>
                  {line.map((x) => (
                    <li key={x.role}>
                      <span>{x.role}</span>
                      <b>
                        {x.name ? x.person_id ? <a href={`/jogo/${year}/pessoa/${x.person_id}`}>{x.name}</a> : x.name : "vago"}
                        {x.party && <small> {x.party}</small>}
                      </b>
                    </li>
                  ))}
                </ol>
                <p>Se quem preside o país sair, assume o primeiro da lista, até o fim do mandato. Depois deles, vem quem preside o Supremo.</p>
              </div>
            </Panel>
          )}

          <Panel title="Base do governo" icon="users">
            <div className="seatbar" aria-label="Base e demais bancadas">
              {bench.map((p) => (
                <span
                  key={p.id}
                  style={{ flex: p.seats.camara ?? 0, background: gov.base_party_ids.includes(p.id) ? p.color : "var(--rebaixada)" }}
                  title={`${p.acronym}: ${p.seats.camara}`}
                />
              ))}
            </div>
            <p className="muted small">
              {baseSeats} de 513 deputados ({fmtPct((baseSeats / 513) * 100, 0)}). Maioria simples: 257; emenda constitucional: 308.
            </p>
            <div className="pcard__tags">
              {base.map((p) => (
                <PartyChip key={p.id} party={p} href={`/jogo/${year}/partidos/${p.id}`} />
              ))}
            </div>
          </Panel>

          {policies.length > 0 && (
            <Panel title="Suas políticas" icon="briefcase">
              <ul className="agenda">
                {policies.map((p) => (
                  <li key={p.id} className="req">
                    <div>
                      <b>{p.title}</b>
                      <span className="mono">
                        {fmtDate(p.started_on)} → {fmtDate(p.completes_on)}
                      </span>
                    </div>
                    <Pill tone={POLICY[p.status]?.tone}>{POLICY[p.status]?.label ?? p.status}</Pill>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <Panel title="Bancadas" icon="landmark">
            <div className="benches">
              {bench.map((p) => (
                <a key={p.id} href={`/jogo/${year}/partidos/${p.id}`} className="bench" style={{ ["--c" as string]: p.color }}>
                  <span className="bench__name">{p.acronym}</span>
                  <i>
                    <em style={{ width: `${((p.seats.camara ?? 0) / (bench[0]?.seats.camara || 1)) * 100}%` }} />
                  </i>
                  <b className="mono">{p.seats.camara}</b>
                  <small className="mono">{p.seats.senado ?? 0} sen.</small>
                </a>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
