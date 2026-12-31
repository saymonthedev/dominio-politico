import { addDays, formatDatePt } from "../../calendar";
import { bumpPerf, PASTA_TROUBLE, pastaTheme, perfOf, programDelivered, programReady, scheduleProgram, type PastaProgram } from "../../pasta";
import type { StoryCtx } from "../context";
import type { Effects } from "../effects";
import type { Binding } from "../types";
import { ev } from "./cotidiano";
import { actor, first } from "./util";

/** O dia a dia de quem comanda uma secretaria ou um ministério (pasta.ts): entregas, crises e cobranças. */

const sec = (c: StoryCtx) => c.s.secretaria ?? null;
const progOf = (c: StoryCtx, id: unknown): PastaProgram | undefined => sec(c)?.programs?.find((x) => x.id === String(id));
const boss = (c: StoryCtx) => actor(c, sec(c)?.by);

/** O desempenho da pasta sobe ou desce, e o número aparece no texto do desfecho. */
const perf = (c: StoryCtx, v: number): string => {
  const d = bumpPerf(sec(c)!, v);
  return d ? ` Desempenho da pasta: ${d > 0 ? "+" : ""}${d.toLocaleString("pt-BR")}.` : "";
};
const bossRel = (c: StoryCtx, fx: Effects, v: number) => {
  const x = sec(c);
  if (x) fx.rel(x.by, v);
};

/** Fecha o programa: sai da lista, conta como entrega e mexe no lugar que o governo comanda. */
function deliver(c: StoryCtx, id: unknown): PastaProgram | undefined {
  const s = sec(c)!;
  const prog = progOf(c, id);
  if (!prog) return undefined;
  s.programs = (s.programs ?? []).filter((x) => x.id !== prog.id);
  if (prog.tpl !== "proprio") s.delivered = { ...s.delivered, [prog.tpl]: c.date };
  s.done = (s.done ?? 0) + 1;
  programDelivered(c.ctx, s, prog);
  return prog;
}

/** O programa cujo prazo venceu, se o desfecho dele é este (pronto ou atrasado): um dos dois eventos acontece. */
const dueProgram = (c: StoryCtx, d: Binding | undefined, ready: boolean): Binding | null => {
  const s = sec(c);
  const prog = progOf(c, d?.prog);
  return s && prog && prog.due <= c.date && programReady(c.ctx, s, prog, c.competence) === ready ? { prog: prog.id } : null;
};

const pasta_entrega = ev({
  id: "pasta_entrega",
  kind: "DECISAO",
  tags: ["MANDATO"],
  chained: true,
  cooldown: 5,
  expires: 7,
  when: (c, d) => dueProgram(c, d, true),
  valid: (c, b) => !!progOf(c, b.prog),
  title: (c, b) => `Pronto para entregar: ${progOf(c, b.prog)?.title}`,
  text: (c, b) => `"${progOf(c, b.prog)!.title}" ficou pronto e funciona. A equipe quer marcar a cerimônia, e ${sec(c)!.byName} confirmou que pode ir. Falta decidir de quem é o palco.`,
  opts: [
    { id: "chefe", label: "Entregar ao lado de quem nomeou você", hint: "Aproxima do governo e fortalece a pasta", tone: "safe", run: (c, b, fx) => {
      const prog = deliver(c, b.prog)!;
      bossRel(c, fx, 8);
      fx.visibility(1.5);
      fx.reach(0.008 * prog.pop);
      fx.reputation(1 + prog.pop * 0.4);
      return `Dois discursos, uma foto e "${prog.title}" funcionando. ${sec(c)!.byName} fez questão de dizer de quem foi o trabalho.${perf(c, 11)}`;
    } },
    { id: "palco", label: "Assumir o palco", hint: "Mais nome para você; o governo repara", tone: "bold", run: (c, b, fx) => {
      const prog = deliver(c, b.prog)!;
      bossRel(c, fx, -6);
      fx.visibility(4);
      fx.reach(0.018 * prog.pop);
      fx.reputation(0.8 + prog.pop * 0.4);
      return `O rosto de "${prog.title}" é o seu. Nas ruas, já perguntam se você vai ser candidato. No palácio, também.${perf(c, 8)}`;
    } },
    { id: "equipe", label: "Deixar a equipe apresentar", hint: "A pasta ganha fôlego; você aparece menos", tone: "neutral", run: (c, b, fx) => {
      const prog = deliver(c, b.prog)!;
      fx.reputation(1.5 + prog.pop * 0.5);
      fx.reach(0.004 * prog.pop);
      return `Quem fez "${prog.title}" contou como fez. A equipe saiu maior do que entrou, e já tem fila de gente querendo trabalhar com você.${perf(c, 15)}`;
    } },
  ],
  fallback: "chefe",
});

