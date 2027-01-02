import type { Axis } from "../../ideology";
import type { PersonRow } from "../../types";
import type { StoryCtx } from "../context";
import { vary, type ChoiceDef, type EventDef } from "../def";
import type { Effects } from "../effects";
import type { Binding, ChoiceTone } from "../types";
import { canAct } from "../world";
import { partyAgainst, stateMood } from "./consequencias";
import { actor, bairro, city, first } from "./util";

/**
 * Posts de políticos fictícios na passagem dos dias, com resposta para escolher (ideia de uma
 * pessoa que joga). Aparecem de vez em quando, mais para quem é mais conhecido, e ignorar é uma
 * resposta como as outras: não custa nada. Cada resposta ganha de um lado e perde do outro
 * (visibilidade, reputação, a relação com quem postou, o prestígio no partido).
 *
 * Só fictícios postam. O post é um acontecimento do personagem e não vai para a "Rede social" do
 * mundo, onde só jogadores publicam (cada um vive os próprios dias, às vezes à frente do mundo).
 */

export const SOCIAL_POST = "redes_post";
/** dias de folga entre um post e outro */
export const SOCIAL_REST = 3;

/** Chance por dia: quase nenhuma para um desconhecido, perto de uma por semana para quem todo mundo conhece. */
export function postChance(p: Pick<PersonRow, "visibility" | "office_code">): number {
  return Math.min(0.22, 0.008 + (p.visibility + (p.office_code ? 8 : 0)) * 0.0026);
}

interface Opt {
  id: string;
  label: string;
  hint: string;
  tone: ChoiceTone;
  energy?: number;
  run: (c: StoryCtx, b: Binding, fx: Effects, who: PersonRow) => string;
}

/** quem já é muito conhecido ganha pouco a cada resposta */
const seen = (c: StoryCtx, fx: Effects, v: number) => fx.visibility(Math.round(v * Math.max(0.3, 1 - c.p.visibility / 115) * 10) / 10);
const prepared = (c: StoryCtx) => c.roll(0.3 + c.competence * 0.35 + (c.st.debate_prep / 100) * 0.25);
const funny = (c: StoryCtx) => c.roll(0.25 + c.charisma * 0.5);
const sameParty = (c: StoryCtx, who: PersonRow) => !!c.p.party_id && who.party_id === c.p.party_id;
const rival = (c: StoryCtx, who: PersonRow) => !!c.p.party_id && !!who.party_id && who.party_id !== c.p.party_id;

const IGNORE: Opt = { id: "ignorar", label: "Ignorar", hint: "Não custa nada", tone: "neutral", run: (c) => vary(c, "ignorar", ["Você leu, pensou e guardou o celular. Ninguém cobrou.", "Você passou para o próximo vídeo. A vida seguiu.", "Você deixou para lá. Amanhã a conversa é outra."]) };

// ================================================================ ideias (o estado e o partido também têm lado)

interface Idea {
  key: string;
  axis: Axis;
  /** lado de quem postou: 1 ou -1 no eixo */
  side: 1 | -1;
  text: string;
  agree: string;
  reply: string;
  joke: string;
}

