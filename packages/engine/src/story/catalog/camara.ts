import { authorFeels, castVote, CAMP_LABEL, presidedChamber } from "../../camara";
import { formatDatePt } from "../../calendar";
import { activeProposals } from "../../gabinete";
import { chamberOf, electorateLean, isImpeachment, partyLineOn } from "../../plenario";
import type { BillRow, PersonRow } from "../../types";
import type { StoryCtx } from "../context";
import type { Effects } from "../effects";
import type { Binding } from "../types";
import { findFigure, localOutlet } from "../world";
import { ev } from "./cotidiano";
import { actor, first, partyOf } from "./util";

/**
 * Projetos dos colegas (camara.ts) que batem à porta do gabinete: quem assina pede o voto, e a imprensa
 * quer a posição do jogador nos temas polêmicos. O voto dado aqui é o mesmo da tela do governo.
 */

/** O projeto, se ainda está em votação na Casa do jogador e ele ainda não decidiu o voto. */
function openBill(c: StoryCtx, b: Binding | undefined): BillRow | null {
  const bill = b ? c.ctx.t.bills.get(String(b.bill)) : undefined;
  if (!bill || bill.status !== "TRAMITANDO" || isImpeachment(bill) || bill.chamber !== chamberOf(c.p) || bill.player_votes[c.p.id]) return null;
  return bill;
}

const casa = (c: StoryCtx) => (c.p.office_code === "VEREADOR" ? "Câmara Municipal" : c.p.office_code === "DEP_ESTADUAL" ? "Assembleia" : c.p.office_code === "SENADOR" ? "Senado" : "Câmara");
/** "PL que arma a guarda municipal" → "o projeto que arma a guarda municipal" */
const subject = (bill: BillRow) => `o projeto ${bill.title.replace(/^(PL|PEC) (de |que )?/, (_m, _k, de) => (de === "de " ? "de " : "que "))}`;
const voters = (c: StoryCtx, bill: BillRow) => {
  const lean = electorateLean(c.ctx, c.p.uf, bill);
  return lean > 3 ? "Na rua, a maioria é a favor." : lean < -3 ? "Na rua, a maioria é contra." : "Na rua, a opinião está dividida.";
};
const line = (c: StoryCtx, bill: BillRow) => (c.party ? ` A direção do ${c.party.acronym} orienta o voto ${partyLineOn(c.ctx, bill, c.party) === "SIM" ? "sim" : "não"}.` : "");

/** O voto do jogador, com a aprovação que sobe ou desce aparecendo no resultado da escolha. */
const vote = (c: StoryCtx, bill: BillRow, v: "SIM" | "NAO", fx: Effects, weight = 1) => castVote(c.ctx, c.p, c.st, bill, v, weight, (delta, cause) => fx.approval(delta, cause));

/** Quem pede o voto: a pessoa que assina ou, no projeto de bancada, a liderança dela na Casa (fictícia). */
function asker(c: StoryCtx, bill: BillRow): PersonRow | undefined {
  const author = actor(c, bill.author_person_id ?? undefined);
  if (author) return author;
  const party = partyOf(c, bill.author_party_id ?? undefined);
  if (!party) return undefined;
  return findFigure(c.ctx, c.p, `lider:${c.p.office_code}:${party.id}`, `liderança da bancada do ${party.acronym} na ${casa(c)}`, { partyId: party.id, ideology: party.ideology, age: [36, 66], reputation: 46 });
}

