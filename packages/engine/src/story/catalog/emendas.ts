import { cityName } from "../../cities";
import { amendmentTargets, creditAsk, denyAsk, type AmendmentAsk } from "../../emendas";
import { BUDGET_AREAS, fmtBudget } from "../../orcamento";
import { executiveMandate } from "../../plenario";
import type { StoryCtx } from "../context";
import type { Effects } from "../effects";
import type { Binding } from "../types";
import { ev } from "./cotidiano";
import { actor, cap, first } from "./util";

/**
 * A resposta aos pedidos de emenda de quem governa uma cidade (emendas.ts): sim, sim com um pedido em
 * troca, ou não. Quem responde é um parlamentar fictício ou a bancada de um partido, como instituição.
 */

function openAsk(c: StoryCtx, d: Binding | undefined): AmendmentAsk | null {
  if (executiveMandate(c.ctx, c.p.id)?.office_code !== "PREFEITO") return null;
  const ask = c.s.emendas_pedidas?.find((x) => x.id === String(d?.ask));
  if (ask?.status !== "ABERTO") return null;
  // o parlamentar que perdeu o mandato no meio do caminho não responde mais (a bancada continua)
  return ask.to.startsWith("bancada:") || c.ctx.person(ask.to)?.office_code ? ask : null;
}

const when = (c: StoryCtx, d?: Binding): Binding | null => {
  const ask = openAsk(c, d);
  return ask ? { ask: ask.id, value: Number(d?.value ?? 0) } : null;
};
const valid = (c: StoryCtx, b: Binding) => !!openAsk(c, b);
const askIn = (c: StoryCtx, b: Binding) => c.s.emendas_pedidas!.find((x) => x.id === String(b.ask))!;
const area = (a: AmendmentAsk) => BUDGET_AREAS[a.area].label.toLowerCase();
const place = (c: StoryCtx) => cityName(c.ctx.s, c.p.office_geo ?? c.p.municipality) ?? "a cidade";
const money = (b: Binding) => fmtBudget(Number(b.value));
/** "Fulana de Tal" ou "A bancada do PXX" */
const asked = (a: AmendmentAsk) => cap(a.toName);
const person = (c: StoryCtx, b: Binding) => actor(c, askIn(c, b)?.to);

/** O dinheiro entra no orçamento, e a aprovação que ele rende aparece no resultado da escolha. */
const receive = (c: StoryCtx, b: Binding, fx: Effects, share = 1) => {
  const value = Math.round((Number(b.value) * share) / 1000) * 1000;
  creditAsk(c.ctx, c.p, c.st, String(b.ask), value, (delta, cause) => fx.approval(delta, cause));
  return value;
};
const thank = (c: StoryCtx, b: Binding, fx: Effects, v: number) => {
  const who = person(c, b);
  if (who) fx.rel(who.id, v);
};
/** O partido de quem mandou (ou negou) o dinheiro é o mesmo de quem governa a cidade? */
const sameParty = (c: StoryCtx, b: Binding) => {
  const to = askIn(c, b).to;
  return !!c.p.party_id && (to.startsWith("bancada:") ? to.split(":")[2] : c.ctx.person(to)?.party_id) === c.p.party_id;
};

