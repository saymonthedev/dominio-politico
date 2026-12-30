import { notFound } from "next/navigation";
import { PartyMark } from "@/components/PartyMark";
import { AXES, AXIS_INFO, Ctx, ENTRY_CULTURE_LABEL, executiveView, isPresident, partyPostOf, slateDeadline, slateView, spectrumLabel, supportView, UFS, type FactionRow, type PersonRow, genderOf, personWord, officeTitle } from "@dp/engine";
import { ActionPanel } from "@/components/ActionPanel";
import { actionsFor } from "@/lib/actions-view";
import { Kpi, MeterRow, Panel, Pill } from "@/components/game/Page";
import { ExecutivePanel, InternalSupportPanel, SlatePanel } from "@/components/game/PartyCommand";
import { QuickAction } from "@/components/game/QuickAction";
import { PersonAvatar } from "@/components/PersonAvatar";
import { avatarOf } from "@/lib/avatar";
import { fmtMoney, fmtNum } from "@/lib/format";
import { partyFits } from "@/lib/game-view";
import { getParties, getSession, playerState, requireMe } from "@/lib/game";
import { photoOf } from "@/lib/photos";

const KIND: Record<string, { label: string; tone: "ok" | "gold" | "neutral" }> = {
  REAL_ACTIVE_AT_SNAPSHOT: { label: "pessoa real", tone: "ok" },
  REAL_HISTORICAL: { label: "pessoa real", tone: "ok" },
  PLAYER: { label: "jogador(a)", tone: "gold" },
  FICTIONAL_GENERATED: { label: "personagem do jogo", tone: "neutral" },
};