const IDEAS: Idea[] = [
  { key: "domingo+", axis: "economy", side: 1, text: "Comércio aberto aos domingos: quem quer trabalhar agradece, quem quer comprar também. Deixem a cidade funcionar.", agree: "Concordar: quem quer trabalhar, trabalha", reply: "Lembrar de quem não escolhe a folga", joke: "Perguntar se o gabinete também abre no domingo" },
  { key: "domingo-", axis: "economy", side: -1, text: "Domingo é dia de almoço em família, não de caixa de loja. Descanso também é direito.", agree: "Defender o descanso junto", reply: "Dizer que o domingo paga o aluguel de muita gente", joke: "Perguntar quem vai buscar o refrigerante do almoço" },
  { key: "imposto+", axis: "economy", side: 1, text: "Cada real de imposto a menos vira emprego na padaria da esquina. Simples assim.", agree: "Concordar e pedir menos imposto", reply: "Perguntar o que fecha para compensar", joke: "Pedir o endereço dessa padaria" },
  { key: "imposto-", axis: "economy", side: -1, text: "Toda vez que cortam imposto, falta remédio no posto. A conta sempre chega para o mesmo povo.", agree: "Concordar: serviço público custa", reply: "Dizer que o problema é como se gasta", joke: "Perguntar se o remédio vem junto com o boleto" },
  { key: "carnaval+", axis: "social", side: 1, text: "Dinheiro público no carnaval? Primeiro a creche, depois o trio elétrico.", agree: "Concordar: creche primeiro", reply: "Mostrar quanto o carnaval traz para a cidade", joke: "Perguntar em que bloco a pessoa vai sair" },
  { key: "carnaval-", axis: "social", side: -1, text: "Carnaval de rua é cultura, renda e emprego. Quem quer cortar a verba não conhece a própria cidade.", agree: "Defender o carnaval de rua", reply: "Perguntar quanto custa e quem paga", joke: "Pedir para ver a fantasia deste ano" },
  { key: "escola+", axis: "social", side: 1, text: "Uniforme, horário e respeito a quem ensina. Onde tem ordem, tem aprendizado.", agree: "Concordar: sem ordem não tem aula", reply: "Dizer que o que falta é salário para professor", joke: "Perguntar quem vai conferir se a cama foi arrumada" },
  { key: "escola-", axis: "social", side: -1, text: "Escola precisa de biblioteca aberta e professor bem pago, não de quartel.", agree: "Concordar: valorizar quem ensina", reply: "Dizer que disciplina também ensina", joke: "Perguntar qual foi o último livro que a pessoa terminou" },
  { key: "guarda+", axis: "security", side: 1, text: "Guarda municipal armada já. Quem é contra nunca esperou ônibus às onze da noite.", agree: "Apoiar a guarda armada", reply: "Dizer que rua iluminada protege mais", joke: "Perguntar quando a pessoa pegou ônibus pela última vez" },
  { key: "guarda-", axis: "security", side: -1, text: "Arma na mão da guarda não acende poste. Segurança começa com rua iluminada e escola aberta.", agree: "Concordar: luz na rua primeiro", reply: "Dizer que assaltante não espera o poste acender", joke: "Oferecer uma lanterna" },
  { key: "camera+", axis: "security", side: 1, text: "Câmera em toda esquina. Bandido odeia, morador agradece.", agree: "Concordar: câmera inibe o crime", reply: "Perguntar quem vai guardar as imagens", joke: "Pedir uma câmera para filmar o buraco da sua rua" },
  { key: "camera-", axis: "security", side: -1, text: "Querem câmera em toda esquina e ninguém explica quem guarda as imagens. Privacidade também é segurança.", agree: "Concordar e pedir regra clara", reply: "Dizer que quem foi assaltado quer a câmera", joke: "Perguntar o que a pessoa anda fazendo na esquina" },
  { key: "arvore+", axis: "environment", side: 1, text: "Derrubaram as árvores da avenida para caber mais carro. Em janeiro a gente conversa sobre o calor.", agree: "Defender as árvores", reply: "Dizer que a avenida precisava da obra", joke: "Sugerir estacionar na sombra do asfalto" },
  { key: "arvore-", axis: "environment", side: -1, text: "Obra parada há oito meses por causa de três árvores. A cidade precisa andar, gente.", agree: "Concordar: obra parada custa caro", reply: "Dizer que dá para fazer a obra e manter as árvores", joke: "Perguntar se a sombra também atrapalha" },
  { key: "voto-", axis: "institutions", side: -1, text: "Obra grande tinha que passar pelo voto popular. O povo paga, o povo decide.", agree: "Apoiar a consulta ao povo", reply: "Dizer que governo é eleito para decidir", joke: "Propor votação para a cor do poste" },
  { key: "voto+", axis: "institutions", side: 1, text: "Se cada obra virar plebiscito, nada sai do papel. Quem foi eleito que decida.", agree: "Concordar: quem foi eleito decide", reply: "Defender que o povo seja ouvido", joke: "Perguntar se o povo só serve no dia da eleição" },
  { key: "brasilia+", axis: "federalism", side: 1, text: "O dinheiro sai daqui, passeia por Brasília e volta pela metade. Município tem que ficar com o que arrecada.", agree: "Concordar: o dinheiro tem que ficar aqui", reply: "Lembrar das cidades que vivem desse repasse", joke: "Pedir o roteiro do passeio do dinheiro" },
  { key: "brasilia-", axis: "federalism", side: -1, text: "Se cada cidade cuidar só do que é seu, cidade pobre fecha as portas. País é dividir.", agree: "Concordar: país é dividir", reply: "Dizer que quem arrecada precisa de retorno", joke: "Perguntar quem vai passar a vaquinha" },
];

const MOOD = { "1": "boa parte do estado concorda com você", "0": "o assunto divide o estado", "-1": "boa parte do estado discorda de você" } as const;

