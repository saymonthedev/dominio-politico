import { addDays } from "../../calendar";
import { cityName } from "../../cities";
import { amendmentBlocked, EMENDA_COTA, emendaKey, grantAmendment } from "../../emendas";
import { canonicalGeo } from "../../geo";
import { AXIS_INFO, type Axis } from "../../ideology";
import type { Rng } from "../../rng";
import type { Ctx } from "../../state";
import type { PersonRow, PersonStateRow } from "../../types";
import { addBase } from "../../votacao";
import { StoryCtx } from "../context";
import type { EventDef } from "../def";
import { scheduleStory, storyOf } from "../state";
import type { Binding } from "../types";
import { canAct, findFigure, partyLeader, partyPeople } from "../world";
import { ev, NOMES } from "./cotidiano";
import { actor, bairro, brl, cap, communityLeader, first, home, postRankOf } from "./util";

/**
 * O que as ações mais usadas deixam para trás (pedido de uma pessoa que joga: "mais consequências
 * seria interessante"). A ação rende na hora, como sempre; dias depois, às vezes, alguém reage a
 * ela: a conversa chega ao partido, a emenda de uma cidade deixa a outra com ciúme, a fiscalização
 * segura uma emenda. Cada resposta agrada um lado e custa do outro. O acontecimento carrega em
 * `origem` e `origem_dia` a ação que o causou, e a tela mostra.
 */

const party = (c: StoryCtx) => c.party?.acronym ?? "partido";
const hoodOtherThan = (c: StoryCtx, hood: string) => {
  for (let i = 0; i < 6; i++) {
    const x = bairro(c, `outro:${i}`);
    if (x !== hood) return x;
  }
  return null;
};
/** segue valendo enquanto a pessoa do acontecimento existir e estiver em atividade */
const withWho = (c: StoryCtx, d?: Binding) => (d && actor(c, d.who) ? d : null);

// ================================================================ conversar com lideranças

const conversa_vazou = ev({
  id: "cons_conversa_vazou",
  kind: "DECISAO",
  tags: ["PARTIDO", "BASTIDORES"],
  chained: true,
  when: (c, d) => (c.party && c.party.id !== d?.de ? withWho(c, d) : null),
  who: (c, b) => actor(c, b.who),
  title: (c, b) => `A conversa com ${first(actor(c, b.who))} chegou ao partido`,
  text: (c, b) => `Alguém viu você conversando com ${actor(c, b.who)!.name}, do ${b.sigla}, e contou na reunião do ${party(c)}. "Está de malas prontas?", perguntaram no grupo. Querem uma explicação.`,
  opts: [
    { id: "explicar", label: "Contar o que foi conversado", hint: "O partido se acalma; quem conversou com você não gosta", tone: "safe", run: (c, b, fx) => {
      fx.standing(3);
      fx.rel(String(b.who), -9);
      return `Você contou tudo na reunião e o clima baixou. ${first(actor(c, b.who))} soube que a conversa virou assunto de mesa.`;
    } },
    { id: "defender", label: "Dizer que conversa com quem quiser", hint: "Mais espaço para articular; parte do partido desconfia", tone: "bold", run: (c, b, fx) => {
      fx.capital(3);
      fx.rel(String(b.who), 7);
      fx.standing(-4);
      return "\"Política se faz conversando\", você respondeu. Metade da mesa concordou. A outra metade anotou.";
    } },
    { id: "silencio", label: "Deixar falarem", hint: "Ninguém esquece sozinho", tone: "neutral", run: (_c, _b, fx) => {
      fx.standing(-2);
      return "Sem resposta sua, cada um contou a história do seu jeito.";
    } },
  ],
  fallback: "silencio",
});

const conversa_pedido = ev({
  id: "cons_conversa_pedido",
  kind: "OPORTUNIDADE",
  tags: ["BASTIDORES"],
  chained: true,
  expires: 6,
  when: withWho,
  who: (c, b) => actor(c, b.who),
  title: (c, b) => `${first(actor(c, b.who))} quer você na foto`,
  text: (c, b) =>
    `Depois da conversa de vocês, ${actor(c, b.who)!.name} ligou: tem um evento no ${b.hood} e quer você na primeira fila. "Quem é parceiro aparece."${c.party && b.de && b.de !== c.party.id ? ` Só que é evento do ${b.sigla}, e no ${party(c)} vão reparar.` : ""}`,
  opts: [
    { id: "ir", label: "Ir e aparecer nas fotos", hint: "Aproxima vocês; todo mundo vê de que lado você estava", tone: "bold", cost: () => ({ energy: 12 }), run: (c, b, fx) => {
      fx.rel(String(b.who), 11);
      fx.visibility(1.2);
      if (c.party && b.de && b.de !== c.party.id) {
        fx.standing(-3);
        return `Foto boa, conversa melhor. No dia seguinte, a mesma foto estava no grupo do ${party(c)}, com um ponto de interrogação.`;
      }
      return "Foto boa, conversa melhor. Você saiu com mais três telefones na agenda.";
    } },
    { id: "rapido", label: "Passar rápido, sem foto", hint: "Presença sem compromisso", tone: "safe", cost: () => ({ energy: 6 }), run: (_c, b, fx) => {
      fx.rel(String(b.who), 4);
      return "Um abraço, um café e a saída pela porta do lado. Deu para marcar presença sem virar notícia.";
    } },
    { id: "nao", label: "Não ir", hint: "A relação esfria", tone: "neutral", run: (c, b, fx) => {
      fx.rel(String(b.who), -6);
      return `Você disse que a agenda estava cheia. ${first(actor(c, b.who))} disse que entendia. Não entendeu.`;
    } },
  ],
  fallback: "nao",
});

// ================================================================ evento comunitário

const COISAS = ["a luz da praça", "o ponto de ônibus sem cobertura", "o buraco na frente da escola", "o mato alto do terreno abandonado", "o parquinho quebrado"];

const evento_prometeu = ev({
  id: "cons_evento_prometeu",
  kind: "DECISAO",
  tags: ["COMUNIDADE"],
  chained: true,
  when: (_c, d) => d ?? null,
  title: () => "\"E aí, viu aquilo para a gente?\"",
  text: (_c, b) => `No evento do ${b.hood}, pediram sua ajuda com ${b.coisa} e você disse que ia ver. ${b.quem} não esqueceu: mandou áudio, foto e a pergunta.`,
  opts: [
    { id: "correr", label: "Correr atrás e voltar com resposta", hint: "Dá trabalho; o bairro lembra", tone: "safe", cost: () => ({ energy: 12 }), run: (c, b, fx) => {
      fx.activism(2);
      if (c.roll(0.6)) {
        fx.reputation(1.5);
        fx.reach(0.003);
        return `Três telefonemas e um protocolo depois, a equipe apareceu no ${b.hood}. ${b.quem} gravou um vídeo agradecendo.`;
      }
      fx.reputation(0.6);
      return "O pedido foi protocolado, e você levou o número no papel. Ainda não resolveu, mas ninguém pode dizer que você esqueceu.";
    } },
    { id: "franco", label: "Explicar que isso não depende de você", hint: "Sincero; nem todo mundo aceita", tone: "neutral", run: (c, _b, fx) => {
      if (c.roll(0.3 + c.competence * 0.4)) {
        fx.reputation(0.4);
        return "Você explicou quem resolve e como cobrar. \"Pelo menos não enrolou\", ouviu de volta.";
      }
      fx.reputation(-1);
      return "\"Então por que disse que ia ver?\" A conversa acabou ali, e o bairro inteiro leu o print.";
    } },
    { id: "prazo", label: "Prometer para o mês que vem", hint: "Agrada agora; o prazo vai vencer", tone: "risky", run: (c, b, fx) => {
      fx.visibility(1);
      fx.activism(1);
      fx.schedule("cons_promessa_vence", [26, 36], { hood: String(b.hood), coisa: String(b.coisa), quem: String(b.quem), origem: `a promessa que você fez no ${b.hood}`, origem_dia: c.date });
      return "Você ganhou um mês, e um compromisso com data marcada.";
    } },
  ],
  fallback: "franco",
});

