/**
 * Novidades mostradas uma vez para cada jogador quando entra no jogo depois de uma publicação.
 * Para anunciar uma nova versão, troque o `id` (e os itens): quem já viu a anterior vê de novo.
 */
export interface Release {
  id: string;
  date: string;
  title: string;
  lede: string;
  items: ReadonlyArray<{ icon: string; text: string }>;
}

/** Com a assinatura ligada (chave do Mercado Pago na Vercel). */
export const RELEASE: Release = {
  id: "2026-12-31-governar",
  date: "31 de dezembro de 2026",
  title: "Governar ficou maior",
  lede: "Mais decisões para quem tem mandato ou pasta no governo, e a economia de cada estado e de cada cidade.",
  items: [
    { icon: "gift", text: "Ainda dá tempo: o presente de boas festas, R$ 100 mil de dinheiro do jogo, fica no aviso do topo até 10 de janeiro." },
    { icon: "chart", text: "Economia agora tem País, Estado e Cidade, com números do IBGE no ponto de partida: crescimento, emprego, renda, dívida e o que move cada lugar. Obra entregue mexe na conta." },
    { icon: "ballot", text: "Vereadores e deputados: os colegas também apresentam projetos, até os polêmicos. Veja a previsão do placar, peça votos às bancadas e, se você preside a Casa, decida quando cada um vai a voto." },
    { icon: "coins", text: "Prefeitos pedem emendas a parlamentares e bancadas. Se o parlamentar for jogador, é ele quem responde." },
    { icon: "home", text: "Prefeitos, governadores e presidente propõem qualquer obra: você dá o nome e escolhe a área, o tamanho e o lugar." },
    { icon: "pin", text: "Governadores visitam cidades, reúnem prefeitos e anunciam investimentos. Cada prefeitura cobra o que foi prometido." },
    { icon: "briefcase", text: "Quem comanda uma secretaria ou um ministério lança programas, propõe projetos e briga por verba. Pasta parada custa o cargo." },
    { icon: "users", text: "Chegaram também: parentes em todas as eleições, pesquisa antes da candidatura, mapa dos seus votos e a tela Escândalos." },
  ],
};

/** Enquanto a assinatura não liga: as novidades das rodadas (quem já viu não vê de novo). */
export const RELEASE_BEFORE_PAYWALL: Release = {
  id: "2026-11-12-rodadas",
  date: "12 de novembro de 2026",
  title: "Atualização lançada",
  lede: "Mundos compartilhados em rodadas de 2 horas: o tempo real é o mesmo para todos, mas cada um vive os próprios dias.",
  items: [
    { icon: "clock", text: "Cada rodada dura 2 horas e vira nas horas pares de Brasília. Nela você vive os seus dias no seu ritmo, no Painel: até 2 meses de jogo de dia, 1 semana nas rodadas da madrugada (0h, 2h e 4h)." },
    { icon: "zap", text: "Quando as 2 horas acabam, o mundo anda para todos até o fim da rodada. Quem não viveu os dias fica sem eles: se você só jogou janeiro, fevereiro passa sem você." },
    { icon: "calendar", text: "Perto de um marco do calendário eleitoral (prazo de filiação, convenções, campanha, turnos) a rodada para na véspera, e na campanha cada rodada tem até 30 dias." },
    { icon: "user", text: "No mundo só seu (e no fictício) nada muda: você passa o tempo quando quiser, de 1 dia a 1 mês." },
  ],
};