function ideaOpts(c: StoryCtx, b: Binding, x: Idea): Opt[] {
  const mine = (agree: boolean) => ({ eixo: x.axis, lado: agree ? x.side : -x.side });
  const author = (b: Binding) => actor(c, b.autor);
  // aplaudir quem é de outro partido também tem preço, mesmo concordando
  const odd = (agree: boolean, who: PersonRow | undefined) => agree && !!who && rival(c, who);
  const say = (agree: boolean) => `${MOOD[String(stateMood(c, mine(agree))) as keyof typeof MOOD]}${partyAgainst(c, mine(agree)) ? `; o ${c.party!.acronym} defende o contrário` : odd(agree, author(b)) ? `; no ${c.party!.acronym}, vão estranhar` : ""}`;
  const aftermath = (agree: boolean, fx: Effects, who: PersonRow, gain: number, loss: number): string => {
    const mood = stateMood(c, mine(agree));
    if (mood > 0) fx.reputation(gain);
    if (mood < 0) fx.reputation(-loss);
    const against = partyAgainst(c, mine(agree));
    const strange = !against && odd(agree, who);
    if (against) fx.standing(-2);
    else if (strange) fx.standing(-1);
    return `${mood > 0 ? " Muita gente do estado pensa como você." : mood < 0 ? " Muita gente do estado pensa o contrário, e disse." : ""}${against ? ` No ${c.party!.acronym}, perguntaram se você mudou de lado.` : strange ? ` No ${c.party!.acronym}, estranharam o aplauso para outro partido.` : ""}`;
  };
  return [
    { id: "apoiar", label: x.agree, hint: `Aproxima vocês; ${say(true)}`, tone: "safe", run: (_c, _b, fx, who) => {
      fx.rel(who.id, 6);
      seen(c, fx, 0.8);
      if (sameParty(c, who)) fx.standing(1);
      return `${vary(c, "apoiar", [`${first(who)} curtiu e respondeu com um abraço.`, `Seu comentário ficou entre os primeiros, e ${first(who)} fixou no topo.`, `${first(who)} compartilhou a sua resposta.`])}${aftermath(true, fx, who, 0.6, 0.8)}`;
    } },
    { id: "rebater", label: x.reply, hint: `Depende do seu preparo; ${say(false)}`, tone: "bold", run: (_c, _b, fx, who) => {
      fx.rel(who.id, -7);
      seen(c, fx, 1.6);
      if (sameParty(c, who)) fx.standing(-1.5);
      if (prepared(c)) {
        fx.debate(0.6);
        fx.reputation(0.8);
        return `${vary(c, "rebater", ["Você respondeu com calma e com número. A conversa virou aula.", "Três frases, nenhum grito. Foi a resposta mais curtida do post.", `${first(who)} respondeu de volta, e você respondeu melhor.`])}${aftermath(false, fx, who, 0.4, 0.6)}`;
      }
      fx.reputation(-1);
      return `${vary(c, "rebater-", ["Faltou um dado na hora certa, e sobraram prints.", `${first(who)} tinha a resposta pronta. Você, não.`, "A discussão passou de vinte comentários, e você perdeu o fio no décimo."])}${aftermath(false, fx, who, 0.3, 0.6)}`;
    } },
    { id: "ironizar", label: x.joke, hint: "Depende do seu carisma; pode virar contra você", tone: "risky", run: (_c, _b, fx, who) => {
      fx.rel(who.id, -9);
      if (sameParty(c, who)) fx.standing(-1.5);
      if (funny(c)) {
        seen(c, fx, 2.6);
        fx.reputation(0.3);
        return vary(c, "ironizar", ["Até quem discorda riu. Virou figurinha antes do almoço.", "A piada correu mais que o post. Não mudou a opinião de ninguém, mas todo mundo viu.", `O comentário passou o post em curtidas. ${first(who)} não achou graça.`]);
      }
      seen(c, fx, 1);
      fx.reputation(-1.4);
      return vary(c, "ironizar-", ["A piada não chegou. Chegou o print, sem o contexto.", `${first(who)} respondeu com educação, e você ficou com cara de quem foi buscar briga.`, "\"É isso que você tem a dizer?\" Foi o comentário mais curtido."]);
    } },
    IGNORE,
  ];
}

// ================================================================ o dia a dia das redes

interface Talk {
  key: string;
  /** visibilidade mínima (os posts que falam do personagem só chegam a quem já é notado) */
  min?: number;
  /** só para quem tem mandato */
  office?: boolean;
  /** o post cita ou marca o personagem */
  tagged?: boolean;
  data?: (c: StoryCtx) => Binding;
  text: (c: StoryCtx, b: Binding) => string;
  /** contexto que o post não conta */
  note?: (c: StoryCtx, b: Binding) => string;
  /** a nota já diz como o post chegou */
  noted?: boolean;
  opts: (c: StoryCtx, b: Binding) => Opt[];
}

const QUESTIONS: Record<string, { q: string; axis: Axis; side: 1 | -1 }> = {
  tarifa: { q: "ônibus de graça para todo mundo", axis: "economy", side: -1 },
  centro: { q: "centro sem carro aos domingos", axis: "environment", side: 1 },
  camera: { q: "câmera em toda esquina", axis: "security", side: 1 },
  plebiscito: { q: "obra grande só com voto popular", axis: "institutions", side: -1 },
};