const emenda_aceita = ev({
  id: "emenda_aceita",
  kind: "DECISAO",
  tags: ["MANDATO", "BASTIDORES"],
  chained: true,
  cooldown: 5,
  expires: 12,
  when,
  valid,
  who: person,
  title: () => "A emenda saiu",
  text: (c, b) => {
    const a = askIn(c, b);
    return `${asked(a)} confirmou: ${money(b)} para ${area(a)} em ${place(c)}. O dinheiro entra no orçamento da cidade, carimbado para a área. Falta decidir como a cidade vai ficar sabendo.`;
  },
  opts: [
    { id: "dividir", label: "Anunciar com quem mandou o dinheiro", hint: "Aproxima de quem ajudou e abre a porta para a próxima", tone: "safe", run: (c, b, fx) => {
      const v = receive(c, b, fx);
      thank(c, b, fx, 10);
      if (sameParty(c, b)) fx.standing(2);
      return `Palanque dividido, foto com todo mundo e ${fmtBudget(v)} no orçamento. ${asked(askIn(c, b))} saiu dizendo que ${place(c)} pode contar com o gabinete.`;
    } },
    { id: "sozinho", label: "Anunciar como conquista da prefeitura", hint: "Rende mais com o eleitor; quem mandou não gosta", tone: "risky", run: (c, b, fx) => {
      const v = receive(c, b, fx);
      fx.approval(0.7, `Trouxe ${fmtBudget(v)} para ${area(askIn(c, b))}`);
      fx.visibility(1);
      thank(c, b, fx, -8);
      return `"${place(c)} foi buscar e trouxe ${fmtBudget(v)}." A frase pegou na cidade, e o nome de quem mandou o dinheiro ficou no rodapé da notícia.`;
    } },
    { id: "transparencia", label: "Publicar cada real gasto da emenda", hint: "Reputação; dá trabalho para a equipe", tone: "neutral", cost: () => ({ energy: 6 }), run: (c, b, fx) => {
      const v = receive(c, b, fx);
      fx.reputation(1.5);
      thank(c, b, fx, 4);
      return `Os ${fmtBudget(v)} ganharam uma página na internet com contrato, fiscal e foto da obra. A imprensa elogiou, e quem mandou a emenda também.`;
    } },
  ],
  fallback: "dividir",
});

const emenda_troca = ev({
  id: "emenda_troca",
  kind: "DECISAO",
  tags: ["MANDATO", "BASTIDORES"],
  chained: true,
  cooldown: 5,
  expires: 12,
  when,
  valid,
  who: person,
  title: () => "Emenda com contrapartida",
  text: (c, b) => {
    const a = askIn(c, b);
    return `${asked(a)} topa mandar ${money(b)} para ${area(a)} em ${place(c)}, mas quer apoio político em troca: o seu grupo ao lado do nome que ${a.to.startsWith("bancada:") ? "o partido" : "a equipe"} lançar na região na próxima eleição. A conversa é aberta e dentro da lei. A resposta é sua.`;
  },
  opts: [
    { id: "aceitar", label: "Aceitar e garantir o apoio", hint: "O dinheiro vem inteiro; o seu partido pode torcer o nariz", tone: "neutral", run: (c, b, fx) => {
      const v = receive(c, b, fx);
      thank(c, b, fx, 8);
      if (sameParty(c, b)) fx.standing(2);
      else fx.standing(-3);
      return `Acordo fechado: ${fmtBudget(v)} para ${area(askIn(c, b))}. ${sameParty(c, b) ? "A direção do partido gostou de ver o grupo unido." : "No seu partido, houve quem perguntasse de que lado você está."}`;
    } },
    { id: "negociar", label: "Oferecer só o crédito público pela obra", hint: "Depende da sua conversa", tone: "bold", run: (c, b, fx) => {
      if (c.roll(0.3 + c.charisma * 0.35 + c.p.reputation / 400)) {
        const v = receive(c, b, fx, 0.75);
        thank(c, b, fx, 3);
        fx.capital(1);
        return `Você manteve a mão estendida e a palavra presa: ${fmtBudget(v)}, com placa e agradecimento, sem compromisso de voto.`;
      }
      denyAsk(c.ctx, c.st, String(b.ask));
      return "\"Placa eu já tenho\", foi a resposta. O dinheiro foi para outra cidade.";
    } },
    { id: "recusar", label: "Recusar: emenda não é moeda", hint: "Reputação; sem o dinheiro", tone: "bold", run: (c, b, fx) => {
      denyAsk(c.ctx, c.st, String(b.ask));
      fx.reputation(1.5);
      thank(c, b, fx, -5);
      return "Você agradeceu e recusou. A cidade ficou sem o dinheiro desta vez, e você, sem a dívida.";
    } },
  ],
  fallback: "recusar",
});

