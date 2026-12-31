import { ACHIEVEMENTS, approvalLabel, careerScore, genderize, geoName, OFFICES, genderOf, officeTitle, publicApproval, stageTitle, UF_BY_CODE, type OfficeCode } from "@dp/engine";
import { MoreList } from "@/components/game/MoreList";
import { Empty, GameHeader, Panel, Pill } from "@/components/game/Page";
import { NavSelect } from "@/components/NavSelect";
import { PersonAvatar } from "@/components/PersonAvatar";
import { avatarOf } from "@/lib/avatar";
import { playerState, requireMe } from "@/lib/game";
import { fmtMoney } from "@/lib/format";
import { photoOf } from "@/lib/photos";
import { citiesFor } from "@/lib/sim";

/** Cargos da lista de aprovação, do mais alto ao mais local. */
const OFFICE_ORDER: OfficeCode[] = ["PRESIDENTE", "GOVERNADOR", "SENADOR", "PREFEITO", "DEP_FEDERAL", "DEP_ESTADUAL", "VEREADOR"];
/** Os cargos com muita gente abrem no estado de quem joga. */
const CROWDED = new Set<OfficeCode>(["DEP_FEDERAL", "DEP_ESTADUAL", "VEREADOR"]);
const OFFICE_PLURAL: Record<OfficeCode, string> = {
  PRESIDENTE: "Presidência",
  GOVERNADOR: "Governos estaduais",
  SENADOR: "Senado",
  PREFEITO: "Prefeituras",
  DEP_FEDERAL: "Câmara dos Deputados",
  DEP_ESTADUAL: "Assembleias Legislativas",
  VEREADOR: "Câmaras Municipais",
};
const MAX_ROWS = 100;

