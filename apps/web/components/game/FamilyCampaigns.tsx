import { genderOf, officeTitle, type RelativeCampaignView } from "@dp/engine";
import { fmtDate, fmtMoney } from "@/lib/format";
import { MeterRow, Panel, Pill } from "./Page";
import { QuickAction } from "./QuickAction";

const pct = (v: number) => `${(Math.round(v * 1000) / 10).toLocaleString("pt-BR")}%`;

const STATUS = {
  PRE: { label: "pré-candidatura", tone: "gold" },
  HOMOLOGADA: { label: "na disputa", tone: "ok" },
  SEGUNDO_TURNO: { label: "2º turno", tone: "sim" },
} as const;

/** Como está a disputa hoje: a posição na chapa (proporcional) ou a última pesquisa (majoritária). */
function standing(v: RelativeCampaignView, party: string): string {
  if (v.projection) {
    const p = v.projection;
    return p.partySeats > 0 ? `${p.position}º lugar na chapa do ${party}, que deve fazer ${p.partySeats} ${p.partySeats === 1 ? "cadeira" : "cadeiras"}. Chance ${p.chance} de vaga.` : `${p.position}º lugar na chapa do ${party}, que ainda não faz nenhuma cadeira na projeção.`;
  }
  return v.poll === null ? "Ainda sem pesquisa divulgada para esta disputa." : `${v.poll.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% na última pesquisa.`;
}

/**
 * Campanhas da família (sugestões dos jogadores João Vitor e Igor Rodrigues): a agenda que cada parente
 * faz sozinho, como está na disputa e o que o jogador pode fazer para ajudar.
 */
export function FamilyCampaigns({ year, views, canBack, acronyms }: { year: number; views: RelativeCampaignView[]; canBack: ReadonlySet<string>; acronyms: Map<string, string> }) {
  return (
    <Panel title="Campanhas da família" icon="flag">
      <ul className="fcamp">
        {views.map((v) => {
          const party = acronyms.get(v.cand.party_id) ?? "partido";
          const status = STATUS[v.cand.status as keyof typeof STATUS] ?? STATUS.PRE;
          const c = v.cand.campaign;
          return (
            <li key={v.cand.id} className="fcamp__card">
              <div className="fcamp__top">
                <div>
                  <a href={`/jogo/${year}/pessoa/${v.person.id}`}>{v.person.name}</a>
                  <small>
                    {v.role} · {officeTitle(v.cand.office_code, genderOf(v.person))}
                    {v.cand.geo === "BR" ? "" : ` (${v.place})`} em {v.election.year} · {party}
                  </small>
                </div>
                <Pill tone={status.tone}>{status.label}</Pill>
              </div>
              <p className="fcamp__now">{standing(v, party)}</p>
              <MeterRow label="Eleitores que conhecem o nome" value={v.reach * 100} display={pct(v.reach)} />
              <MeterRow label="Dinheiro para uma campanha competitiva" value={v.funded * 100} display={fmtMoney(c.budget)} tone="gold" hint={v.cand.status === "PRE" ? "O fundo do partido entra depois da convenção." : undefined} />
              {c.agenda?.length ? (
                <ol className="fcamp__agenda">
                  {[...c.agenda].reverse().slice(0, 3).map((a) => (
                    <li key={a.on + a.text}>
                      <time dateTime={a.on}>{fmtDate(a.on)}</time> {a.text}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="muted small">A agenda começa na pré-campanha, em {fmtDate(v.election.calendar.preCampaignStart)}.</p>
              )}
              <div className="fcamp__acts">
                {v.open && <QuickAction year={year} action="campanha_familiar" params={{ campanha: v.cand.id }} label="Fazer campanha junto" tone="gold" icon="megaphone" />}
                {v.backed ? <Pill tone="ok">com o seu apoio declarado</Pill> : canBack.has(v.cand.id) && <QuickAction year={year} action="declarar_apoio" params={{ candidatura: v.cand.id }} label="Declarar apoio" tone="ghost" icon="heart" />}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="muted small">Cada parente faz agenda própria toda semana, da pré-campanha à votação. Apoio declarado, dinheiro no caixa e agenda junto aceleram a campanha. Para doar, use a ação ao lado.</p>
    </Panel>
  );
}