const TALKS: Talk[] = [
  {
    key: "onibus",
    text: () => "Peguei o ônibus das seis da manhã hoje. Recomendo a todo político que acha que está tudo bem.",
    opts: () => [
      { id: "tambem", label: "Contar que você também anda de ônibus", hint: "Simpático, se for verdade", tone: "safe", run: (c, _b, fx, who) => {
        fx.rel(who.id, 3);
        if (c.s.car && c.roll(0.5)) {
          fx.reputation(-1.2);
          return "Alguém respondeu com uma foto sua saindo do carro. A foto era boa, infelizmente.";
        }
        fx.reputation(0.7);
        seen(c, fx, 0.6);
        return "Choveu história de ponto cheio e motorista que não para. Você leu todas.";
      } },
      { id: "linhas", label: "Puxar para as linhas que faltam no seu bairro", hint: "Trabalho de base; menos holofote", tone: "bold", run: (c, _b, fx) => {
        fx.activism(2);
        seen(c, fx, 0.7);
        return "O post era sobre um ônibus. Com você, virou uma lista de horários que não existem.";
      } },
      { id: "fotografo", label: "Perguntar se o fotógrafo também pagou passagem", hint: "Depende do seu carisma", tone: "risky", run: jab },
      IGNORE,
    ],
  },
  {
    key: "salario",
    text: () => "Político devia ganhar um salário mínimo. Topam?",
    opts: (c) => [
      { id: "topar", label: "Topar em público", hint: c.p.office_code ? "O povo gosta; os colegas, não" : "O povo gosta; o partido, nem tanto", tone: "bold", run: (_c, _b, fx) => {
        seen(c, fx, 1.5);
        fx.reputation(0.9);
        fx.standing(c.p.office_code ? -2.5 : -1);
        if (c.p.office_code) fx.capital(-2);
        return c.p.office_code ? "Aplauso na internet e silêncio no cafezinho dos colegas." : "Aplauso na internet. Quem já tem mandato mandou um \"vamos conversar\".";
      } },
      { id: "explicar", label: "Explicar que assim só rico faria política", hint: "Depende do seu preparo", tone: "safe", run: (_c, _b, fx, who) => {
        fx.rel(who.id, -3);
        if (prepared(c)) {
          fx.reputation(1);
          fx.debate(0.6);
          return "Você contou quem pode trabalhar de graça e quem não pode. Muita gente parou para pensar.";
        }
        fx.reputation(-1.3);
        return "\"Está defendendo o próprio salário.\" Depois dessa, ninguém leu o resto.";
      } },
      { id: "comeca", label: "Perguntar se começa por quem postou", hint: "Depende do seu carisma", tone: "risky", run: jab },
      IGNORE,
    ],
  },
  {
    key: "indireta",
    min: 30,
    text: () => "Tem gente que vive de vídeo e nunca entregou nada. A carapuça é tamanho único.",
    note: () => "O post não cita ninguém. Nos comentários, citaram você.",
    noted: true,
    opts: () => [
      { id: "lista", label: "Responder com a lista do que você já fez", hint: "Depende do seu preparo", tone: "bold", run: (c, _b, fx, who) => {
        fx.rel(who.id, -6);
        seen(c, fx, 1.5);
        if (prepared(c)) {
          fx.reputation(1.1);
          return "Lista curta, com data e endereço. A indireta ficou sem resposta.";
        }
        fx.reputation(-1);
        return "A lista tinha um item repetido. Contaram para você.";
      } },
      { id: "vestir", label: "Vestir a carapuça e fazer piada", hint: "Depende do seu carisma", tone: "risky", run: (c, _b, fx, who) => {
        fx.rel(who.id, -2);
        if (funny(c)) {
          seen(c, fx, 2.8);
          fx.reputation(0.5);
          return "Você gravou um vídeo provando um chapéu dois números maior. Ninguém lembra mais da indireta.";
        }
        fx.reputation(-1.3);
        return "Quem não sabia da indireta ficou sabendo por você.";
      } },
      { id: "particular", label: "Chamar para conversar em particular", hint: "Sem plateia; pode nascer um contato", tone: "safe", run: (_c, _b, fx, who) => {
        fx.rel(who.id, 7);
        return "Meia hora de telefone. O post sumiu na mesma noite, e ninguém entendeu por quê.";
      } },
      IGNORE,
    ],
  },
  {
    key: "elogio",
    min: 15,
    tagged: true,
    text: (c) => `Conversei com ${c.p.name} esses dias. A gente discorda em quase tudo, mas é gente séria.`,
    opts: () => [
      { id: "publico", label: "Agradecer em público", hint: "Bonito; de outro partido, levanta suspeita", tone: "bold", run: (c, _b, fx, who) => {
        fx.rel(who.id, 8);
        fx.reputation(0.6);
        seen(c, fx, 0.6);
        if (rival(c, who)) {
          fx.standing(-2);
          return `Troca de gentilezas com plateia. No ${c.party!.acronym}, acharam gentileza demais.`;
        }
        return "Troca de gentilezas com plateia. Foi o assunto mais leve da semana.";
      } },
      { id: "particular", label: "Agradecer no particular", hint: "Ninguém vê, ninguém reclama", tone: "safe", run: (_c, _b, fx, who) => {
        fx.rel(who.id, 4);
        return "Uma mensagem curta, um áudio de volta. Ficou entre vocês.";
      } },
      { id: "discordar", label: "Lembrar em público no que vocês discordam", hint: "Seu lado gosta; quem elogiou, não", tone: "risky", run: (c, _b, fx, who) => {
        fx.rel(who.id, -8);
        seen(c, fx, 1.2);
        fx.standing(2);
        return "Você ganhou um elogio e devolveu uma lista. Seu lado vibrou. O outro não vai elogiar de novo.";
      } },
      IGNORE,
    ],
  },
  {
    key: "muro",
    min: 20,
    tagged: true,
    data: (c) => ({ pergunta: c.rng.pick(Object.keys(QUESTIONS)) }),
    text: (c, b) => `E você, ${c.p.name}, vai ficar em cima do muro? ${QUESTIONS[String(b.pergunta)].q.replace(/^./, (x) => x.toLocaleUpperCase("pt-BR"))}: a favor ou contra?`,
    opts: (c, b) => {
      const x = QUESTIONS[String(b.pergunta)];
      const take = (agree: boolean): Opt => {
        const mine = { eixo: x.axis, lado: agree ? x.side : -x.side };
        const mood = stateMood(c, mine);
        const against = partyAgainst(c, mine);
        return { id: agree ? "favor" : "contra", label: agree ? "Dizer que é a favor" : "Dizer que é contra", hint: `Marca posição; ${MOOD[String(mood) as keyof typeof MOOD]}${against ? `; o ${c.party!.acronym} defende o contrário` : ""}`, tone: "bold", run: (_c, _b, fx) => {
          seen(c, fx, 1.5);
          if (mood > 0) fx.reputation(0.9);
          if (mood < 0) fx.reputation(-1);
          if (against) fx.standing(-2);
          return `${mood > 0 ? "Resposta direta, e boa parte do estado pensa igual." : mood < 0 ? "Resposta direta, e boa parte do estado pensa o contrário. Pelo menos agora sabem." : "Resposta direta. Metade aplaudiu, a outra metade parou de seguir."}${against ? ` No ${c.party!.acronym}, teve reunião só para falar disso.` : ""}`;
        } };
      };
      return [
        take(true),
        take(false),
        { id: "ouvir", label: "Dizer que quer ouvir as pessoas antes", hint: "Pode soar sensato ou soar muro", tone: "neutral", run: (_c, _b, fx) => {
          if (c.roll(0.45)) {
            fx.reputation(0.5);
            fx.activism(1);
            return "Você abriu uma caixinha de perguntas e leu as respostas ao vivo. Pareceu sensato.";
          }
          fx.reputation(-0.7);
          return "Fizeram uma montagem sua em cima de um muro, com travesseiro.";
        } },
        IGNORE,
      ];
    },
  },
  {
    key: "boato",
    data: (c) => ({ hood: bairro(c, `boato:${c.date.slice(0, 7)}`) }),
    text: (_c, b) => `Me contaram que vão fechar o posto de saúde do ${b.hood}. Alguém confirma?`,
    opts: (c, b) => [
      { id: "checar", label: "Checar antes e responder com o que achou", hint: "Dá trabalho; ninguém esquece quem informou certo", tone: "safe", energy: 6, run: (_c, _b, fx) => {
        fx.reputation(1.2);
        fx.activism(1);
        return `Era reforma, não fechamento. Você publicou a data da reabertura, e o ${b.hood} dormiu melhor.`;
      } },
      { id: "espalhar", label: "Compartilhar para alertar o bairro", hint: "Corre rápido; pode ser mentira", tone: "risky", run: (_c, _b, fx) => {
        seen(c, fx, 2);
        if (c.roll(0.45)) {
          fx.reputation(0.6);
          return "Era verdade. Com o barulho, a mudança foi adiada, e o seu alerta ficou na memória.";
        }
        fx.reputation(-2);
        return "Era boato. O desmentido citou o seu post como exemplo.";
      } },
      { id: "fonte", label: "Cobrar em público de onde veio isso", hint: "Firme; quem postou não gosta", tone: "bold", run: (_c, _b, fx, who) => {
        fx.rel(who.id, -7);
        fx.reputation(0.4);
        seen(c, fx, 0.8);
        return `"Um conhecido me falou", respondeu ${first(who)}. O conhecido não apareceu.`;
      } },
      IGNORE,
    ],
  },
  {
    key: "futebol",
    text: () => "Jogo às nove e meia da noite no meio da semana. Quem inventou isso nunca pegou o último ônibus.",
    opts: (c) => [
      { id: "concordar", label: "Concordar", hint: "Assunto leve, conversa boa", tone: "safe", run: (_c, _b, fx, who) => {
        fx.rel(who.id, 4);
        seen(c, fx, 0.4);
        return "Dois políticos concordando em alguma coisa. Teve gente que tirou print.";
      } },
      { id: "onibus", label: "Dizer que o problema é o ônibus, não o jogo", hint: "Puxa para a política; nem todo mundo quer", tone: "bold", run: (_c, _b, fx) => {
        fx.activism(1.5);
        seen(c, fx, 0.8);
        return "Metade respondeu \"falou tudo\". A outra metade respondeu o nome do time.";
      } },
      { id: "time", label: "Provocar o time de quem postou", hint: "Depende do seu carisma", tone: "risky", run: jab },
      IGNORE,
    ],
  },
  {
    key: "feijao",
    text: () => "Pergunta séria de hoje: feijão por cima ou por baixo do arroz?",
    opts: (c) => [
      { id: "cima", label: "Por cima", hint: "A resposta segura", tone: "safe", run: (_c, _b, fx, who) => {
        fx.rel(who.id, 2);
        seen(c, fx, 0.5);
        return "Consenso nacional. Ninguém brigou, e isso já é notícia.";
      } },
      { id: "baixo", label: "Por baixo", hint: "Chama atenção; tem quem não perdoe", tone: "bold", run: (_c, _b, fx) => {
        seen(c, fx, 1.2);
        fx.reputation(-0.4);
        return "Trezentos comentários. Um deles era da sua tia, decepcionada.";
      } },
      { id: "lado", label: "Do lado: cada um no seu espaço, com diálogo", hint: "Depende do seu carisma", tone: "risky", run: (_c, _b, fx) => {
        if (funny(c)) {
          seen(c, fx, 1.6);
          fx.reputation(0.4);
          return "\"Até no prato tem articulação.\" A piada pegou.";
        }
        fx.reputation(-0.5);
        return "\"Nem no feijão toma posição.\" Essa doeu.";
      } },
      IGNORE,
    ],
  },
  {
    key: "praca",
    data: (c) => ({ hood: bairro(c, `praca:${c.date.slice(0, 7)}`) }),
    text: (_c, b) => `Mais uma praça entregue no ${b.hood}! Orgulho de quem trabalha.`,
    note: (_c, b) => `Você sabe que a praça foi feita num mutirão de moradores do ${b.hood}.`,
    opts: (c, b) => [
      { id: "lembrar", label: "Lembrar quem pegou na enxada", hint: "O bairro agradece; quem postou, não", tone: "bold", run: (_c, _b, fx, who) => {
        fx.rel(who.id, -10);
        fx.reputation(1);
        fx.activism(1);
        seen(c, fx, 1);
        return `Você escreveu o nome de onze pessoas do mutirão. No ${b.hood}, leram em voz alta. ${first(who)} editou a legenda.`;
      } },
      { id: "marcar", label: "Marcar os moradores para eles contarem", hint: "Você não compra a briga; pode não dar em nada", tone: "safe", run: (_c, _b, fx, who) => {
        if (c.roll(0.6)) {
          fx.rel(who.id, -4);
          fx.reputation(0.7);
          return "Os moradores contaram melhor do que você contaria, com foto de bolha na mão.";
        }
        return "Ninguém quis se meter. Ficou só a marcação.";
      } },
      { id: "parabens", label: "Dar parabéns e seguir", hint: "Agrada quem postou; o bairro repara", tone: "neutral", run: (_c, _b, fx, who) => {
        fx.rel(who.id, 6);
        fx.activism(-1);
        fx.reputation(-0.4);
        return `${first(who)} agradeceu. No ${b.hood}, perguntaram de que lado você está.`;
      } },
      IGNORE,
    ],
  },
  {
    key: "creche",
    data: (c) => ({ hood: bairro(c, `creche:${c.date.slice(0, 7)}`) }),
    text: () => "Uma mãe me parou na rua hoje: dois anos na fila da creche. Isso não me sai da cabeça.",
    opts: (c, b) => [
      { id: "junto", label: "Oferecer para cobrar as vagas juntos", hint: rivalHint(c, b) ? "Bom para a fila; seu partido estranha a parceria" : "Bom para a fila e para a relação", tone: "safe", run: (_c, _b, fx, who) => {
        fx.rel(who.id, 7);
        fx.reputation(0.6);
        if (rival(c, who)) fx.standing(-1.5);
        return "Duas assinaturas de lados diferentes no mesmo ofício. Na fila da creche, ninguém perguntou o partido.";
      } },
      { id: "fez", label: "Perguntar o que já foi feito até hoje", hint: "Depende do seu preparo", tone: "bold", run: (_c, _b, fx, who) => {
        fx.rel(who.id, -7);
        seen(c, fx, 1.3);
        if (prepared(c)) {
          fx.reputation(0.9);
          return "A pergunta era simples, e a resposta não veio. Os comentários cobraram por você.";
        }
        fx.reputation(-1);
        return "Responderam perguntando o que você fez. O silêncio, dessa vez, foi seu.";
      } },
      { id: "outra", label: `Contar a história de outra família do ${b.hood}`, hint: "Menos briga, mais causa", tone: "safe", run: (_c, _b, fx) => {
        fx.activism(2);
        seen(c, fx, 0.7);
        return "Nos comentários, apareceram mais quarenta famílias. Você anotou todas.";
      } },
      IGNORE,
    ],
  },
  {
    key: "internet",
    text: (c) => `Minha live caiu três vezes hoje. A internet de ${city(c)} está de brincadeira.`,
    opts: (c) => [
      { id: "bairros", label: "Lembrar dos bairros que nem têm internet", hint: "Vira causa; tira a graça do post", tone: "bold", run: (_c, _b, fx, who) => {
        fx.activism(2);
        seen(c, fx, 0.8);
        fx.rel(who.id, -1);
        return "A live caída virou um mapa de onde o sinal não chega. Ficou útil.";
      } },
      { id: "wifi", label: "Oferecer o seu wi-fi", hint: "Gentil; rende um café", tone: "safe", run: (_c, _b, fx, who) => {
        fx.rel(who.id, 6);
        return `${first(who)} perguntou a senha. Você disse que só pessoalmente, e saiu um café.`;
      } },
      { id: "ajudou", label: "Dizer que a internet só quis ajudar o público", hint: "Depende do seu carisma", tone: "risky", run: jab },
      IGNORE,
    ],
  },
  {
    key: "cachorro",
    text: () => "Adotei este vira-lata hoje. Nome provisório: Orçamento, porque some todo mês.",
    opts: (c) => [
      { id: "nome", label: "Sugerir outro nome", hint: "Depende do seu carisma", tone: "safe", run: (_c, _b, fx, who) => {
        fx.rel(who.id, 4);
        if (funny(c)) {
          seen(c, fx, 1.3);
          return "\"Quórum: só aparece quando quer.\" O nome pegou, e o cachorro atende.";
        }
        return "O cachorro não gostou da sugestão. Nem os comentários.";
      } },
      { id: "feira", label: "Pedir castração de graça e feira de adoção", hint: "Aproveita o assunto; parece palanque", tone: "bold", run: (_c, _b, fx) => {
        fx.activism(2);
        fx.reputation(0.4);
        return "As protetoras de animais chegaram em peso. Agora você tem uma pauta e doze convites.";
      } },
      { id: "carteirinha", label: "Perguntar se o cachorro já se filiou", hint: "Depende do seu carisma", tone: "risky", run: jab },
      IGNORE,
    ],
  },
  {
    key: "gabinete",
    min: 10,
    office: true,
    tagged: true,
    text: (c) => `Passei no gabinete de ${c.p.name} às três da tarde: porta fechada. Alguém sabe o horário?`,
    opts: (c) => [
      { id: "convidar", label: "Explicar a agenda e marcar uma visita", hint: "Toma tempo; desarma a provocação", tone: "safe", energy: 5, run: (_c, _b, fx, who) => {
        fx.rel(who.id, 5);
        fx.approval(0.5, "Abriu o gabinete para quem criticou");
        return "Café passado, porta aberta e foto na recepção. O post seguinte já foi outro.";
      } },
      { id: "agenda", label: "Publicar a agenda do dia inteiro", hint: "Depende do seu preparo", tone: "bold", run: (_c, _b, fx, who) => {
        fx.rel(who.id, -4);
        seen(c, fx, 1.2);
        if (prepared(c)) {
          fx.approval(0.9, "Mostrou a agenda do mandato");
          return "Às três, você estava numa obra, com foto e hora marcada. A porta fechada perdeu a graça.";
        }
        fx.approval(-1, "Agenda do mandato com buracos");
        return "A agenda tinha um espaço em branco das duas às cinco. Foi o que todo mundo viu.";
      } },
      { id: "hora", label: "Perguntar se a pessoa marcou hora", hint: "Seco; pode soar arrogante", tone: "risky", run: (_c, _b, fx, who) => {
        fx.rel(who.id, -8);
        if (funny(c)) {
          seen(c, fx, 1.8);
          return "Curto e seco. Quem já esperou em repartição entendeu a piada.";
        }
        fx.reputation(-1);
        fx.approval(-0.7, "Respondeu mal a uma crítica");
        return "\"Povo agora precisa marcar hora?\" A pergunta voltou maior do que foi.";
      } },
      IGNORE,
    ],
  },
];