/** Ranking dos jogadores do mundo (conquistas, cargo atual e reputação) e a aprovação de cada político com mandato. */
export default async function Page({ params, searchParams }: { params: Promise<{ ano: string }>; searchParams: Promise<{ cargo?: string; uf?: string }> }) {
  const year = Number((await params).ano);
  const q = await searchParams;
  const me = await requireMe(year);
  const [state, cities] = await Promise.all([playerState(year), citiesFor(year)]);
  const rows = [...state.t.persons.values()]
    .filter((p) => p.kind === "PLAYER" && p.status === "ACTIVE")
    .map((p) => {
      const st = state.t.person_states.get(p.id);
      const party = p.party_id ? state.t.parties.get(p.party_id) : undefined;
      return { p, party, score: careerScore(p, st), achs: Object.keys(st?.achievements ?? {}).length };
    })
    .sort((a, b) => b.score - a.score || b.p.reputation - a.p.reputation);
  const mine = rows.findIndex((r) => r.p.id === me.person.id);
  // mural de apoiadores: quem mais doou para campanhas de outros jogadores nas eleições em curso
  const backers = new Map<string, { id: string; name: string; total: number; to: Set<string> }>();
  for (const c of state.t.candidacies.values()) {
    for (const s of c.campaign.supporters ?? []) {
      const b = backers.get(s.id) ?? { id: s.id, name: s.name, total: 0, to: new Set<string>() };
      b.total += s.amount;
      b.to.add(c.person_id);
      backers.set(s.id, b);
    }
  }
  const mural = [...backers.values()].sort((a, b) => b.total - a.total).slice(0, 10);

  // aprovação de cada político com mandato, por cargo e estado
  const inOffice = [...state.t.persons.values()].filter((p) => p.office_code && p.status === "ACTIVE");
  const offices = OFFICE_ORDER.filter((o) => inOffice.some((p) => p.office_code === o));
  const office: OfficeCode | undefined = offices.find((o) => o === q.cargo) ?? offices.find((o) => o === "GOVERNADOR") ?? offices.find((o) => o === "PREFEITO") ?? offices[0];
  const uf = !office || office === "PRESIDENTE" ? "" : q.uf === "todos" ? "" : q.uf && UF_BY_CODE[q.uf] ? q.uf : CROWDED.has(office) ? me.person.uf : "";
  const rated = inOffice
    .filter((p) => p.office_code === office && (!uf || p.uf === uf))
    .map((p) => ({ p, v: publicApproval(state, p) ?? 0 }))
    .sort((a, b) => b.v - a.v || a.p.name.localeCompare(b.p.name));
  const mean = rated.length ? Math.round(rated.reduce((a, r) => a + r.v, 0) / rated.length) : 0;
  const href = (o: OfficeCode, u: string) => `?cargo=${o}&uf=${u || "todos"}#aprovacao`;
  const officeOptions = offices.map((o) => ({ value: o, label: OFFICE_PLURAL[o] }));
  const ufOptions = [{ value: "", label: "Todo o país" }, ...Object.values(UF_BY_CODE).map((u) => ({ value: u.code, label: u.name }))];

  return (
    <>
      <GameHeader
        kicker="O país"
        icon="star"
        title="Ranking"
        lede={`Os jogadores deste mundo, pelos pontos de carreira: conquistas, cargo atual e reputação. Mais abaixo, a aprovação de cada político. ${mine >= 0 ? `Você está em ${mine + 1}º de ${rows.length}.` : ""}`}
      />
      <Panel title="Jogadores" icon="users" aside={<span className="muted small">{ACHIEVEMENTS.length} conquistas possíveis</span>}>
        {rows.length ? (
          <ol className="rank">
            {rows.map((r, i) => (
              <li key={r.p.id} className={r.p.id === me.person.id ? "is-me" : ""}>
                <span className="rank__pos mono">{i + 1}</span>
                <PersonAvatar name={r.p.name} color={r.party?.color} avatar={avatarOf(state, r.p)} size={38} />
                <div className="rank__who">
                  <b>{r.p.name}</b>
                  <span>
                    {r.p.office_code ? officeTitle(r.p.office_code, genderOf(r.p)) : stageTitle(r.p.stage, genderOf(r.p))} · {r.party?.acronym ?? "sem partido"} · {r.p.uf}
                  </span>
                </div>
                <Pill tone="sim">{r.achs} conquistas</Pill>
                <b className="rank__score mono">{r.score}</b>
              </li>
            ))}
          </ol>
        ) : (
          <Empty icon="users" title="Nenhum jogador ainda" />
        )}
      </Panel>
      <div id="aprovacao" className="vmap-anchor">
        <Panel title="Aprovação de cada político" icon="chart" className="mt" aside={rated.length ? <span className="muted small">média: {mean}%</span> : undefined}>
          {office ? (
            <>
              <div className="aprov__filters">
                <NavSelect label="Cargo" value={office} options={officeOptions} hrefFor={Object.fromEntries(officeOptions.map((o) => [o.value, href(o.value as OfficeCode, CROWDED.has(o.value as OfficeCode) ? uf || me.person.uf : uf)]))} />
                {office !== "PRESIDENTE" && <NavSelect label="Estado" value={uf} options={ufOptions} hrefFor={Object.fromEntries(ufOptions.map((o) => [o.value, href(office, o.value)]))} />}
              </div>
              {rated.length ? (
                <MoreList count={Math.min(rated.length, MAX_ROWS)} label="nomes">
                  <ul className="aprov">
                    {rated.slice(0, MAX_ROWS).map(({ p, v }) => {
                      const party = p.party_id ? state.t.parties.get(p.party_id) : undefined;
                      return (
                        <li key={p.id}>
                          <a href={`/jogo/${year}/pessoa/${p.id}`} className={p.id === me.person.id ? "is-me" : undefined}>
                            <PersonAvatar name={p.name} color={party?.color} photo={photoOf(p)} avatar={avatarOf(state, p)} size={38} />
                            <span className="aprov__who">
                              <b>{p.name}</b>
                              <span>
                                {party?.acronym ?? "sem partido"} · {p.office_geo && p.office_geo !== "BR" ? geoName(p.office_geo, { cities }) : p.uf}
                              </span>
                            </span>
                            <span className={`aprov__val ${v >= 55 ? "is-ok" : v < 40 ? "is-bad" : ""}`} title={genderize(approvalLabel(v), genderOf(p))}>
                              <b className="mono">{v}%</b>
                              <i aria-hidden="true">
                                <em style={{ width: `${v}%` }} />
                              </i>
                            </span>
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </MoreList>
              ) : (
                <p className="muted small" style={{ margin: 0 }}>
                  Ninguém com este cargo neste estado agora.
                </p>
              )}
              <p className="muted small mt" style={{ marginBottom: 0 }}>
                {rated.length > MAX_ROWS ? `Mostrando os ${MAX_ROWS} mais bem avaliados de ${rated.length}. ` : ""}
                Aprovação simulada pelo jogo: sai da reputação, dos escândalos, da economia (para quem governa) e do momento do mandato, e muda mês a mês. Quem está no cargo leva essa aprovação para a urna.
              </p>
            </>
          ) : (
            <Empty icon="chart" title="Ninguém com mandato agora" />
          )}
        </Panel>
      </div>
      <Panel title="Mural de apoiadores" icon="heart" className="mt">
        {mural.length ? (
          <ul className="mural">
            {mural.map((b) => (
              <li key={b.id}>
                <PersonAvatar name={b.name} avatar={avatarOf(state, state.t.persons.get(b.id))} size={34} />
                <span className="mural__who">
                  <b>{b.name}</b>
                  <small>
                    apoiou {b.to.size === 1 ? "1 campanha" : `${b.to.size} campanhas`}:{" "}
                    {[...b.to].map((id) => state.t.persons.get(id)?.name ?? "jogador").join(", ")}
                  </small>
                </span>
                <b className="mono">{fmtMoney(b.total)}</b>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small" style={{ margin: 0 }}>
            Ninguém doou para a campanha de outro jogador nesta eleição. Em período eleitoral, a ação &ldquo;Doar para a campanha de outro jogador&rdquo; aparece em Carreira.
          </p>
        )}
      </Panel>
    </>
  );
}