const pasta_atraso = ev({
  id: "pasta_atraso",
  kind: "DECISAO",
  tags: ["MANDATO"],
  chained: true,
  cooldown: 5,
  expires: 7,
  when: (c, d) => dueProgram(c, d, false),
  valid: (c, b) => !!progOf(c, b.prog),
  title: (c, b) => `Atrasou: ${progOf(c, b.prog)?.title}`,
  text: (c, b) => `O prazo de "${progOf(c, b.prog)!.title}" venceu, e a entrega não está de pé: contrato travado, equipe incompleta e um relatório que ninguém quer assinar. ${sec(c)!.byName} já perguntou o que houve.`,
  opts: [
    { id: "assumir", label: "Assumir o atraso e pedir 45 dias", hint: "O programa continua, com mais chance de dar certo", tone: "safe", run: (c, b, fx) => {
      const prog = progOf(c, b.prog)!;
      prog.late = (prog.late ?? 0) + 1;
      prog.hard = Math.max(0.1, prog.hard - 0.15);
      scheduleProgram(c.st, prog, addDays(c.date, 45));
      bossRel(c, fx, -2 * prog.late);
      return `Você explicou o que deu errado e apresentou outro prazo: ${formatDatePt(prog.due)}. Ninguém comemorou, mas a conversa foi honesta.${perf(c, -3)}`;
    } },
    { id: "metade", label: "Entregar só o que ficou pronto", hint: "Sai pela metade, mas sai", tone: "neutral", run: (c, b, fx) => {
      const s = sec(c)!;
      const prog = progOf(c, b.prog)!;
      s.programs = (s.programs ?? []).filter((x) => x.id !== prog.id);
      fx.visibility(1);
      fx.reputation(-0.5);
      return `"${prog.title}" saiu menor do que o anúncio. Quem foi atendido gostou; quem leu a promessa inteira, não.${perf(c, -2)}`;
    } },
    { id: "encerrar", label: "Encerrar o programa e virar a página", hint: "Libera a equipe; pesa no desempenho", tone: "bold", run: (c, b, fx) => {
      const s = sec(c)!;
      const prog = progOf(c, b.prog)!;
      s.programs = (s.programs ?? []).filter((x) => x.id !== prog.id);
      fx.reputation(-1);
      fx.capital(2);
      bossRel(c, fx, -5);
      return `"${prog.title}" foi encerrado em uma nota de três linhas. A oposição escreveu trinta.${perf(c, -7)}`;
    } },
  ],
  fallback: "assumir",
});

const pasta_crise = ev({
  id: "pasta_crise",
  kind: "DECISAO",
  tags: ["MANDATO", "IMPRENSA"],
  weight: 3,
  cooldown: 60,
  expires: 4,
  when: (c) => (sec(c) ? { tema: pastaTheme(sec(c)!) } : null),
  valid: (c) => !!sec(c),
  title: (c) => `Crise na ${sec(c)!.post}`,
  text: (c, b) => `Amanheceu com problema na sua área: ${PASTA_TROUBLE[String(b.tema) as keyof typeof PASTA_TROUBLE]}. O telefone não para, e ${sec(c)!.byName} quer saber o que a pasta vai fazer.`,
  opts: [
    { id: "ir", label: "Ir ao local e assumir o problema", hint: "Cansa, mas mostra quem comanda", tone: "bold", cost: () => ({ energy: 12 }), run: (c, _b, fx) => {
      fx.visibility(2);
      fx.reputation(1.2);
      bossRel(c, fx, 3);
      return `Você chegou antes da imprensa, ouviu as queixas e só saiu com uma solução em andamento.${perf(c, 6)}`;
    } },
    { id: "tecnico", label: "Montar uma equipe e dar prazo de uma semana", hint: "Depende da sua gestão", tone: "safe", run: (c, _b, fx) => {
      if (c.roll(0.35 + c.competence * 0.45)) {
        fx.reputation(0.6);
        return `A equipe resolveu em cinco dias, dois antes do prazo. Discreto e eficiente.${perf(c, 5)}`;
      }
      bossRel(c, fx, -3);
      return `O prazo passou, e o problema ficou. A cobrança voltou mais alta.${perf(c, -4)}`;
    } },
    { id: "nota", label: "Soltar uma nota técnica", tone: "neutral", run: (c, _b, fx) => {
      bossRel(c, fx, -2);
      return `A nota tinha quatro parágrafos e nenhuma solução.${perf(c, -4)}`;
    } },
    { id: "culpar", label: "Culpar a gestão anterior", hint: "Pode colar, pode pegar mal", tone: "risky", run: (c, _b, fx) => {
      if (c.roll(0.3 + c.charisma * 0.3)) {
        fx.visibility(2);
        return `A versão colou: os documentos da gestão passada foram para os jornais.${perf(c, 1)}`;
      }
      fx.reputation(-1.5);
      fx.visibility(1);
      return `"E desde então, o que a pasta fez?" A pergunta ficou sem resposta ao vivo.${perf(c, -5)}`;
    } },
  ],
  fallback: "nota",
});