const promessa_vence = ev({
  id: "cons_promessa_vence",
  kind: "DECISAO",
  tags: ["COMUNIDADE"],
  chained: true,
  when: (_c, d) => d ?? null,
  title: () => "O mês que vem chegou",
  text: (_c, b) => `O prazo que você deu para ${b.coisa} no ${b.hood} venceu hoje. ${b.quem} juntou os vizinhos e espera uma resposta sua.`,
  opts: [
    { id: "cumprir", label: "Resolver agora, com mutirão e dinheiro do bolso", hint: "Sai caro e cansa; promessa cumprida", tone: "bold", cost: (c) => ({ energy: 15, money: c.money(900) }), run: (_c, b, fx) => {
      fx.reputation(2);
      fx.activism(3);
      fx.reach(0.003);
      return `Você juntou gente, pagou o material e passou o sábado no ${b.hood}. Ficou simples, e ficou pronto.`;
    } },
    { id: "admitir", label: "Admitir que não conseguiu", hint: "Dói, e acaba ali", tone: "safe", run: (_c, _b, fx) => {
      fx.reputation(-0.9);
      return "Você foi até lá dizer que não deu. Doeu menos do que sumir.";
    } },
    { id: "adiar", label: "Pedir mais um mês", hint: "A palavra perde valor", tone: "risky", run: (_c, _b, fx) => {
      fx.reputation(-1.6);
      fx.activism(-1);
      return "\"De novo?\" Ninguém discutiu. Foram embora em silêncio, que é pior.";
    } },
  ],
  fallback: "adiar",
});

const evento_outro_bairro = ev({
  id: "cons_evento_outro_bairro",
  kind: "OPORTUNIDADE",
  tags: ["COMUNIDADE"],
  chained: true,
  expires: 6,
  when: (_c, d) => d ?? null,
  who: (c, b) => communityLeader(c, String(b.outro)),
  title: (_c, b) => `O ${b.outro} também quer você`,
  text: (c, b) => `Viram suas fotos no evento do ${b.hood}. Agora ${communityLeader(c, String(b.outro)).name}, do ${b.outro}, pergunta por que você nunca aparece por lá. "Aqui também tem eleitor."`,
  opts: [
    { id: "ir", label: "Ir até lá esta semana", hint: "Mais um bairro na agenda", tone: "safe", cost: () => ({ energy: 12 }), run: (c, b, fx) => {
      fx.rel(communityLeader(c, String(b.outro)).id, 9);
      fx.activism(2);
      fx.reach(0.002);
      return `Você passou a tarde no ${b.outro}. Saiu com uma lista de pedidos e um pedaço de bolo embrulhado.`;
    } },
    { id: "recado", label: "Mandar alguém no seu lugar", hint: "Poupa energia; a cadeira vazia fala", tone: "neutral", run: (c, b, fx) => {
      fx.rel(communityLeader(c, String(b.outro)).id, -2);
      fx.activism(0.5);
      return "O recado chegou. A sua ausência também.";
    } },
    { id: "nao", label: "Dizer que não dá para estar em todo lugar", hint: "É verdade, e pega mal", tone: "risky", run: (c, b, fx) => {
      fx.rel(communityLeader(c, String(b.outro)).id, -9);
      fx.reputation(-0.5);
      return `No ${b.outro}, a frase virou figurinha de grupo.`;
    } },
  ],
  fallback: "recado",
});

// ================================================================ trabalho de base no partido

const base_panfletos = ev({
  id: "cons_base_panfletos",
  kind: "DECISAO",
  tags: ["PARTIDO", "COMUNIDADE"],
  chained: true,
  when: (c, d) => (c.party ? d ?? null : null),
  title: () => "Panfleto no chão, reclamação no celular",
  text: (c, b) => `Depois do trabalho de base no ${b.hood}, a rua amanheceu coberta de panfletos do ${party(c)}. Filmaram e marcaram você. A equipe jura que foi provocação do outro lado.`,
  opts: [
    { id: "limpar", label: "Voltar lá e varrer com a equipe", hint: "O bairro gosta; a equipe, nem tanto", tone: "safe", cost: () => ({ energy: 10 }), run: (_c, b, fx) => {
      fx.reputation(1.4);
      fx.standing(-1);
      return `Vassoura na mão às sete da manhã. No ${b.hood}, o vídeo da limpeza rodou mais que o da sujeira. Na equipe, teve cara feia.`;
    } },
    { id: "defender", label: "Defender a equipe", hint: "O partido agradece; a rua, não", tone: "bold", run: (_c, _b, fx) => {
      fx.standing(4);
      fx.reputation(-1.4);
      return "Você bancou quem estava na rua com você. O grupo do partido aplaudiu. O da vizinhança, não.";
    } },
    { id: "calar", label: "Não comentar", hint: "Pode passar, pode crescer", tone: "risky", run: (c, _b, fx) => {
      if (c.roll(0.5)) return "Choveu no dia seguinte, e o assunto foi embora junto com o papel.";
      fx.reputation(-1.2);
      return "O vídeo ganhou legenda, música triste e três mil visualizações.";
    } },
  ],
  fallback: "calar",
});

const base_espaco = ev({
  id: "cons_base_espaco",
  kind: "DECISAO",
  tags: ["PARTIDO"],
  chained: true,
  when: (c, d) => (c.party && postRankOf(c) < 2 && c.party.id === d?.partido ? withWho(c, d) : null),
  who: (c, b) => actor(c, b.who),
  title: () => "Quem foi para a rua quer espaço",
  text: (c, b) => `A turma que fez o trabalho de base com você quer ser ouvida. ${actor(c, b.who)!.name}, que puxou o grupo, pede seu apoio para uma vaga no diretório. A direção do ${party(c)} já tinha outro nome.`,
  opts: [
    { id: "rua", label: "Apoiar quem estava na rua", hint: "A base gosta; a direção, não", tone: "bold", run: (_c, b, fx) => {
      fx.rel(String(b.who), 13);
      fx.activism(3);
      fx.standing(-4);
      return "Você pediu a palavra e defendeu quem carregou caixa de panfleto. A base gritou seu nome. A mesa nem olhou.";
    } },
    { id: "direcao", label: "Ficar com o nome da direção", hint: "A direção lembra; a base também", tone: "neutral", run: (_c, b, fx) => {
      fx.standing(4);
      fx.rel(String(b.who), -13);
      fx.activism(-1);
      return "A vaga ficou com quem a direção queria. No sábado seguinte, apareceu menos gente para panfletar.";
    } },
    { id: "dividir", label: "Propor dividir o mandato da vaga", hint: "Depende da sua habilidade", tone: "safe", cost: () => ({ energy: 8 }), run: (c, b, fx) => {
      if (c.roll(0.3 + c.competence * 0.45)) {
        fx.capital(2);
        fx.standing(1);
        fx.rel(String(b.who), 6);
        return "Um ano para cada. Ninguém saiu feliz, todo mundo saiu dizendo que ganhou.";
      }
      fx.standing(-2);
      fx.rel(String(b.who), -4);
      return "Os dois lados acharam pouco. Você conseguiu unir o partido: contra a sua ideia.";
    } },
  ],
  fallback: "direcao",
});

