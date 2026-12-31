import { Ctx, endorseTargets, FAMILY_ACTION_IDS, familyOf, familyState, geoName, monthlyStatement, politicosOf, relativeCampaignViews, roleLabel, type FamilyMember, genderOf, personWord, officeTitle } from "@dp/engine";
import { ActionPanel } from "@/components/ActionPanel";
import { AvatarSvg } from "@/components/Avatar";
import { AvatarEditor } from "@/components/game/AvatarEditor";
import { FamilyCampaigns } from "@/components/game/FamilyCampaigns";
import { GameHeader, Panel } from "@/components/game/Page";
import { actionsFor } from "@/lib/actions-view";
import { avatarCode, defaultAvatar, isAvatarCode, parseAvatar } from "@/lib/avatar-code";
import { fmtMoney } from "@/lib/format";
import { playerState, requireMe } from "@/lib/game";

/**
 * Rosto de cada familiar: o que o jogador escolheu ou, sem escolha, um sorteado pelo personagem e pelo
 * familiar, com cabelo grisalho nos pais e roupa de criança nos pequenos.
 */
function memberAvatar(seed: string, m: FamilyMember, age: number, chosen?: string): string {
  if (chosen && isAvatarCode(chosen)) return chosen;
  const s = parseAvatar(defaultAvatar(`${seed}|${m.id}`, m.female ? "F" : "M"))!;
  if (m.role === "PAI" || m.role === "MAE") s.hairColor = age > 70 ? 6 : 5;
  if (age < 18) Object.assign(s, { facial: 0, glasses: 0, top: 3 });
  if (m.female && (s.facial ?? 0) > 0) s.facial = 0;
  return avatarCode(s);
}

function bondLabel(v: number): [string, string] {
  if (v >= 75) return ["Muito próxima", "ok"];
  if (v >= 50) return ["Próxima", "ok"];
  if (v >= 30) return ["Um pouco distante", "warn"];
  return ["Distante", "bad"];
}