const camara_pedido_voto = ev({
  id: "camara_pedido_voto",
  kind: "DECISAO",
  tags: ["MANDATO", "BASTIDORES"],
  chained: true,
  cooldown: 10,
  expires: 6,
  when: (c, d) => {
    const bill = openBill(c, d);
    const who = bill ? asker(c, bill) : undefined;
    return bill && who ? { bill: bill.id, who: who.id } : null;
  },
  valid: (c, b) => !!openBill(c, b),
  who: (c, b) => actor(c, b.who),
  title: (c, b) => `${first(actor(c, b.who))} pede o seu voto`,
  text: (c, b) => {
    const bill = c.ctx.t.bills.get(String(b.bill))!;
    const camp = bill.votes.local?.camp;
    return `${actor(c, b.who)?.name ?? "Um colega"} passa no gabinete para defender ${subject(bill)}. ${bill.summary} A votação é em ${formatDatePt(bill.vote_on)}${camp ? `, e o texto é ${CAMP_LABEL[camp]}` : ""}. ${voters(c, bill)}${line(c, bill)}`;
  },
  opts: [
    { id: "prometer", label: "Prometer o voto sim", hint: "Aproxima de quem pede; o eleitorado vê", tone: "safe", run: (c, b, fx) => {
      const bill = c.ctx.t.bills.get(String(b.bill))!;
      vote(c, bill, "SIM", fx);
      fx.rel(String(b.who), 6);
      fx.capital(2);
      return "Voto prometido e anotado no caderninho de quem pediu. Na política, isso volta.";
    } },
    { id: "trocar", label: "Votar sim em troca de apoio a um projeto seu", hint: "Seu projeto em andamento ganha votos", tone: "neutral", requires: (c) => (activeProposals(c.st).some((x) => x.kind === "PROJETO") ? null : "Você não tem projeto em andamento."), run: (c, b, fx) => {
      const bill = c.ctx.t.bills.get(String(b.bill))!;
      const mine = activeProposals(c.st).find((x) => x.kind === "PROJETO");
      vote(c, bill, "SIM", fx);
      fx.rel(String(b.who), 2);
      if (!mine) return "Vocês fecharam o acordo, mas seu projeto já tinha saído da pauta.";
      mine.support = Math.min(0.95, mine.support + 0.12);
      return `Acordo fechado: sim com sim. A chance do seu projeto (${mine.title}) subiu para ${Math.round(mine.support * 100)}%.`;
    } },
    { id: "negar", label: "Dizer que vota contra", tone: "bold", run: (c, b, fx) => {
      const bill = c.ctx.t.bills.get(String(b.bill))!;
      vote(c, bill, "NAO", fx);
      fx.rel(String(b.who), -4);
      return "Você foi direto: vota contra. A conversa acabou antes do café.";
    } },
    { id: "pensar", label: "Dizer que ainda vai estudar o texto", tone: "neutral", run: (_c, b, fx) => {
      fx.rel(String(b.who), -1);
      return "Você pediu tempo para ler. O voto segue em aberto na tela Mandato.";
    } },
  ],
  fallback: "pensar",
});

const camara_polemica = ev({
  id: "camara_polemica",
  kind: "DECISAO",
  tags: ["MANDATO", "IMPRENSA"],
  chained: true,
  cooldown: 20,
  expires: 4,
  when: (c, d) => {
    const bill = openBill(c, d);
    return bill?.votes.local?.polemic ? { bill: bill.id, radio: localOutlet(c.rng) } : null;
  },
  valid: (c, b) => !!openBill(c, b),
  title: (_c, b) => `${b.radio} quer saber como você vota`,
  text: (c, b) => {
    const bill = c.ctx.t.bills.get(String(b.bill))!;
    const who = bill.votes.local?.author;
    return `${subject(bill).replace(/^./, (x) => x.toUpperCase())} virou o assunto da semana na ${casa(c)}${who ? ` (quem assina: ${who})` : ""}: ${bill.votes.local?.polemic}. O repórter liga ao vivo e pergunta a sua posição. ${voters(c, bill)}${line(c, bill)}`;
  },
  opts: [
    { id: "defender", label: "Defender o projeto no ar", hint: "Marca posição e já declara o voto sim", tone: "bold", run: (c, b, fx) => {
      const bill = c.ctx.t.bills.get(String(b.bill))!;
      vote(c, bill, "SIM", fx, 1.5);
      fx.visibility(3);
      fx.capital(1);
      return "Você defendeu o projeto ao vivo, e a frase virou manchete no portal da cidade. O voto sim está declarado.";
    } },
    { id: "criticar", label: "Criticar o projeto no ar", hint: "Marca posição e já declara o voto não", tone: "bold", run: (c, b, fx) => {
      const bill = c.ctx.t.bills.get(String(b.bill))!;
      vote(c, bill, "NAO", fx, 1.5);
      fx.visibility(3);
      return "Você apontou os problemas do texto ao vivo. Quem é contra ganhou um rosto, e o voto não está declarado.";
    } },
    { id: "explicar", label: "Explicar os dois lados, sem adiantar o voto", tone: "safe", run: (c, b, fx) => {
      fx.visibility(1);
      if (c.roll(0.35 + c.charisma * 0.4)) {
        fx.reputation(1);
        return "Você explicou o projeto com calma, e o apresentador agradeceu a aula. O voto segue em aberto.";
      }
      const bill = c.ctx.t.bills.get(String(b.bill))!;
      fx.approval(-0.4, `Ficou em cima do muro: ${bill.title}`);
      return "A explicação ficou longa, e a chamada saiu assim: \"ainda em cima do muro\". O voto segue em aberto.";
    } },
    { id: "evitar", label: "Não atender", tone: "neutral", run: (_c, _b, fx) => {
      fx.visibility(-1);
      return "\"Procurado, o gabinete não respondeu.\" O voto segue em aberto.";
    } },
  ],
  fallback: "evitar",
});