// ================================================================ trabalho extra

const trabalho_cliente = ev({
  id: "cons_trabalho_cliente",
  kind: "OPORTUNIDADE",
  tags: ["TRABALHO", "DINHEIRO"],
  chained: true,
  expires: 6,
  when: (c, d) => (c.p.office_code ? null : d ?? null),
  title: () => "Gostaram do seu serviço",
  text: (_c, b) => `O trabalho extra rendeu indicação: querem você por três semanas, pagando ${brl(Number(b.v))}. Dinheiro bom, bem no horário em que você faz política.`,
  opts: [
    { id: "aceitar", label: "Aceitar o serviço", hint: "Alivia a conta; sobra pouco para a política", tone: "neutral", cost: () => ({ energy: 20 }), run: (c, b, fx) => {
      fx.money(Number(b.v), "Serviço por indicação");
      fx.fatigue(7);
      fx.activism(-2);
      if (c.party) fx.standing(-1);
      return "Três semanas puxadas. A conta respirou. No bairro, perguntaram se você tinha desistido.";
    } },
    { id: "indicar", label: "Indicar alguém que precisa mais", hint: "Gratidão não paga boleto, mas fica", tone: "safe", run: (_c, _b, fx) => {
      fx.reputation(0.9);
      fx.activism(1);
      return "Você passou o contato para um colega parado havia meses. A notícia correu sem você contar.";
    } },
    { id: "recusar", label: "Recusar e seguir a agenda", hint: "Nada muda, nem a conta", tone: "neutral", run: () => "O cliente arrumou outra pessoa. A agenda política continuou de pé." },
  ],
  fallback: "recusar",
});

const trabalho_falta = ev({
  id: "cons_trabalho_falta",
  kind: "DECISAO",
  tags: ["TRABALHO", "VIDA"],
  chained: true,
  when: (c, d) => (c.p.office_code ? null : d ?? null),
  title: () => "Sentiram a sua falta",
  text: (c, b) =>
    c.party
      ? `Enquanto você fazia trabalho extra, o ${party(c)} se reuniu, e a sua cadeira ficou vazia. Comentaram que "tem gente que só aparece na hora da foto".`
      : `Enquanto você fazia trabalho extra, o grupo do ${b.hood} se reuniu sem você. Comentaram que "tem gente que só aparece quando sobra tempo".`,
  opts: [
    { id: "verdade", label: "Contar que as contas apertaram", hint: "Quem vive isso entende; outros acham desculpa", tone: "safe", run: (c, _b, fx) => {
      fx.reputation(0.8);
      if (c.party) fx.standing(-1);
      else fx.activism(-0.5);
      return "Você falou a verdade. Quem também fecha o mês no aperto veio dar um abraço. Os outros olharam o relógio.";
    } },
    { id: "compensar", label: "Assumir a próxima tarefa do grupo", hint: "Cansa; recupera o respeito", tone: "bold", cost: () => ({ energy: 14 }), run: (c, _b, fx) => {
      if (c.party) fx.standing(3);
      else fx.activism(3);
      fx.fatigue(5);
      return "Você pegou a tarefa que ninguém queria e entregou antes do prazo. O comentário morreu ali.";
    } },
    { id: "nada", label: "Deixar o comentário passar", hint: "A impressão fica", tone: "neutral", run: (c, _b, fx) => {
      if (c.party) fx.standing(-2);
      else fx.activism(-2);
      return "O comentário passou. A impressão, não.";
    } },
  ],
  fallback: "nada",
});

// ================================================================ pré-campanha

const PEDIDOS: Record<string, { o: string; sim: string[]; nao: string[]; contra: string }> = {
  posto: { o: "posto de saúde aberto até as dez da noite", sim: ["trabalhadores_formais", "informais"], nao: ["classe_media"], contra: "quem acha que a cidade já gasta demais" },
  passe: { o: "passagem de graça para estudante", sim: ["jovens_urbanos"], nao: ["classe_media"], contra: "quem não quer pagar essa conta no imposto" },
  barracas: { o: "regularização das barracas do centro", sim: ["informais"], nao: ["classe_media"], contra: "o comércio que paga aluguel na mesma calçada" },
  creche: { o: "creche em tempo integral", sim: ["trabalhadores_formais", "informais"], nao: ["aposentados"], contra: "quem pede o mesmo dinheiro para a saúde dos mais velhos" },
  silencio: { o: "som proibido depois das dez", sim: ["aposentados"], nao: ["jovens_urbanos"], contra: "a turma que vive da noite" },
  estrada: { o: "asfalto na estrada que escoa a produção", sim: ["agro"], nao: ["informais"], contra: "a periferia, que ainda pisa no barro" },
};

const inPre = (c: StoryCtx) => c.phase === "PRE" || c.phase === "CONVENCAO";

const escuta_pedido = ev({
  id: "cons_escuta_pedido",
  kind: "DECISAO",
  tags: ["CAMPANHA", "COMUNIDADE"],
  chained: true,
  when: (c, d) => (inPre(c) && d && PEDIDOS[String(d.pedido)] ? d : null),
  title: () => "Da roda de conversa para o papel",
  text: (_c, b) => `Na roda de conversa do ${b.hood}, o pedido que mais voltou foi ${PEDIDOS[String(b.pedido)].o}. ${b.quem} quer saber se isso entra na sua proposta. Já avisaram que ${PEDIDOS[String(b.pedido)].contra} vai reclamar.`,
  opts: [
    { id: "entrar", label: "Colocar na proposta", hint: "Ganha quem pediu; perde quem é contra", tone: "bold", run: (_c, b, fx) => {
      const x = PEDIDOS[String(b.pedido)];
      fx.seg(x.sim, 0.04, `proposta: ${x.o}`);
      fx.seg(x.nao, -0.025);
      return "Virou item da proposta, com número de página. Na roda teve palma; no outro lado, teve conta de quanto custa.";
    } },
    { id: "estudar", label: "Dizer que vai estudar", hint: "Não perde ninguém; não anima ninguém", tone: "neutral", run: (_c, b, fx) => {
      fx.seg(PEDIDOS[String(b.pedido)].sim, 0.005);
      fx.reputation(-0.3);
      return "\"Vou estudar com carinho.\" Já ouviram essa antes.";
    } },
    { id: "recusar", label: "Dizer que não cabe no orçamento", hint: "Franqueza com quem paga a conta", tone: "safe", run: (_c, b, fx) => {
      const x = PEDIDOS[String(b.pedido)];
      fx.reputation(0.8);
      fx.seg(x.nao, 0.015);
      fx.seg(x.sim, -0.025);
      return "Você mostrou a conta e disse que não promete o que não fecha. Uns respeitaram; outros levantaram da cadeira.";
    } },
  ],
  fallback: "estudar",
});