/** A cutucada: boa com carisma, ruim sem. */
function jab(c: StoryCtx, _b: Binding, fx: Effects, who: PersonRow): string {
  fx.rel(who.id, -8);
  if (sameParty(c, who)) fx.standing(-1);
  if (funny(c)) {
    seen(c, fx, 2.3);
    fx.reputation(0.3);
    return vary(c, "cutucar", [`O comentário passou o post em curtidas. ${first(who)} não achou graça.`, "Risada geral, menos de um lado.", "Virou figurinha no mesmo dia."]);
  }
  seen(c, fx, 0.8);
  fx.reputation(-1.2);
  return vary(c, "cutucar-", ["A piada não pegou. O print, sim.", `${first(who)} respondeu com classe, e a torcida mudou de lado.`, "Ninguém riu, e alguém explicou a piada. Pior."]);
}

const rivalHint = (c: StoryCtx, b: Binding) => {
  const who = actor(c, b.autor);
  return !!who && rival(c, who);
};

// ================================================================ o acontecimento

const ideaOf = (b: Binding) => IDEAS.find((x) => x.key === b.post);
const talkOf = (b: Binding) => TALKS.find((x) => x.key === b.post);
const optsOf = (c: StoryCtx, b: Binding): Opt[] => {
  const idea = ideaOf(b);
  return idea ? ideaOpts(c, b, idea) : (talkOf(b)?.opts(c, b) ?? [IGNORE]);
};

