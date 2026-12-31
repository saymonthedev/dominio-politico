import { notFound } from "next/navigation";
import { approvalLabel, AXES, AXIS_INFO, comparePositions, CRIMES, canBeTargeted, dossierLabel, genderize, geoName, publicApproval, type Axis, type Finding, type MandateRow, type NewsRow, type PersonRow, genderOf, officeTitle, stageTitle } from "@dp/engine";
import { NewsList } from "@/components/game/NewsList";
import { Empty, Kpi, Panel, Pill } from "@/components/game/Page";
import { QuickAction } from "@/components/game/QuickAction";
import { Icon } from "@/components/Icon";
import { PersonAvatar, PhotoCredit } from "@/components/PersonAvatar";
import { avatarOf } from "@/lib/avatar";
import { fmtDate } from "@/lib/format";
import { getParties, getSession, partyMap, requireMe, playerState } from "@/lib/game";
import { photoOf } from "@/lib/photos";
import { citiesFor } from "@/lib/sim";

const MANDATE: Record<string, { label: string; tone: "ok" | "gold" | "neutral" }> = {
  ATIVO: { label: "em curso", tone: "ok" },
  FUTURO: { label: "posse marcada", tone: "gold" },
  ENCERRADO: { label: "encerrado", tone: "neutral" },
};