const convencao_outro_lado = ev({
  id: "cons_convencao_outro_lado",
  kind: "DECISAO",
  tags: ["PARTIDO", "CAMPANHA"],
  chained: true,
  when: (c, d) => (inPre(c) && c.party ? withWho(c, d) : null),
  who: (c, b) => actor(c, b.who),
  title: () => "O outro grupo se sentiu de fora",
  text: (c, b) => `Você passou dias tomando café com um lado do ${party(c)}. ${actor(c, b.who)!.name}, que fala pelo outro, soube por terceiros e mandou recado: "Convenção se ganha com todo mundo."`,
  opts: [
    { id: "sentar", label: "Sentar com o outro lado também", hint: "Mais uma semana de café", tone: "safe", cost: () => ({ energy: 12 }), run: (c, b, fx) => {
      fx.rel(String(b.who), 9);
      fx.standing(2);
      return `Duas horas de conversa e nenhum acordo escrito. Mas ${first(actor(c, b.who))} parou de falar mal de você nos corredores.`;
    } },
    { id: "bancar", label: "Bancar o grupo que já está com você", hint: "Aliados firmes; um adversário dentro de casa", tone: "bold", run: (_c, b, fx) => {
      fx.capital(4);
      fx.rel(String(b.who), -12);
      fx.standing(-2);
      return "Seu grupo fechou de vez com você. O outro também fechou: contra.";
    } },
    { id: "espaco", label: "Oferecer um lugar na sua equipe", hint: "Traz o outro lado para perto; quem já estava reclama", tone: "risky", run: (_c, b, fx) => {
      fx.rel(String(b.who), 14);
      fx.standing(2);
      fx.capital(-4);
      return "O outro lado aceitou na hora. Quem estava com você desde o começo quis saber quanto vale a fidelidade.";
    } },
  ],
  fallback: "bancar",
});

const liderancas_foto = ev({
  id: "cons_liderancas_foto",
  kind: "DECISAO",
  tags: ["CAMPANHA", "COMUNIDADE"],
  chained: true,
  when: (c, d) => (inPre(c) ? d ?? null : null),
  title: () => "Duas lideranças, uma foto só",
  text: () => "No seu encontro com lideranças, a foto saiu com a igreja de um lado e o sindicato do outro. Os dois não se falam há anos, e agora cada um quer saber com quem você está.",
  opts: [
    { id: "igreja", label: "Ficar mais perto da igreja", hint: "Ganha entre evangélicos; perde entre trabalhadores com carteira", tone: "neutral", run: (_c, _b, fx) => {
      fx.seg(["evangelicos"], 0.04, "aproximação com a igreja");
      fx.seg(["trabalhadores_formais"], -0.025);
      return "Você foi ao culto de domingo e sentou na frente. O sindicato tirou a sua foto do mural.";
    } },
    { id: "sindicato", label: "Ficar mais perto do sindicato", hint: "Ganha entre trabalhadores com carteira; perde entre evangélicos", tone: "neutral", run: (_c, _b, fx) => {
      fx.seg(["trabalhadores_formais"], 0.04, "aproximação com o sindicato");
      fx.seg(["evangelicos"], -0.025);
      return "Café na porta da fábrica às cinco da manhã. Na igreja, o convite seguinte não veio.";
    } },
    { id: "dois", label: "Dizer que cabe todo mundo", hint: "Depende do seu jeito", tone: "bold", run: (c, _b, fx) => {
      if (c.roll(0.3 + c.charisma * 0.45)) {
        fx.seg(["evangelicos", "trabalhadores_formais"], 0.015, "conversa com a igreja e o sindicato");
        fx.reputation(0.8);
        return "Você ligou para os dois na mesma tarde e disse a mesma coisa aos dois. Funcionou, desta vez.";
      }
      fx.seg(["evangelicos", "trabalhadores_formais"], -0.015);
      return "Cada lado entendeu que você estava com o outro.";
    } },
  ],
  fallback: "dois",
});

const FRASES_ANTIGAS = [
  "dizia que político nenhum presta",
  "reclamava que \"audiência pública é perda de tempo\"",
  "defendia o contrário do que defende hoje sobre o ônibus da cidade",
  "chamava carro de som de \"castigo\"",
  "dizia que jamais entraria na política",
];

const redes_antigo = ev({
  id: "cons_redes_antigo",
  kind: "DECISAO",
  tags: ["REDES", "IMPRENSA"],
  chained: true,
  expires: 3,
  when: (_c, d) => d ?? null,
  title: () => "Acharam um comentário antigo seu",
  text: (_c, b) => `Com mais gente acompanhando o seu perfil, alguém foi cavar e achou um comentário seu de ${b.anos} anos atrás. Nele, você ${b.frase}. O print está rodando.`,
  opts: [
    { id: "assumir", label: "Assumir e dizer que mudou de ideia", hint: "Honesto; dá assunto para mais um dia", tone: "safe", run: (_c, _b, fx) => {
      fx.reputation(0.5);
      fx.visibility(0.8);
      fx.momentum(-0.005, "comentário antigo");
      return "\"Escrevi, errei e mudei.\" Teve quem aplaudisse e teve quem guardasse o print para depois.";
    } },
    { id: "manter", label: "Brincar com o assunto", hint: "Depende de carisma", tone: "bold", run: (c, _b, fx) => {
      if (c.roll(0.3 + c.charisma * 0.5)) {
        fx.visibility(2);
        fx.reputation(0.8);
        return "Você leu o comentário em voz alta, com cara de velório. Até quem espalhou o print riu.";
      }
      fx.visibility(1);
      fx.reputation(-1.5);
      return "A graça não chegou do outro lado. Agora são dois vídeos para explicar.";
    } },
    { id: "apagar", label: "Apagar e não falar nada", hint: "O print já existe", tone: "risky", run: (c, _b, fx) => {
      if (c.roll(0.45)) return "Você apagou, ninguém insistiu, e o assunto sumiu na terça.";
      fx.reputation(-2);
      return "\"Apagou por quê?\" O comentário sumiu do seu perfil e apareceu em todos os outros.";
    } },
  ],
  fallback: "apagar",
});

const CORTES = ["quer fechar escola", "não liga para a fila do posto", "acha que o povo reclama demais", "quer aumentar imposto para todo mundo"];