const emenda_negada = ev({
  id: "emenda_negada",
  kind: "DECISAO",
  tags: ["MANDATO", "BASTIDORES"],
  chained: true,
  cooldown: 5,
  expires: 12,
  when,
  valid,
  who: person,
  title: () => "A emenda não veio",
  text: (c, b) => {
    const a = askIn(c, b);
    return `${asked(a)} respondeu que as emendas deste ano já têm destino. O projeto de ${area(a)} de ${place(c)} ficou de fora. ${person(c, b) ? "O tom foi educado." : "O recado veio por ofício."}`;
  },
  opts: [
    { id: "insistir", label: "Voltar lá com o projeto pronto debaixo do braço", hint: "Pode sair uma parte do dinheiro", tone: "bold", cost: () => ({ energy: 12 }), run: (c, b, fx) => {
      if (c.roll(0.22 + c.competence * 0.3 + c.p.reputation / 500)) {
        const v = receive(c, b, fx, 0.45);
        thank(c, b, fx, 3);
        return `Projeto, planilha e foto do problema em cima da mesa. Saiu quase a metade: ${fmtBudget(v)}.`;
      }
      denyAsk(c.ctx, c.st, String(b.ask));
      return "Você voltou lá, foi bem recebido e ouviu o mesmo não. Pelo menos agora conhecem o projeto.";
    } },
    { id: "aceitar", label: "Agradecer e deixar a porta aberta", tone: "safe", run: (c, b, fx) => {
      denyAsk(c.ctx, c.st, String(b.ask));
      thank(c, b, fx, 3);
      return "Você agradeceu a atenção. Ano que vem tem mais emenda, e ninguém fechou a porta.";
    } },
    { id: "reclamar", label: "Reclamar em público que esqueceram a cidade", hint: "Aparece bem na cidade; queima a relação", tone: "risky", run: (c, b, fx) => {
      denyAsk(c.ctx, c.st, String(b.ask));
      fx.approval(0.5, `Cobrou recursos para ${place(c)}`);
      fx.visibility(2);
      thank(c, b, fx, -12);
      return `"${place(c)} também paga imposto." A cidade aplaudiu. ${person(c, b) ? `${first(person(c, b))} leu a declaração e não achou graça.` : "A bancada leu a declaração e não achou graça."}`;
    } },
  ],
  fallback: "aceitar",
});

/** Lembra quem governa a cidade de que dá para pedir dinheiro fora (uma vez por ano). */
const emenda_lembrete = ev({
  id: "emenda_lembrete",
  kind: "OPORTUNIDADE",
  tags: ["MANDATO"],
  weight: 1.4,
  cooldown: 340,
  expires: 10,
  when: (c) => {
    const m = Number(c.date.slice(5, 7));
    if (m < 2 || m > 9 || executiveMandate(c.ctx, c.p.id)?.office_code !== "PREFEITO" || c.s.emendas_pedidas?.length) return null;
    return amendmentTargets(c.ctx, c.p).length ? { mes: m } : null;
  },
  title: () => "Tem dinheiro parado em Brasília e na capital",
  text: (c) => `A equipe de projetos avisa: deputados e senadores estão escolhendo para onde vão as emendas do ano, e ${place(c)} ainda não pediu nada. Dá para procurar um parlamentar ou a bancada de um partido em "Pedir emenda parlamentar", na tela Mandato.`,
  opts: [
    { id: "preparar", label: "Mandar preparar os projetos", hint: "Você chega com mais força nas conversas", tone: "safe", cost: () => ({ energy: 5 }), run: (_c, _b, fx) => {
      fx.capital(3);
      return "Três projetos com planta, preço e foto do problema. Agora é escolher a quem pedir, na tela Mandato.";
    } },
    { id: "depois", label: "Deixar para depois", tone: "neutral", run: () => "Os projetos ficaram na gaveta. O prazo das emendas corre." },
  ],
  fallback: "depois",
});

export const AMENDMENT_EVENTS = [emenda_aceita, emenda_troca, emenda_negada, emenda_lembrete];