/** Como o post chegou, conforme o quanto o personagem é notado. */
function arrival(c: StoryCtx, tagged: boolean): string {
  const v = c.p.visibility;
  if (tagged) return v >= 50 ? "Já tem gente esperando a sua resposta." : "O celular avisou: é com você.";
  if (v >= 50) return vary(c, "chegou", ["Nos comentários, perguntaram o que você acha.", "Marcaram você tantas vezes que o celular travou.", "Um repórter da cidade já curtiu e está de olho nos comentários."]);
  if (v >= 20) return vary(c, "chegou", ["Marcaram você nos comentários.", "Mandaram o link para você, com um \"e aí?\".", "O post está entre os mais comentados da cidade hoje."]);
  return vary(c, "chegou", ["Apareceu no seu celular, entre um recado e outro.", "Um vizinho mandou o link no grupo da rua.", "Você viu na fila do mercado, rolando a tela."]);
}

const RECENT = "redes_vistos";
const AUTHORS = "redes_autores";
const list = (c: StoryCtx, key: string) => String(c.flag(key) ?? "").split(",").filter(Boolean);

const redes_post: EventDef = {
  id: SOCIAL_POST,
  kind: "OPORTUNIDADE",
  tags: ["REDES"],
  // o sorteio é à parte (director.ts): o ritmo das outras histórias não muda
  chained: true,
  silent: true,
  cooldown: SOCIAL_REST,
  expires: 3,
  when: (c, d) => {
    if (d) return actor(c, d.autor) && (ideaOf(d) || talkOf(d)) ? d : null;
    const last = list(c, AUTHORS);
    const people = [...c.ctx.t.persons.values()].filter((x) => canAct(x) && x.uf === c.p.uf && !!x.party_id && x.id !== c.p.id).sort((a, b) => a.id.localeCompare(b.id));
    const pool = people.filter((x) => !last.includes(x.id));
    if (!people.length) return null;
    const who = c.rng.weighted(pool.length ? pool : people, (x) => 8 + x.visibility + (x.office_code ? 12 : 0));
    const recent = list(c, RECENT);
    const ideas = IDEAS.filter((x) => who.ideology[x.axis] * x.side > 0 && !recent.includes(x.key));
    const talks = TALKS.filter((x) => !recent.includes(x.key) && c.p.visibility >= (x.min ?? 0) && (!x.office || !!c.p.office_code));
    const talk = talks.length && (!ideas.length || c.rng.chance(0.5)) ? c.rng.pick(talks) : null;
    const key = talk?.key ?? (ideas.length ? c.rng.pick(ideas).key : null);
    if (!key) return null;
    const likes = Math.round(c.rng.int(25, 260) * (1 + who.visibility / 18));
    return { autor: who.id, post: key, curtidas: likes, comentarios: Math.max(3, Math.round(likes * c.rng.range(0.08, 0.3))), ...(talk?.data?.(c) ?? {}) };
  },
  valid: (c, b) => !!actor(c, b.autor),
  render: (c, b) => {
    const who = actor(c, b.autor)!;
    const talk = talkOf(b);
    return {
      title: talk?.tagged ? `${who.name} citou você` : `${who.name} postou`,
      who,
      text: [talk?.noted ? "" : arrival(c, !!talk?.tagged), talk?.note?.(c, b)].filter(Boolean).join(" "),
      post: { text: ideaOf(b)?.text ?? talk?.text(c, b) ?? "", likes: Number(b.curtidas), comments: Number(b.comentarios) },
      choices: optsOf(c, b).map((o): ChoiceDef => ({ id: o.id, label: o.label, hint: o.hint, tone: o.tone, cost: o.energy ? { energy: o.energy } : undefined })),
    };
  },
  resolve: (c, b, choice, fx) => {
    const o = optsOf(c, b).find((x) => x.id === choice) ?? IGNORE;
    if (o.energy) fx.energy(-o.energy);
    return o.run(c, b, fx, actor(c, b.autor)!);
  },
  fallback: "ignorar",
};

/** Guarda o que já apareceu, para o mesmo post e a mesma pessoa não voltarem logo. */
export function rememberPost(c: StoryCtx, b: Binding): void {
  c.s.flags[RECENT] = [String(b.post), ...list(c, RECENT)].slice(0, 14).join(",");
  c.s.flags[AUTHORS] = [String(b.autor), ...list(c, AUTHORS)].slice(0, 4).join(",");
}

export const SOCIAL_EVENTS: EventDef[] = [redes_post];
/** para os testes: todos os posts que existem */
export const SOCIAL_KEYS: string[] = [...IDEAS, ...TALKS].map((x) => x.key);