const entrevista_corte = ev({
  id: "cons_entrevista_corte",
  kind: "DECISAO",
  tags: ["IMPRENSA"],
  chained: true,
  expires: 3,
  when: (_c, d) => d ?? null,
  title: () => "Doze segundos da sua entrevista",
  text: (_c, b) => `Um trecho de doze segundos da sua entrevista está rodando sem a pergunta que veio antes. Cortado assim, parece que você ${b.frase}.`,
  opts: [
    { id: "inteira", label: "Publicar a entrevista inteira", hint: "Resolve para quem assiste até o fim", tone: "safe", cost: () => ({ energy: 6 }), run: (c, _b, fx) => {
      fx.visibility(1);
      if (c.roll(0.6)) {
        fx.reputation(0.5);
        return "Quem quis entender, entendeu. O corte perdeu a graça em dois dias.";
      }
      fx.reputation(-0.5);
      return "Quarenta minutos contra doze segundos. Adivinhe qual dos dois rodou mais.";
    } },
    { id: "dura", label: "Gravar uma resposta dura", hint: "Aparece mais; pode piorar", tone: "bold", run: (c, _b, fx) => {
      fx.visibility(2.5);
      if (c.roll(0.3 + c.charisma * 0.5)) {
        fx.reputation(1);
        fx.momentum(0.01, "resposta ao corte da entrevista");
        return "Trinta segundos, olho na câmera, nenhum palavrão. A resposta passou o corte.";
      }
      fx.reputation(-1.5);
      fx.momentum(-0.01, "resposta ao corte da entrevista");
      return "Você respondeu com raiva, e a raiva virou o assunto.";
    } },
    { id: "passar", label: "Deixar passar", hint: "Pode morrer sozinho, pode virar verdade", tone: "neutral", run: (c, _b, fx) => {
      if (c.roll(0.5)) return "Três dias depois, a internet já brigava por outra coisa.";
      fx.reputation(-1.3);
      return "Ninguém desmentiu, então muita gente acreditou.";
    } },
  ],
  fallback: "passar",
});

// ================================================================ mandato

const fiscalizar_emenda = ev({
  id: "cons_fiscalizar_emenda",
  kind: "DECISAO",
  tags: ["MANDATO", "BASTIDORES"],
  chained: true,
  when: (c, d) => (quotaLeft(c) > 0 ? d ?? null : null),
  title: () => "Sua emenda parou na fila",
  text: () => "Uma das suas emendas deste ano travou na liberação. \"Falta um documento\", dizem. Faltou logo depois da sua fiscalização. Ninguém assume, mas no corredor contam que quem aperta espera mais.",
  opts: [
    { id: "tribuna", label: "Levar o caso para a tribuna", hint: "Aplauso e nome em alta; a emenda fica presa", tone: "bold", run: (_c, _b, fx) => {
      fx.visibility(2.5);
      fx.reputation(1);
      fx.approval(0.9, "Denunciou a emenda travada");
      fx.holdAmendment();
      return "Você mostrou os protocolos ao vivo e a galeria aplaudiu. A emenda continuou presa: você tem uma a menos neste ano.";
    } },
    { id: "recuar", label: "Dar um tempo na fiscalização", hint: "A emenda anda; seu eleitor percebe", tone: "risky", run: (_c, _b, fx) => {
      fx.capital(2);
      fx.reputation(-1.2);
      fx.approval(-1, "Diminuiu a fiscalização do governo");
      return "O documento que faltava apareceu no mesmo dia. Quem esperava a sua próxima cobrança também reparou.";
    } },
    { id: "papel", label: "Refazer o processo com a equipe", hint: "Trabalho de formiga; pode não dar tempo", tone: "safe", cost: () => ({ energy: 14 }), run: (c, _b, fx) => {
      if (c.roll(0.4 + c.competence * 0.4)) {
        fx.capital(1);
        return "Três noites de carimbo, e o processo ficou sem um furo. A emenda saiu sem você baixar a voz.";
      }
      fx.holdAmendment();
      return "O processo ficou perfeito e chegou depois do prazo. Você tem uma emenda a menos neste ano.";
    } },
  ],
  fallback: "recuar",
});

const fiscalizar_pedidos = ev({
  id: "cons_fiscalizar_pedidos",
  kind: "OPORTUNIDADE",
  tags: ["MANDATO", "COMUNIDADE"],
  chained: true,
  expires: 6,
  when: (c, d) => (c.p.office_code ? d ?? null : null),
  title: () => "Abriram a porteira das reclamações",
  text: (_c, b) => `Sua fiscalização virou assunto, e agora todo mundo quer ser fiscalizado a favor: chegaram ${b.n} relatos de obra parada, remédio em falta e rua escura. O gabinete não dá conta de todos.`,
  opts: [
    { id: "mutirao", label: "Fazer um mutirão para responder todos", hint: "A equipe vira a noite com você", tone: "safe", cost: () => ({ energy: 16 }), run: (_c, _b, fx) => {
      fx.approval(1.4, "Respondeu os relatos que chegaram ao gabinete");
      fx.reputation(0.8);
      fx.fatigue(4);
      return "Cada pessoa recebeu uma resposta com nome e número. Nem tudo se resolveu, e mesmo assim agradeceram.";
    } },
    { id: "cinco", label: "Levar os cinco piores casos ao plenário", hint: "Repercute; quem ficou de fora reclama", tone: "bold", run: (_c, _b, fx) => {
      fx.visibility(2);
      fx.approval(0.5, "Levou casos da população ao plenário");
      fx.reputation(-0.6);
      return "Cinco histórias, cinco nomes, silêncio no plenário. Nos comentários, a pergunta: e a minha rua?";
    } },
    { id: "padrao", label: "Mandar a resposta padrão", hint: "Poupa a equipe; frustra quem escreveu", tone: "neutral", run: (_c, _b, fx) => {
      fx.approval(-0.9, "Deixou relatos da população sem resposta");
      return "\"Agradecemos o contato.\" Alguém respondeu com uma foto do buraco, e mais nada.";
    } },
  ],
  fallback: "padrao",
});

const emenda_outra_cidade = ev({
  id: "cons_emenda_outra_cidade",
  kind: "DECISAO",
  tags: ["MANDATO"],
  chained: true,
  when: (c, d) => (c.p.office_code && EMENDA_COTA[c.p.office_code] ? d ?? null : null),
  title: (_c, b) => `${cap(String(b.outra))} quer saber por que ficou de fora`,
  text: (_c, b) => `A sua emenda foi para ${b.cidade}. ${cap(String(b.em_outra))}, a pergunta tomou conta dos grupos e da rádio: o que eles fizeram de errado? As mensagens não param de chegar ao gabinete.`,
  opts: [
    { id: "prometer", label: "Prometer a próxima emenda para lá", hint: "Acalma agora; vão cobrar em alguns meses", tone: "risky", run: (c, b, fx) => {
      fx.approval(0.8, `Prometeu emenda para ${b.outra}`);
      fx.flag("emenda_prometida", String(b.alvo));
      fx.schedule("cons_emenda_promessa", [100, 130], { alvo: String(b.alvo), outra: String(b.outra), origem: `a promessa de emenda para ${b.outra}`, origem_dia: c.date });
      return `Você deu a palavra ao vivo na rádio. ${cap(String(b.em_outra))}, já tem gente contando os dias.`;
    } },
    { id: "visitar", label: "Ir até lá explicar a escolha", hint: "Cansa; quem ouve respeita", tone: "safe", cost: () => ({ energy: 14 }), run: (c, b, fx) => {
      fx.reputation(0.8);
      if (b.municipio) addBase(c.st, String(b.alvo), 0.3);
      return `Você mostrou a fila de pedidos e por que escolheu ${b.cidade}. Não saiu aplauso, saiu aperto de mão.`;
    } },
    { id: "assumir", label: "Dizer que não dá para atender todo mundo", hint: "Quem recebeu defende você; quem não recebeu, não", tone: "bold", run: (_c, b, fx) => {
      fx.capital(2);
      fx.approval(-1.2, `Deixou ${b.outra} sem emenda`);
      return `${cap(String(b.em_cidade))}, você virou exemplo de quem decide. ${cap(String(b.em_outra))}, virou exemplo também.`;
    } },
  ],
  fallback: "assumir",
});