export default async function Page({ params }: { params: Promise<{ ano: string }> }) {
  const year = Number((await params).ano);
  const me = await requireMe(year);
  const state = await playerState(year);
  const p = state.t.persons.get(me.person.id) ?? me.person;
  const st = state.t.person_states.get(me.person.id) ?? me.state;
  const members = familyOf({ world: state.world, date: state.world.game_date }, p, st);
  const faces = familyState(st)?.faces ?? {};
  const now = Number(state.world.game_date.slice(0, 4));
  const kids = members.filter((m) => m.role === "FILHO" && now - m.born < 18).length;
  const statement = kids ? monthlyStatement(new Ctx(state, "view"), p, st) : null;
  const kidsCost = statement?.items.find((i) => i.kind === "FAMILIA")?.amount ?? 0;
  // "corrigir" só aparece para quem tem alguém a corrigir (casou ou teve filho pelo jogo)
  const ctx = new Ctx(state, "view");
  const campaigns = relativeCampaignViews(ctx, p, st);
  const canBack = campaigns.length ? new Set(endorseTargets(ctx, p).map((c) => c.id)) : new Set<string>();
  const actions = actionsFor(state, me.person.id, ["VIDA", "BASE"]).filter(
    // a doação e a agenda em conjunto só aparecem com alguém da família na disputa
    (a) => FAMILY_ACTION_IDS.has(a.id) && (a.id !== "acertar_familia" || !a.reason) && (campaigns.length || (a.id !== "doar_campanha" && a.id !== "campanha_familiar")),
  );
  const order = { CONJUGE: 0, FILHO: 1, MAE: 2, PAI: 3 } as const;
  // clã político: quem da família o jogador lançou (cargo, candidatura ou só a filiação)
  const politicos = politicosOf(st);
  const inPolitics = (m: FamilyMember): { id: string; text: string } | null => {
    const x = politicos[m.id] ? state.t.persons.get(politicos[m.id]) : undefined;
    if (!x) return null;
    if (x.status !== "ACTIVE") return { id: x.id, text: "saiu da vida pública" };
    const party = x.party_id ? state.t.parties.get(x.party_id)?.acronym : null;
    if (x.office_code) return { id: x.id, text: `${officeTitle(x.office_code, genderOf(x))}${x.office_geo && x.office_geo !== "BR" ? ` (${geoName(x.office_geo, state)})` : ""}${party ? ` · ${party}` : ""}` };
    const c = [...state.t.candidacies.values()].find((k) => k.person_id === x.id && ["PRE", "HOMOLOGADA", "SEGUNDO_TURNO"].includes(k.status));
    if (c) return { id: x.id, text: `${c.status === "PRE" ? "pré-candidatura" : "candidatura"} a ${officeTitle(c.office_code, genderOf(x)).toLowerCase()}${party ? ` pelo ${party}` : ""}` };
    return { id: x.id, text: party ? `${personWord("filiado(a)", genderOf(x))} ao ${party}` : "na política" };
  };

  return (
    <>
      <GameHeader kicker="Vida" icon="users" title="Família" lede="Quem está com você fora da política. A convivência descansa e aproxima; a ausência pesa, e no limite o casamento acaba." />
      <div className="ggrid ggrid--main">
        <div className="gstack">
          <Panel title="Sua família" icon="users">
            {members.length ? (
              <ul className="fam">
                {[...members]
                  .sort((a, b) => order[a.role] - order[b.role] || a.born - b.born)
                  .map((m) => {
                    const age = now - m.born;
                    const [label, tone] = bondLabel(m.bond);
                    const face = memberAvatar(me.person.id, m, age, faces[m.id]);
                    return (
                      <li key={m.id} className="fam__card">
                        <span className="fam__face">
                          <AvatarSvg code={face} />
                        </span>
                        <div className="fam__who">
                          <b>{m.name}</b>
                          <span>
                            {roleLabel(m)} · {age <= 0 ? "recém-nascido(a)" : `${age} ${age === 1 ? "ano" : "anos"}`}
                          </span>
                          {(() => {
                            const pol = inPolitics(m);
                            return pol ? (
                              <a className="fam__pol small" href={`/jogo/${year}/pessoa/${pol.id}`}>
                                Na política: {pol.text}
                              </a>
                            ) : null;
                          })()}
                          <div className={`fam__bond is-${tone}`} title={`Proximidade ${Math.round(m.bond)} de 100`}>
                            <i>
                              <em style={{ width: `${Math.max(4, m.bond)}%` }} />
                            </i>
                            <small>{label}</small>
                          </div>
                        </div>
                        <span className="fam__edit">
                          <AvatarEditor year={year} code={face} relative={{ id: m.id, name: m.name, child: age < 18, custom: isAvatarCode(faces[m.id]) }} />
                        </span>
                      </li>
                    );
                  })}
              </ul>
            ) : (
              <p className="muted">Sua família de origem já se foi. Você pode casar e ter filhos nas ações ao lado.</p>
            )}
            {kidsCost < 0 && (
              <p className="muted small mt">
                Despesas com {kids === 1 ? "o filho" : `os ${kids} filhos`} menores de idade: {fmtMoney(Math.abs(kidsCost))} por mês, no fechamento do mês.
              </p>
            )}
          </Panel>
          {campaigns.length > 0 && <FamilyCampaigns year={year} views={campaigns} canBack={canBack} acronyms={new Map([...state.t.parties.values()].map((x) => [x.id, x.acronym]))} />}
        </div>
        <div className="gstack">
          <Panel title="Tempo com a família" icon="heart">
            <ActionPanel year={year} actions={actions} empty="Nada a fazer com a família agora." />
          </Panel>
          <Panel title="Como funciona" icon="info">
            <ul className="bhelp">
              <li>A proximidade cai um pouco todo mês, e mais quando você está muito cansado(a).</li>
              <li>Família próxima ajuda a descansar no fechamento do mês; distante, aumenta o cansaço.</li>
              <li>Se a relação com o cônjuge chegar a zero, vocês se separam.</li>
              <li>Cada filho menor de idade entra nas despesas do mês até os 18 anos.</li>
              <li>Clã político: em cada eleição você pode lançar o cônjuge, os filhos adultos e quem da família já está na política, para qualquer cargo. Parente de prefeito, governador ou presidente não disputa cargo no território de quem governa, salvo a reeleição.</li>
              <li>Quem está na disputa faz agenda própria toda semana. Declarar apoio, doar e fazer agenda em conjunto aceleram a campanha.</li>
              <li>Quando a carreira acabar, ou se você passar o bastão, dá para continuar jogando com um herdeiro da família.</li>
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}
