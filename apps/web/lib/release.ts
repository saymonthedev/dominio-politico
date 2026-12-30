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
  id: "2026-12-30-sucessao",
  date: "30 de dezembro de 2026",
  title: "Atualização lançada",
  lede: "Nenhum cargo fica vago: quando quem governa sai, assume quem vem na fila.",
  items: [
    { icon: "landmark", text: "Presidente, governador ou prefeito que deixa o cargo passa a ser substituído na ordem de verdade: primeiro o vice da chapa, depois quem preside a Câmara e, na Presidência, o Senado. Se for você o próximo da fila, o cargo é seu." },
    { icon: "users", text: "A tela do Governo mostra a linha de sucessão da Presidência e o vice da sua chapa. A Câmara e o Senado escolhem quem os preside a cada dois anos." },
    { icon: "briefcase", text: "Ninguém mais acumula dois mandatos: ao tomar posse no cargo novo, você deixa o antigo. Se o novo for menor, você escolhe com qual fica." },
    { icon: "gavel", text: "O recurso contra uma condenação voltou a funcionar: o processo continua na tela durante os 30 dias para recorrer." },
    { icon: "heart", text: "Obrigado aos jogadores Tiberio Lima e Kgyu Araújo, que relataram os problemas." },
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