const emenda_promessa = ev({
  id: "cons_emenda_promessa",
  kind: "DECISAO",
  tags: ["MANDATO", "IMPRENSA"],
  chained: true,
  // cumprida antes do prazo, a promessa sai da memória (grantAmendment) e ninguém cobra
  when: (c, d) => (c.p.office_code && EMENDA_COTA[c.p.office_code] && d && c.flag("emenda_prometida") === d.alvo ? d : null),
  title: (_c, b) => `${cap(String(b.outra))} ainda espera a emenda`,
  text: (_c, b) => `Faz meses que você prometeu a próxima emenda para ${b.outra}. Não chegou nada, e o vídeo da promessa voltou a rodar.`,
  opts: [
    { id: "agora", label: "Mandar a emenda agora", hint: "Usa uma emenda da cota do ano", tone: "safe", requires: (c) => amendmentBlocked(c.ctx, c.p, c.st), run: (c, b, fx) => {
      fx.unflag("emenda_prometida");
      const r = fx.track(() => grantAmendment(c.ctx, c.p, c.st, String(b.alvo), 1));
      return `${brl(r.value)} para ${b.outra}, com atraso e com cerimônia. A promessa saiu do vídeo e foi para o chão.`;
    } },
    { id: "desculpas", label: "Pedir desculpas e dar um novo prazo", hint: "Custa um pouco de confiança", tone: "neutral", run: (_c, b, fx) => {
      fx.unflag("emenda_prometida");
      fx.reputation(-1);
      fx.approval(-1, `Atrasou a emenda prometida para ${b.outra}`);
      return "Você pediu desculpas olhando para a câmera. Aceitaram as desculpas; o prazo novo, nem ouviram.";
    } },
    { id: "burocracia", label: "Culpar a burocracia", hint: "Às vezes cola", tone: "risky", run: (c, b, fx) => {
      fx.unflag("emenda_prometida");
      if (c.roll(0.4)) return "\"É o sistema.\" Desta vez, colou.";
      fx.reputation(-1.8);
      fx.approval(-1.8, `Não cumpriu a emenda prometida para ${b.outra}`);
      return "Alguém pediu o número do processo. Não tinha processo.";
    } },
  ],
  fallback: "desculpas",
});

const voto_grupo = ev({
  id: "cons_voto_grupo",
  kind: "DECISAO",
  tags: ["MANDATO"],
  chained: true,
  when: (c, d) => (c.p.office_code ? d ?? null : null),
  title: () => "Querem conversar sobre o seu voto",
  text: (_c, b) => `O seu voto ${b.voto} em "${b.projeto}" virou assunto. Um grupo que pensa o contrário está na porta do gabinete e quer ouvir de você, não da assessoria.`,
  opts: [
    { id: "descer", label: "Descer e conversar", hint: "Depende do seu jeito", tone: "bold", cost: () => ({ energy: 8 }), run: (c, _b, fx) => {
      if (c.roll(0.35 + c.charisma * 0.45)) {
        fx.reputation(1.2);
        fx.approval(0.9, "Recebeu quem discorda do seu voto");
        return "Ninguém mudou de ideia, mas pararam de gritar. Um deles pediu foto.";
      }
      fx.reputation(-0.6);
      fx.visibility(1);
      return "A conversa virou bate-boca, e o bate-boca virou vídeo.";
    } },
    { id: "nota", label: "Manter o voto e explicar por escrito", hint: "O partido gosta; o grupo, não", tone: "safe", run: (_c, _b, fx) => {
      fx.standing(2);
      fx.reputation(-0.8);
      return "Duas páginas bem escritas. O grupo leu em voz alta, na porta, com entonação.";
    } },
    { id: "rever", label: "Dizer que pode rever o voto", hint: "Agrada quem está na porta; irrita quem contava com você", tone: "risky", run: (_c, _b, fx) => {
      fx.approval(0.8, "Aceitou rever um voto");
      fx.standing(-2);
      fx.capital(-3);
      return "O grupo foi embora comemorando. A liderança ligou antes de você subir a escada.";
    } },
  ],
  fallback: "nota",
});

// ================================================================ ideias em público

const CAUSA: Record<Axis, { neg: string; pos: string }> = {
  economy: { neg: "por mais investimento público", pos: "por menos imposto e menos burocracia" },
  social: { neg: "por mais direitos e respeito às diferenças", pos: "pela família e pelos valores tradicionais" },
  security: { neg: "pelos direitos humanos na segurança", pos: "por leis mais duras contra o crime" },
  institutions: { neg: "por mais participação do povo nas decisões", pos: "por um governo com mais força para decidir" },
  environment: { neg: "por mais obras e menos travas ambientais", pos: "pela proteção das matas e dos rios" },
  federalism: { neg: "por regras iguais no país inteiro", pos: "por mais poder para estados e cidades" },
};

const artigo_resposta = ev({
  id: "cons_artigo_resposta",
  kind: "OPORTUNIDADE",
  tags: ["IMPRENSA", "DEBATE"],
  chained: true,
  expires: 5,
  when: withWho,
  who: (c, b) => actor(c, b.who),
  title: (c, b) => `${first(actor(c, b.who))} respondeu ao seu artigo`,
  text: (c, b) => `Saiu uma resposta de página inteira ao que você escreveu sobre ${b.tema}. Quem assina é ${actor(c, b.who)!.name}, e o título já diz tudo: "Bonito no papel".`,
  opts: [
    { id: "replica", label: "Escrever a réplica", hint: "Treina o argumento; depende de preparo", tone: "safe", cost: () => ({ energy: 8 }), run: (c, _b, fx) => {
      fx.debate(2);
      if (c.roll(0.3 + c.competence * 0.5)) {
        fx.reputation(1);
        fx.visibility(1);
        return "Você respondeu ponto por ponto, com dado e sem ofensa. Um professor levou os dois textos para a sala de aula.";
      }
      fx.reputation(-1);
      return "Sua réplica tinha um número errado. Foi a única frase que todo mundo leu.";
    } },
    { id: "debate", label: "Chamar para um debate aberto", hint: "Plateia, holofote e risco", tone: "bold", cost: () => ({ energy: 12 }), run: (c, b, fx) => {
      fx.debate(3);
      fx.visibility(2);
      if (c.roll(0.3 + c.charisma * 0.45)) {
        fx.reputation(1);
        fx.rel(String(b.who), 5);
        return "Auditório cheio, aplauso para os dois lados. Vocês saíram discordando, e tomaram café juntos.";
      }
      fx.reputation(-1.3);
      return "Faltou resposta para a terceira pergunta. O silêncio durou quatro segundos e virou corte.";
    } },
    { id: "cafe", label: "Ligar e marcar um café", hint: "Ganha um contato; a polêmica morre", tone: "neutral", run: (c, b, fx) => {
      fx.rel(String(b.who), 9);
      fx.visibility(-0.5);
      return `${first(actor(c, b.who))} topou o café. O jornal perdeu a briga, e você ganhou um telefone.`;
    } },
  ],
  fallback: "cafe",
});

