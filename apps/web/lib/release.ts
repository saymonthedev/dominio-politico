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
  id: "2026-12-31-familia-e-crises",
  date: "31 de dezembro de 2026",
  title: "Sua família nas urnas",
  lede: "Parentes em todas as eleições, pesquisa antes da candidatura, mapa dos seus votos e uma tela só para sair de escândalos.",
  items: [
    { icon: "gift", text: "Ainda dá tempo: o presente de boas festas, R$ 100 mil de dinheiro do jogo, fica no aviso do topo até 10 de janeiro." },
    { icon: "users", text: "Lance o cônjuge, os filhos e outros parentes em qualquer eleição, para qualquer cargo. Cada um faz a própria campanha, e você apoia, doa ou divide a agenda. Em Família dá para montar o visual de todos." },
    { icon: "chart", text: "Antes de anunciar a candidatura, encomende uma pesquisa e veja como o seu nome sai em cada cargo." },
    { icon: "map", text: "Depois da votação, um mapa mostra onde saíram os seus votos, cidade por cidade ou bairro por bairro." },
    { icon: "megaphone", text: "Quem governa um estado acompanha as eleições das cidades e sobe no palanque de quem apoia para prefeito." },
    { icon: "alert", text: "Escândalos: veja o que pesou contra você, quanto a investigação andou e as saídas, com o efeito e o custo de cada uma. O que você diz em entrevista fica gravado." },
    { icon: "sliders", text: "A aprovação de cada político está em Ranking. Na página de cada pessoa você compara as posições dela com as suas, e em Finanças vê quanto ganha cada cargo e resgata o dinheiro não declarado, com o risco à vista." },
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
