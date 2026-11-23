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
  id: "2026-11-23-sugestoes-2",
  date: "23 de novembro de 2026",
  title: "Atualização lançada",
  lede: "Sete sugestões de jogadores entraram no jogo. Obrigado a quem mandou!",
  items: [
    { icon: "clock", text: "Campanha mais rápida no mundo compartilhado: na campanha, cada rodada agora tem até 30 dias de jogo, e não mais 15 (sugestão do Flávio Brito)." },
    { icon: "chart", text: "Força dos partidos no seu estado: em Partidos, cada legenda mostra governo, senadores, deputados, prefeituras e vereadores do estado, e dá para ordenar por isso (sugestão do João Vitor)." },
    { icon: "coins", text: "Emendas com cota por ano e cidade escolhida: a prefeitura que recebe passa a ver você com bons olhos (sugestão do Rian Andrade)." },
    { icon: "file", text: "Projeto de lei com a sua ementa, PEC para deputados federais e senadores, projeto votado no plenário da sua Casa e renúncia ao mandato (sugestões do Pietro Brasil)." },
    { icon: "map", text: "Transferência de domicílio eleitoral para outra cidade ou estado, com custo e prazo antes da eleição (sugestão do João Vitor)." },
    { icon: "landmark", text: "Convite para o governo: prefeitos, governadores e presidentes do jogo podem chamar você para comandar uma secretaria ou um ministério; o convite chega em Pendências, no Painel (sugestão do Daniel Correa)." },
    { icon: "coins", text: "Orçamento para quem governa: escolha onde investir a verba do ano (saúde, educação, obras...); passar do orçamento pesa na aprovação e o Tribunal de Contas pode rejeitar as contas (sugestão do Rian Andrade)." },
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