const causa_manifesto = ev({
  id: "cons_causa_manifesto",
  kind: "DECISAO",
  tags: ["COMUNIDADE", "BASTIDORES"],
  chained: true,
  when: (_c, d) => (d && CAUSA[String(d.eixo) as Axis] ? d : null),
  title: () => "Seu nome no manifesto",
  text: (_c, b) => `A turma da causa em que você foi ajudar vai publicar um manifesto ${causaOf(b)}. Querem o seu nome entre os primeiros. Manifesto tem lado, e o outro lado também lê.`,
  opts: [
    { id: "assinar", label: "Assinar entre os primeiros", hint: "Marca posição: agrada um lado e afasta o outro", tone: "bold", run: (c, b, fx) => {
      fx.activism(4);
      fx.visibility(1.5);
      const mood = stateMood(c, b);
      if (mood > 0) fx.reputation(0.9);
      else if (mood < 0) fx.reputation(-1.3);
      if (partyAgainst(c, b)) fx.standing(-3);
      return `${mood > 0 ? "Boa parte do estado pensa como o manifesto, e o seu nome apareceu bem." : mood < 0 ? "Boa parte do estado pensa o contrário, e o seu nome estava lá em cima da lista." : "Metade dos comentários elogiou. A outra metade, não."}${partyAgainst(c, b) ? ` No ${party(c)}, perguntaram se você leu o programa do partido.` : ""}`;
    } },
    { id: "ajudar", label: "Ajudar a divulgar, sem assinar", hint: "Fica perto da causa; nem todos perdoam", tone: "safe", cost: () => ({ energy: 5 }), run: (_c, _b, fx) => {
      fx.activism(1.5);
      return "Você ajudou nos bastidores. Alguém notou que faltava um nome na lista.";
    } },
    { id: "recusar", label: "Não assinar", hint: "Não se compromete; a turma sente", tone: "neutral", run: (c, b, fx) => {
      fx.activism(-3);
      if (partyAgainst(c, b)) fx.standing(2);
      return `A turma agradeceu a sinceridade e tirou você do grupo de mensagens.${partyAgainst(c, b) ? ` No ${party(c)}, respiraram.` : ""}`;
    } },
  ],
  fallback: "recusar",
});

const causaOf = (b: Binding) => CAUSA[String(b.eixo) as Axis][Number(b.lado) > 0 ? "pos" : "neg"];

/** O que o eleitorado do estado pensa do tema: 1 concorda, −1 discorda, 0 dividido. */
export function stateMood(c: StoryCtx, b: { eixo?: string | number; lado?: string | number }): -1 | 0 | 1 {
  const axis = String(b.eixo) as Axis;
  let lean = 0;
  for (const s of c.ctx.t.voter_segments.values()) if (s.uf === c.p.uf) lean += s.ideology[axis] * s.weight;
  const v = lean * (Number(b.lado) > 0 ? 1 : -1);
  return v >= 8 ? 1 : v <= -8 ? -1 : 0;
}

/** O partido do personagem defende o contrário? */
export function partyAgainst(c: StoryCtx, b: { eixo?: string | number; lado?: string | number }): boolean {
  return !!c.party && c.party.ideology[String(b.eixo) as Axis] * (Number(b.lado) > 0 ? 1 : -1) <= -20;
}

export const CONSEQUENCE_EVENTS: EventDef[] = [
  conversa_vazou,
  conversa_pedido,
  evento_prometeu,
  promessa_vence,
  evento_outro_bairro,
  base_panfletos,
  base_espaco,
  trabalho_cliente,
  trabalho_falta,
  escuta_pedido,
  convencao_outro_lado,
  liderancas_foto,
  redes_antigo,
  entrevista_corte,
  fiscalizar_emenda,
  fiscalizar_pedidos,
  emenda_outra_cidade,
  emenda_promessa,
  voto_grupo,
  artigo_resposta,
  causa_manifesto,
];

// ================================================================ de qual ação vem cada um

function quotaLeft(c: StoryCtx): number {
  const total = c.p.office_code ? (EMENDA_COTA[c.p.office_code] ?? 0) : 0;
  return total - Number(c.flag(emendaKey(c.date)) ?? 0);
}

export interface Echo {
  def: string;
  actions: string[];
  /** dias até alguém reagir */
  days: [number, number];
  /** máximo por carreira */
  max?: number;
  /** o que a reação carrega; null = não cabe agora */
  data: (c: StoryCtx, params: Record<string, string>) => Binding | null;
}

const partyBinding = (p: PersonRow, c: StoryCtx) => ({ de: p.party_id ?? "", sigla: (p.party_id && c.ctx.t.parties.get(p.party_id)?.acronym) || "" });

