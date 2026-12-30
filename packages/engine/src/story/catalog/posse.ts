import { formatDatePt } from "../../calendar";
import { geoName } from "../../elections";
import { genderOf, officeTitle } from "../../gender";
import { isExecutive, leaveOtherMandates, setPresident } from "../../sucessao";
import type { MandateRow } from "../../types";
import type { StoryCtx } from "../context";
import type { EventDef } from "../def";
import type { Binding } from "../types";

/**
 * Eleito para um cargo menor que o de agora (deputado que vira prefeito, por exemplo): a Constituição não
 * deixa acumular mandatos, e quem escolhe com qual fica é o jogador. Antes, ele ficava com os dois e a
 * tela seguia mostrando o antigo. Marcado pela posse (elections.ts) e pela conferência da semana
 * (sucessao.ts).
 */
function pair(c: StoryCtx, b: Binding | undefined): { next: MandateRow; now: MandateRow } | null {
  const next = b?.novo ? c.ctx.t.mandates.get(String(b.novo)) : undefined;
  const now = b?.atual ? c.ctx.t.mandates.get(String(b.atual)) : undefined;
  if (!next || !now || next.status !== "ATIVO" || now.status !== "ATIVO" || next.person_id !== c.p.id || now.person_id !== c.p.id) return null;
  return { next, now };
}

const title = (c: StoryCtx, m: MandateRow) => officeTitle(m.office_code, genderOf(c.p)).toLowerCase();
const where = (c: StoryCtx, m: MandateRow) => (m.office_code === "PRESIDENTE" ? "" : ` (${geoName(m.geo, c.ctx.s)})`);

const posse_dois_mandatos: EventDef = {
  id: "posse_dois_mandatos",
  kind: "DECISAO",
  tags: ["MANDATO"],
  chained: true,
  milestone: true,
  expires: 15,
  when: (c, b) => (pair(c, b) ? b! : null),
  valid: (c, b) => !!pair(c, b),
  render: (c, b) => {
    const m = pair(c, b);
    if (!m) return { title: "Escolha o seu mandato", text: "Um dos mandatos já terminou.", choices: [{ id: "novo", label: "Certo" }] };
    return {
      title: "Dois mandatos: com qual você fica?",
      text: `Você venceu a eleição para ${title(c, m.next)}${where(c, m.next)}, mas ainda é ${title(c, m.now)}${where(c, m.now)}. Ninguém pode acumular os dois: escolha um e o outro fica para o suplente ou para o vice.`,
      choices: [
        { id: "novo", label: `Tomar posse como ${title(c, m.next)}`, hint: `Mandato até ${formatDatePt(m.next.end_on)}; você deixa o de ${title(c, m.now)}`, tone: "bold" },
        { id: "atual", label: `Seguir como ${title(c, m.now)}`, hint: `Mandato até ${formatDatePt(m.now.end_on)}; você abre mão do novo`, tone: "safe" },
      ],
    };
  },
  resolve: (c, b, choice, fx) => {
    const m = pair(c, b);
    if (!m) return "Um dos mandatos já tinha terminado: não havia mais o que escolher.";
    const [keep, drop] = choice === "atual" ? [m.now, m.next] : [m.next, m.now];
    c.p.office_code = keep.office_code;
    c.p.office_geo = keep.geo;
    c.p.stage = "MANDATO";
    leaveOtherMandates(c.ctx, c.p, keep, `depois que ${c.p.name} escolheu outro mandato`);
    if (keep.office_code === "PRESIDENTE" && c.ctx.world.gov.president_id !== c.p.id) setPresident(c.ctx, c.p, 55);
    fx.touch();
    return `Você fica como ${title(c, keep)}${where(c, keep)}, com mandato até ${formatDatePt(keep.end_on)}. O mandato de ${title(c, drop)} passa para ${isExecutive(drop.office_code) ? "o vice" : "o suplente"}.`;
  },
  fallback: "novo",
};

export const POSSE_EVENTS = [posse_dois_mandatos];