export default async function Page({ params }: { params: Promise<{ ano: string; id: string }> }) {
  const { ano, id } = await params;
  const year = Number(ano);
  const me = await requireMe(year);
  const party = (await getParties(me.worldId)).find((p) => p.id === id);
  if (!party) notFound();
  const { sb } = await getSession();
  const [facQ, peopleQ, playersQ, state] = await Promise.all([
    sb.from("factions").select("*").eq("world_id", me.worldId).eq("party_id", id),
    sb.from("persons").select("*").eq("world_id", me.worldId).eq("party_id", id).eq("status", "ACTIVE").order("tier").order("reputation", { ascending: false }).limit(48),
    // jogadores filiados (você primeiro): personagens fictícios também fazem parte do partido
    sb.from("persons").select("*").eq("world_id", me.worldId).eq("party_id", id).eq("status", "ACTIVE").eq("kind", "PLAYER").limit(24),
    playerState(year),
  ]);
  const factions = (facQ.data ?? []) as FactionRow[];
  const players = ((playersQ.data ?? []) as PersonRow[]).sort((a, b) => Number(b.id === me.person.id) - Number(a.id === me.person.id) || b.reputation - a.reputation);
  const people = [...players, ...((peopleQ.data ?? []) as PersonRow[]).filter((p) => p.kind !== "PLAYER")];
  const topUfs = [...UFS].sort((a, b) => (party.territory[b.code] ?? 0) - (party.territory[a.code] ?? 0)).slice(0, 8);
  const fit = partyFits(state, state.t.persons.get(me.person.id) ?? me.person, me.state).find((f) => f.party.id === id);
  const mine = me.person.party_id === id;
  const self = state.t.persons.get(me.person.id) ?? me.person;
  const post = mine ? partyPostOf(state, self, me.state) : null;
  const command = post ? actionsFor(state, me.person.id, ["COMANDO"]) : [];
  // quem dirige vê o próprio apoio; quem preside, também a chapa e a executiva
  const support = post ? supportView(state, self, me.state) : null;
  const slate = isPresident(post?.level) ? slateView(new Ctx(state, "view"), self, me.state) : null;
  const executive = slate ? executiveView(state, self, me.state) : null;

  return (
    <>
      <div className="phero" style={{ ["--c" as string]: party.color }}>
        <PartyMark party={party} year={year} size={84} />
        <div className="phero__text">
          <div className="ghead__kicker">Partido · nº {party.number}</div>
          <h1>{party.name}</h1>
          <div className="pcard__tags">
            <Pill>{spectrumLabel(party.ideology)}</Pill>
            {party.federation_name && <Pill tone="sim">{party.federation_name}</Pill>}
            {party.gov_alignment === 1 ? <Pill tone="ok">base do governo</Pill> : party.gov_alignment === -1 ? <Pill tone="warn">oposição</Pill> : null}
            {mine && <Pill tone="gold">seu partido</Pill>}
            {party.founder_id && <Pill tone="sim">fundado na simulação</Pill>}
          </div>
        </div>
        <div className="phero__actions">
          {party.president_id === me.person.id && (
            <a className="ui-btn ui-btn--gold ui-btn--sm" href={`/jogo/${year}/meu-partido`}>
              <span>Gerenciar</span>
            </a>
          )}
          <QuickAction year={year} action="investigar_partido" params={{ party: party.id }} label="Investigar as contas" tone="ghost" icon="search" />
          {!mine && <QuickAction year={year} action="reuniao_partidaria" params={{ party: party.id }} label="Ir à reunião aberta" tone="ghost" icon="users" />}
          {!me.person.party_id && <QuickAction year={year} action="pedir_filiacao" params={{ party: party.id }} label="Pedir filiação" tone="gold" icon="flag" />}
        </div>
      </div>
      {party.description && <p className="muted mb">{party.description}</p>}

      <div className="kpis mb">
        <Kpi icon="users" label="Deputados federais" value={party.seats.camara ?? 0} />
        <Kpi icon="landmark" label="Senadores" value={party.seats.senado ?? 0} />
        <Kpi icon="flag" label="Governos estaduais" value={party.seats.governos ?? 0} />
        <Kpi icon="users" label="Filiados (estimativa)" value={fmtNum(party.members)} />
        {fit && <Kpi icon="sliders" label="Afinidade com você" value={`${Math.round(fit.affinity * 100)}%`} />}
      </div>

      <div className="ggrid ggrid--main">
        <div className="gstack">
          {support && <InternalSupportPanel v={support} party={party.acronym} />}
          {post && (
            <Panel title="Comando do partido" icon="flag" tone="gold" aside={<Pill tone="gold">{post.label}</Pill>}>
              <ActionPanel year={year} actions={command} empty="Nada para comandar agora." />
            </Panel>
          )}
          {slate && <SlatePanel slate={slate} deadline={slateDeadline(state)} year={year} />}

          <Panel title="Quadros conhecidos" icon="users" aside={<span className="muted small">{players.length ? `${players.length} jogador(es) e ` : ""}{people.length - players.length} mais influentes</span>}>
            <div className="people">
              {people.map((p) => (
                <a key={p.id} className="person" href={`/jogo/${year}/pessoa/${p.id}`}>
                  <PersonAvatar name={p.name} color={party.color} photo={photoOf(p)} avatar={avatarOf(state, p)} size={40} />
                  <div>
                    <b>{p.name}</b>
                    <span>
                      {p.office_code ? officeTitle(p.office_code, genderOf(p)) : p.role_label ?? personWord("filiado(a)", genderOf(p))} · {p.uf}
                    </span>
                    <Pill tone={p.id === me.person.id ? "gold" : KIND[p.kind]?.tone}>{p.id === me.person.id ? (post ? `você · ${post.label}` : "você") : KIND[p.kind]?.label ?? p.kind}</Pill>
                  </div>
                </a>
              ))}
            </div>
          </Panel>

          <Panel title="Alas internas" icon="sliders">
            <div className="factions">
              {factions.map((f) => (
                <div key={f.id} className="faction">
                  <div className="faction__top">
                    <b>{f.name}</b>
                    <span className="mono">{Math.round(f.strength * 100)}%</span>
                  </div>
                  <MeterRow label="força dentro do partido" value={f.strength * 100} tone="sim" />
                  {mine && <QuickAction year={year} action="aproximar_faccao" params={{ faction: f.id }} label="Aproximar-se desta ala" tone="ghost" />}
                </div>
              ))}
            </div>
          </Panel>
        </div>

        <div className="gstack">
          {executive && <ExecutivePanel rows={executive} year={year} color={party.color} />}
          <Panel title="Como entrar" icon="flag">
            <p className="small" style={{ marginTop: 0 }}>{ENTRY_CULTURE_LABEL[party.entry_culture]}</p>
            {fit && !me.person.party_id && <MeterRow label="Chance de aprovar sua filiação agora" value={fit.chance * 100} tone="ok" />}
            <MeterRow label="Disciplina da bancada" value={party.discipline * 100} />
            <MeterRow label="Integridade (muda com a partida)" value={party.integrity * 100} tone={party.integrity < 0.4 ? "bad" : "ok"} />
            <MeterRow label="Reputação" value={party.reputation} tone="sim" />
            <p className="muted small mt">Caixa do partido: {fmtMoney(party.cash)}</p>
          </Panel>

          <Panel title="Onde é forte" icon="map">
            {topUfs.map((u) => (
              <MeterRow key={u.code} label={u.name} value={(party.territory[u.code] ?? 0) * 100} />
            ))}
          </Panel>

          <Panel title="Posições (calibração do jogo)" icon="sliders">
            {AXES.map((ax) => (
              <div key={ax} className="axis">
                <div className="axis__top">
                  <b>{AXIS_INFO[ax].label}</b>
                  <span className="mono">{party.ideology[ax] > 0 ? `+${party.ideology[ax]}` : party.ideology[ax]}</span>
                </div>
                <div className="axis__bar">
                  <i />
                  <em style={{ left: `${(party.ideology[ax] + 100) / 2}%`, background: party.color }} />
                </div>
                <div className="axis__ends">
                  <span>{AXIS_INFO[ax].neg}</span>
                  <span>{AXIS_INFO[ax].pos}</span>
                </div>
              </div>
            ))}
          </Panel>
        </div>
      </div>
    </>
  );
}