export default async function Page({ params }: { params: Promise<{ ano: string; id: string }> }) {
  const { ano, id } = await params;
  const year = Number(ano);
  const cities = await citiesFor(year);
  const me = await requireMe(year);
  const { sb } = await getSession();
  const [{ data: p }, mQ, nQ, parties, relQ] = await Promise.all([
    sb.from("persons").select("*").eq("world_id", me.worldId).eq("id", id).maybeSingle(),
    sb.from("mandates").select("*").eq("world_id", me.worldId).eq("person_id", id).order("start_on", { ascending: false }),
    sb.from("news_articles").select("*").eq("world_id", me.worldId).contains("person_ids", [id]).order("tick", { ascending: false }).limit(12),
    getParties(me.worldId),
    sb.from("relationships").select("score,interactions").eq("world_id", me.worldId).eq("a_id", me.person.id).eq("b_id", id).maybeSingle(),
  ]);
  if (!p) notFound();
  const person = p as PersonRow;
  const pm = partyMap(parties);
  const party = person.party_id ? pm[person.party_id] : null;
  const mandates = (mQ.data ?? []) as MandateRow[];
  const news = (nQ.data ?? []) as NewsRow[];
  const real = person.kind === "REAL_ACTIVE_AT_SNAPSHOT" || person.kind === "REAL_HISTORICAL";
  const photo = photoOf(person);
  // jogador e parente de jogador: o avatar desenhado sai do mundo em memória (a vida de cada jogador só o dono lê no banco)
  const state = await playerState(year);
  const avatar = avatarOf(state, person);
  const approval = publicApproval(state, person);
  // posições: o que os dois pensam, os projetos e as propostas de campanha de cada um
  const cmp = person.id === me.person.id ? null : comparePositions(me.person.ideology, person.ideology);
  const themes = (xs: Axis[]) => xs.map((x) => AXIS_INFO[x].label.toLowerCase()).join(" e ");
  const bills = [...state.t.bills.values()].filter((b) => b.author_person_id === person.id).slice(-4).reverse();
  const pledges = [...state.t.candidacies.values()].filter((c) => c.person_id === person.id).flatMap((c) => c.campaign.proposals ?? []).slice(-4);
  const isMe = person.id === me.person.id;
  const rel = relQ.data as { score: number; interactions: number } | null;
  const age = Number((await sb.from("worlds").select("game_date").eq("id", me.worldId).maybeSingle()).data?.game_date?.slice(0, 4) ?? year) - person.birth_year;

  return (
    <>
      <div className="phero" style={{ ["--c" as string]: party?.color ?? "var(--planalto-2)" }}>
        <div>
          <PersonAvatar name={person.name} color={party?.color} photo={photo} avatar={avatar} size={photo ? 96 : 76} />
          {photo && <PhotoCredit photo={photo} />}
        </div>
        <div className="phero__text">
          <div className="ghead__kicker">{real ? "Pessoa real · dados públicos do TSE" : person.kind === "PLAYER" ? "Jogador(a)" : "Personagem gerado pelo jogo"}</div>
          <h1>{person.name}</h1>
          <div className="pcard__tags">
            {person.office_code ? <Pill tone="gold">{officeTitle(person.office_code, genderOf(person))}</Pill> : <Pill>{person.role_label ?? stageTitle(person.stage, genderOf(person))}</Pill>}
            {party ? (
              <a href={`/jogo/${year}/partidos/${party.id}`} className="pill" style={{ background: party.color, color: "#fff" }}>
                {party.acronym}
              </a>
            ) : (
              <Pill>sem partido</Pill>
            )}
            <Pill>{person.uf}</Pill>
            {person.status !== "ACTIVE" && <Pill tone="bad">{person.status_note ?? "fora da vida pública"}</Pill>}
          </div>
        </div>
        {!isMe && person.status === "ACTIVE" && person.kind !== "PLAYER" && (
          <div className="phero__actions">
            <QuickAction year={year} action="conversar" params={{ target: person.id }} label="Conversar" tone="ghost" icon="users" />
          </div>
        )}
      </div>

      {real && (
        <div className="hint-band">
          <Icon name="shield" size={18} />
          <span>
            Os fatos do ponto de partida vêm do TSE. Depois disso, a atuação desta pessoa no jogo é <b>simulação</b>. O jogo não atribui a pessoas reais crimes, falas, saúde ou
            vida íntima inventados — por isso ela não pode ser investigada aqui.
          </span>
        </div>
      )}

      <div className="kpis mb">
        <Kpi label="Idade" value={`${age} anos`} />
        <Kpi label="Reputação" value={Math.round(person.reputation)} />
        <Kpi label="Visibilidade" value={Math.round(person.visibility)} />
        {approval != null && <Kpi label="Aprovação no cargo" value={`${approval}%`} hint={genderize(approvalLabel(approval), genderOf(person))} tone={approval >= 55 ? "up" : approval < 40 ? "down" : undefined} />}
        {!isMe && <Kpi label="Sua relação" value={rel ? Math.round(rel.score) : "—"} hint={rel ? `${rel.interactions} conversa(s)` : "vocês ainda não conversaram"} tone={rel ? (rel.score >= 0 ? "up" : "down") : undefined} />}
      </div>

      {!isMe && canBeTargeted(person) && <DossierPanel year={year} person={person} findings={(me.state.findings ?? {})[person.id] ?? []} level={me.state.dossiers?.[person.id] ?? 0} />}

      <div className="ggrid ggrid--main">
        <Panel title="No noticiário" icon="newspaper">
          {news.length ? <NewsList news={news} compact /> : <Empty icon="newspaper" title="Sem notícias recentes" />}
        </Panel>
        <div className="gstack">
          <Panel title="Mandatos" icon="landmark">
            {mandates.length ? (
              <ol className="tline">
                {mandates.map((m) => (
                  <li key={m.id}>
                    <span className="tline__date mono">{m.start_on.slice(0, 4)}–{m.end_on.slice(0, 4)}</span>
                    <span>
                      <b>{officeTitle(m.office_code, genderOf(person))}</b> · {geoName(m.geo, { cities })} <Pill tone={MANDATE[m.status]?.tone}>{MANDATE[m.status]?.label ?? m.status}</Pill>
                      <small className="muted mono" style={{ display: "block" }}>
                        {fmtDate(m.start_on)} → {fmtDate(m.end_on)}
                      </small>
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted small">Nenhum mandato registrado.</p>
            )}
          </Panel>
          <Panel title={cmp ? (real ? "Posição estimada (pelo partido), comparada à sua" : "Posições, comparadas às suas") : "Suas posições"} icon="sliders">
            {cmp && (
              <div className="posx">
                <div className="posx__num">
                  <b className="mono">{cmp.match}%</b>
                  <span className="small">de concordância com você</span>
                </div>
                <p>
                  {cmp.near.length > 0 && cmp.match < 97 && (
                    <>
                      Mais perto em <b>{themes(cmp.near)}</b>.{" "}
                    </>
                  )}
                  {cmp.far.length > 0 ? (
                    <>
                      Mais longe em <b>{themes(cmp.far)}</b>.
                    </>
                  ) : (
                    cmp.match >= 97 ? "Vocês pensam praticamente igual em todos os temas." : "Nenhum tema em que vocês estejam em lados opostos."
                  )}
                </p>
                <div className="posx__key" aria-hidden="true">
                  <span>
                    <i /> {person.name.split(" ")[0]}
                  </span>
                  <span>
                    <i className="is-you" /> você
                  </span>
                </div>
              </div>
            )}
            {AXES.map((ax) => (
              <div key={ax} className="axis">
                <div className="axis__top">
                  <b>{AXIS_INFO[ax].label}</b>
                  <span className="mono">
                    {signed(person.ideology[ax])}
                    {cmp && <small> · você {signed(me.person.ideology[ax])}</small>}
                  </span>
                </div>
                <div className="axis__bar">
                  <i />
                  {cmp && <em className="is-you" style={{ left: `${(me.person.ideology[ax] + 100) / 2}%` }} />}
                  <em style={{ left: `${(person.ideology[ax] + 100) / 2}%` }} />
                </div>
                <div className="axis__ends">
                  <span>{AXIS_INFO[ax].neg}</span>
                  <span>{AXIS_INFO[ax].pos}</span>
                </div>
              </div>
            ))}
          </Panel>
          {(bills.length > 0 || pledges.length > 0) && (
            <Panel title="O que propõe" icon="file">
              <ul className="plist">
                {pledges.map((x, i) => {
                  const mine = me.person.ideology[x.axis as Axis];
                  return (
                    <li key={`c${i}`}>
                      <b>{x.title}</b>
                      <small>
                        proposta de campanha · {AXIS_INFO[x.axis as Axis]?.label.toLowerCase() ?? "geral"}
                        {!isMe && Math.abs(mine) >= 10 && Math.abs(x.value) >= 10 ? (Math.sign(mine) === Math.sign(x.value) ? " · na sua direção" : " · na direção contrária à sua") : ""}
                      </small>
                    </li>
                  );
                })}
                {bills.map((b) => (
                  <li key={b.id}>
                    <b>{b.title}</b>
                    <small>
                      projeto · {b.status === "TRAMITANDO" ? `votação em ${fmtDate(b.vote_on)}` : b.status === "APROVADO" ? "aprovado" : "rejeitado"}
                    </small>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}

const signed = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : "0");

function DossierPanel({ year, person, findings, level }: { year: number; person: PersonRow; findings: Finding[]; level: number }) {
  const proof = findings.filter((f) => f.verified && f.act_id).length;
  return (
    <Panel
      title="Seu dossiê"
      icon="file"
      className="mb"
      aside={
        <span className="pend__actions">
          <QuickAction year={year} action="investigar" params={{ target: person.id }} label={findings.length ? "Aprofundar" : "Levantar informações"} tone="ghost" icon="search" />
          {proof > 0 && <QuickAction year={year} action="denunciar" params={{ target: person.id, authority: "PF" }} label="Denunciar à PF" tone="primary" icon="shield" />}
        </span>
      }
    >
      {findings.length ? (
        <>
          <p className="small" style={{ marginTop: 0 }}>
            Situação: <b>{dossierLabel(level)}</b> ({Math.round(level * 100)}%).
          </p>
          <ul className="findings">
            {[...findings].reverse().slice(0, 6).map((f) => (
              <li key={f.id} className={`finding finding--${f.act_id ? "ok" : f.verified ? "none" : "rumor"}`}>
                <Icon name={f.act_id ? "check" : f.verified ? "shield" : "info"} size={14} />
                <span>
                  {f.text}
                  <small>{f.act_id ? `prova${f.crime ? ` de ${CRIMES[f.crime].label.toLowerCase()}` : ""}` : f.verified ? "nada encontrado" : "pista sem prova"}</small>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="muted small" style={{ margin: 0 }}>
          Você ainda não investigou {person.name}. O levantamento mostra o que de fato aparecer nas fontes — inclusive quando não há nada.
        </p>
      )}
    </Panel>
  );
}
