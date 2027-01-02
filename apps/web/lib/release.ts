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

/** Com a cobrança ligada (chave do Mercado Pago na Vercel). */
export const RELEASE: Release = {
  id: "2027-01-01-proximo-dia",
  date: "1º de janeiro de 2027",
  title: "Um dia de cada vez",
  lede: "Ideias de quem joga: o tempo passa no ritmo da sua história, e o que você faz volta dias depois.",
  items: [
    { icon: "play", text: "Próximo dia virou o botão principal do Painel. Os dias sem novidade passam sozinhos, e o relógio para quando algo acontece. Os saltos maiores continuam logo abaixo dele." },
    { icon: "link", text: "As ações têm volta: uma conversa vaza, o bairro cobra a promessa, a cidade que ficou sem emenda reclama. A janela mostra de qual ação veio." },
    { icon: "megaphone", text: "Políticos do jogo postam e marcam você. Apoie, rebata, faça graça ou ignore: cada resposta agrada um lado e incomoda o outro. Quanto maior a sua visibilidade, mais eles aparecem." },
    { icon: "trending", text: "Ficar no topo dá mais trabalho: quanto mais alto o atributo ou a aprovação do mandato, menor o ganho de cada ação. O que você não cuida cai um pouco a cada mês jogado." },
    { icon: "home", text: "O Painel ficou mais direto, sem os quadros Seu momento e Agenda. O caminho da carreira está em Carreira, e a próxima data, no relógio." },
    { icon: "gift", text: "Ainda dá tempo: o presente de boas festas, R$ 100 mil de dinheiro do jogo, fica no aviso do topo até 10 de janeiro." },
  ],
};

/** Enquanto a cobrança não liga: as novidades das rodadas (quem já viu não vê de novo). */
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