const pasta_cobranca = ev({
  id: "pasta_cobranca",
  kind: "DECISAO",
  tags: ["MANDATO", "BASTIDORES"],
  weight: 5,
  cooldown: 70,
  expires: 4,
  when: (c) => (sec(c) && perfOf(sec(c)!) < 36 ? { on: c.date } : null),
  valid: (c) => !!sec(c),
  who: (c) => boss(c),
  title: (c) => `${first(boss(c)) === "alguém" ? "O governo" : first(boss(c))} cobra resultados`,
  text: (c) => `${sec(c)!.byName} fechou a porta do gabinete: a ${sec(c)!.post} não entrega (desempenho ${Math.round(perfOf(sec(c)!))} de 100), os aliados pedem a sua cadeira e a paciência está no fim. "Me dá um motivo para esperar."`,
  opts: [
    { id: "plano", label: "Apresentar um plano de 60 dias", hint: "Muito trabalho; dá fôlego à pasta", tone: "safe", cost: () => ({ energy: 15 }), run: (c, _b, fx) => {
      bossRel(c, fx, 4);
      return `Metas, nomes e datas em uma página só. "Era isso que eu queria ver há três meses."${perf(c, 10)}`;
    } },
    { id: "verba", label: "Dizer que sem dinheiro não há milagre", hint: "Pode render verba; pode render bronca", tone: "bold", run: (c, _b, fx) => {
      const s = sec(c)!;
      if ((s.verba ?? 0) < 3 && c.roll(0.35 + c.charisma * 0.3)) {
        s.verba = (s.verba ?? 0) + 1;
        return `O argumento pegou: a pasta ganhou um reforço no orçamento deste ano.${perf(c, 4)}`;
      }
      bossRel(c, fx, -7);
      return `"Todo mundo aqui está sem dinheiro. Nem todo mundo está sem entrega." A conversa acabou ali.${perf(c, -2)}`;
    } },
    { id: "cargo", label: "Colocar o cargo à disposição", hint: "Ou sai fortalecido, ou sai", tone: "risky", run: (c, _b, fx) => {
      const s = sec(c)!;
      const rel = c.ctx.t.relationships.get(`rel_${c.p.id}__${s.by}`)?.score ?? 0;
      if (c.roll(0.45 + rel / 200 + c.p.reputation / 400)) {
        fx.capital(3);
        bossRel(c, fx, 6);
        return `"Fica. Mas fica trabalhando." O gesto caiu bem, e os pretendentes à sua cadeira recuaram.${perf(c, 7)}`;
      }
      c.s.secretaria = null;
      fx.reputation(1);
      fx.notify("Você deixou o governo", `${s.byName} aceitou a sua saída da ${s.post}. Você volta à profissão.`, "/jogo/carreira");
      return "O pedido foi aceito na hora, com aperto de mão e elogio na nota oficial. Você saiu pela porta da frente.";
    } },
  ],
  fallback: "plano",
});

export const PORTFOLIO_EVENTS = [pasta_entrega, pasta_atraso, pasta_crise, pasta_cobranca];