export const ECHOES: Echo[] = [
  { def: "cons_conversa_vazou", actions: ["conversar"], days: [3, 8], data: (c, prm) => {
    const t = c.ctx.person(prm.target);
    return canAct(t) && c.party && t.party_id && t.party_id !== c.party.id ? { who: t.id, ...partyBinding(t, c), origem: `a conversa com ${t.name}` } : null;
  } },
  { def: "cons_conversa_pedido", actions: ["conversar"], days: [4, 12], data: (c, prm) => {
    const t = c.ctx.person(prm.target);
    return canAct(t) ? { who: t.id, hood: bairro(c, "foto"), ...partyBinding(t, c), origem: `a conversa com ${t.name}` } : null;
  } },
  { def: "cons_evento_prometeu", actions: ["evento_local"], days: [4, 11], data: (c) => {
    const hood = home(c);
    return { hood, coisa: c.rng.pick(COISAS), quem: c.rng.pick(NOMES), origem: `o evento comunitário no ${hood}` };
  } },
  { def: "cons_evento_outro_bairro", actions: ["evento_local"], days: [3, 9], data: (c) => {
    const hood = home(c);
    const outro = hoodOtherThan(c, hood);
    return outro ? { hood, outro, origem: `o evento comunitário no ${hood}` } : null;
  } },
  { def: "cons_base_panfletos", actions: ["militancia"], days: [3, 6], data: (c) => ({ hood: bairro(c, `base:${c.date.slice(0, 7)}`), origem: "o trabalho de base" }) },
  { def: "cons_base_espaco", actions: ["militancia"], days: [6, 15], data: (c) => {
    if (!c.party || postRankOf(c) >= 2) return null;
    const lead = partyLeader(c.ctx, c.p, c.party);
    const who = partyPeople(c.ctx, c.p, c.party).filter((x) => x.id !== lead.id && !x.office_code)[0] ?? findFigure(c.ctx, c.p, `base:${c.party.id}`, `coordenação de base do ${c.party.acronym}`, { partyId: c.party.id, ideology: c.party.ideology, age: [24, 55], reputation: 42 });
    return { who: who.id, partido: c.party.id, origem: "o trabalho de base" };
  } },
  { def: "cons_trabalho_cliente", actions: ["trabalhar"], days: [5, 14], data: (c) => ({ v: c.money(Math.max(900, c.salary * 0.45)), origem: "o trabalho extra" }) },
  { def: "cons_trabalho_falta", actions: ["trabalhar"], days: [3, 8], data: (c) => ({ hood: home(c), origem: "o trabalho extra" }) },
  { def: "cons_escuta_pedido", actions: ["pre_escuta"], days: [3, 9], data: (c) => {
    const hood = bairro(c, `roda:${c.date.slice(0, 7)}`);
    return { hood, pedido: c.rng.pick(Object.keys(PEDIDOS)), quem: c.rng.pick(NOMES), origem: `a roda de conversa no ${hood}` };
  } },
  { def: "cons_convencao_outro_lado", actions: ["pre_costurar_convencao"], days: [3, 9], data: (c) => {
    if (!c.party) return null;
    const lead = partyLeader(c.ctx, c.p, c.party);
    const who = partyPeople(c.ctx, c.p, c.party).filter((x) => x.id !== lead.id).sort((a, b) => b.reputation - a.reputation)[0] ?? findFigure(c.ctx, c.p, `outro-lado:${c.party.id}`, `liderança de uma ala do ${c.party.acronym}`, { partyId: c.party.id, ideology: c.party.ideology, age: [35, 66], reputation: 48 });
    return { who: who.id, origem: "os cafés para a convenção" };
  } },
  { def: "cons_liderancas_foto", actions: ["pre_encontro_liderancas"], days: [3, 7], max: 2, data: () => ({ origem: "o encontro com lideranças" }) },
  { def: "cons_redes_antigo", actions: ["pre_redes", "publicar_post"], days: [3, 12], max: 2, data: (c) => ({ anos: c.rng.int(4, 11), frase: c.rng.pick(FRASES_ANTIGAS), origem: "a sua presença nas redes" }) },
  { def: "cons_entrevista_corte", actions: ["pre_entrevista", "entrevista", "podcast"], days: [3, 7], data: (c) => ({ frase: c.rng.pick(CORTES), origem: "a sua entrevista" }) },
  { def: "cons_fiscalizar_emenda", actions: ["fiscalizar_governo"], days: [4, 12], data: (c) => (quotaLeft(c) > 0 ? { origem: "a fiscalização do governo" } : null) },
  { def: "cons_fiscalizar_pedidos", actions: ["fiscalizar_governo"], days: [3, 9], data: (c) => ({ n: c.rng.int(9, 32) * 10 - c.rng.int(1, 9), origem: "a fiscalização do governo" }) },
  { def: "cons_emenda_outra_cidade", actions: ["destinar_emenda"], days: [3, 10], data: (c, prm) => {
    const city = canonicalGeo(prm.city ?? "");
    const name = cityName(c.ctx.s, city);
    if (!name || c.flag("emenda_prometida")) return null;
    if (c.p.office_code === "VEREADOR") {
      // o vereador só manda para a própria cidade: quem reclama é outro bairro
      const a = home(c);
      const b = hoodOtherThan(c, a);
      return b ? { cidade: `o bairro ${a}`, em_cidade: `no bairro ${a}`, outra: `o bairro ${b}`, em_outra: `no bairro ${b}`, alvo: city, municipio: 0, origem: "a sua emenda" } : null;
    }
    const uf = c.ctx.s.cities?.get(city)?.uf;
    const big = [...(c.ctx.s.cities?.values() ?? [])].filter((x) => x.uf === uf && x.id !== city).sort((x, y) => y.electorate - x.electorate).slice(0, 14);
    if (!big.length) return null;
    const other = c.rng.pick(big);
    return { cidade: name, em_cidade: `em ${name}`, outra: other.name, em_outra: `em ${other.name}`, alvo: other.id, municipio: 1, origem: `a sua emenda para ${name}` };
  } },
  { def: "cons_voto_grupo", actions: ["votar_projeto"], days: [3, 7], data: (c, prm) => {
    const bill = c.ctx.t.bills.get(prm.bill ?? "");
    if (!bill || bill.votes.impeachment || (prm.vote !== "SIM" && prm.vote !== "NAO")) return null;
    const title = bill.title.length > 90 ? `${bill.title.slice(0, 88).trimEnd()}…` : bill.title;
    return { projeto: title, voto: prm.vote === "SIM" ? "a favor" : "contra", origem: "o seu voto no plenário" };
  } },
  { def: "cons_artigo_resposta", actions: ["artigo"], days: [3, 8], data: (c, prm) => {
    const axis = prm.axis as Axis;
    if (!AXIS_INFO[axis]) return null;
    const who = findFigure(c.ctx, c.p, "colunista", "colunista do jornal da cidade", { age: [32, 68], reputation: 55 });
    return { who: who.id, tema: AXIS_INFO[axis].label.toLowerCase(), origem: "o seu artigo" };
  } },
  { def: "cons_causa_manifesto", actions: ["voluntariado"], days: [4, 12], data: (_c, prm) => (AXIS_INFO[prm.axis as Axis] ? { eixo: prm.axis, lado: Number(prm.side) >= 0 ? 1 : -1, origem: "o voluntariado" } : null) },
];

/** Ações que podem deixar alguma reação para depois. */
export const ECHO_ACTIONS: ReadonlySet<string> = new Set(ECHOES.flatMap((x) => x.actions));

/** dias até a mesma reação poder voltar */
const ECHO_REST = 75;
/** reações esperando ao mesmo tempo */
const ECHO_OPEN = 2;
const COUNT = "acoes_sem_reacao";

/**
 * Depois de uma ação, talvez alguém reaja daqui a alguns dias. A chance cresce a cada ação sem
 * reação (e volta a zero quando uma é marcada): quem joga muito não é soterrado, e quem joga pouco
 * também vê que o que faz tem volta.
 */
export function rollEcho(ctx: Ctx, p: PersonRow, st: PersonStateRow, actionId: string, params: Record<string, string>, rng: Rng): boolean {
  if (!ECHO_ACTIONS.has(actionId)) return false;
  const s = storyOf(st, p, ctx.date);
  const n = Number(s.flags[COUNT] ?? 0) + 1;
  s.flags[COUNT] = n;
  if (s.queue.filter((q) => q.def.startsWith("cons_") && ECHOES.some((x) => x.def === q.def)).length >= ECHO_OPEN) return false;
  if (!rng.chance(Math.min(0.4, 0.03 + 0.035 * n))) return false;
  const c = new StoryCtx(ctx, p, st, rng);
  const ready = ECHOES.filter(
    (x) =>
      x.actions.includes(actionId) &&
      (s.seen[x.def]?.n ?? 0) < (x.max ?? Infinity) &&
      c.since(x.def) >= ECHO_REST &&
      !s.queue.some((q) => q.def === x.def) &&
      !s.pending.some((e) => e.def === x.def),
  );
  // a que aconteceu menos vezes vem primeiro; no empate, sorteio
  const order = ready.map((x) => ({ x, k: (s.seen[x.def]?.n ?? 0) + rng.float() * 0.9 })).sort((a, b) => a.k - b.k);
  for (const { x } of order) {
    const data = x.data(c, params);
    if (!data) continue;
    scheduleStory(st, x.def, addDays(ctx.date, rng.int(x.days[0], x.days[1])), { ...data, origem_dia: ctx.date });
    s.flags[COUNT] = 0;
    return true;
  }
  return false;
}