/** Quem preside a Casa é procurado para segurar (ou soltar) um projeto. */
const camara_pressao_pauta = ev({
  id: "camara_pressao_pauta",
  kind: "DECISAO",
  tags: ["MANDATO", "BASTIDORES"],
  weight: 2.2,
  cooldown: 75,
  expires: 5,
  when: (c) => {
    if (!presidedChamber(c.p, c.st, c.date)) return null;
    const list = [...c.ctx.t.bills.values()].filter((x) => openBill(c, { bill: x.id }) && (x.votes.held ?? 0) === 0 && (x.votes.local?.camp === "OPOSICAO" || x.votes.local?.polemic)).sort((a, b) => a.id.localeCompare(b.id));
    return list.length ? { bill: c.rng.pick(list).id } : null;
  },
  valid: (c, b) => !!openBill(c, b) && !!presidedChamber(c.p, c.st, c.date),
  title: () => "Pressão na presidência da Casa",
  text: (c, b) => {
    const bill = c.ctx.t.bills.get(String(b.bill))!;
    const exec = c.p.office_code === "VEREADOR" ? "A prefeitura" : c.p.office_code === "DEP_ESTADUAL" ? "O governo do estado" : "O governo";
    return `${bill.votes.local?.camp === "OPOSICAO" ? `${exec} manda recado: não quer ver ${subject(bill)} em votação` : `Os dois lados disputam a pauta: uns querem votar já ${subject(bill)}, outros querem que ele durma na gaveta`}. Quem decide a data é você. A votação está marcada para ${formatDatePt(bill.vote_on)}. ${voters(c, bill)}`;
  },
  opts: [
    { id: "manter", label: "Manter a data: a pauta é da Casa", hint: "Independência; quem governa não gosta", tone: "bold", run: (c, b, fx) => {
      const bill = c.ctx.t.bills.get(String(b.bill))!;
      authorFeels(c.ctx, c.p, bill, 6);
      fx.reputation(1.5);
      fx.standing(-1);
      return "Você avisou que a pauta não se negocia por telefone. A imprensa elogiou a independência da Casa.";
    } },
    { id: "segurar", label: "Segurar o projeto por 60 dias", hint: "Agrada quem pediu; quem assina não esquece", tone: "risky", run: (c, b, fx) => {
      const bill = c.ctx.t.bills.get(String(b.bill))!;
      const d = new Date(`${bill.vote_on}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 60);
      bill.vote_on = d.toISOString().slice(0, 10);
      bill.votes = { ...bill.votes, held: (bill.votes.held ?? 0) + 1 };
      c.ctx.save("bills", bill);
      authorFeels(c.ctx, c.p, bill, -8);
      fx.capital(5);
      if ((bill.votes.local?.pop ?? 0) >= 0.8) fx.approval(-1, `Segurou na gaveta: ${bill.title}`);
      return `O projeto foi para a gaveta: a votação ficou para ${formatDatePt(bill.vote_on)}. O favor foi anotado.`;
    } },
    { id: "audiencia", label: "Marcar uma audiência pública antes da votação", hint: "Dá trabalho, mas mostra serviço", tone: "safe", cost: () => ({ energy: 10 }), run: (_c, _b, fx) => {
      fx.approval(0.8, "Abriu a Casa para o público discutir um projeto polêmico");
      fx.visibility(1);
      return "A audiência lotou, os dois lados falaram e a data da votação foi mantida. Ninguém pode reclamar de falta de debate.";
    } },
  ],
  fallback: "manter",
});

export const CHAMBER_EVENTS = [camara_pedido_voto, camara_polemica, camara_pressao_pauta];
