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
  id: "2026-12-31-festas",
  date: "31 de dezembro de 2026",
  title: "Feliz 2027!",
  lede: "Tem um presente de boas festas no jogo, e quem preside o partido agora manda de verdade.",
  items: [
    { icon: "gift", text: "Presente para quem já joga: R$ 100 mil de dinheiro do jogo na conta do seu personagem. Abra pelo aviso do presente, no topo do jogo, até 10 de janeiro." },
    { icon: "users", text: "Quem dirige o partido vê o próprio apoio interno: entre quem tem mandato, quem não tem, a militância e a juventude, estado por estado. Ele decide se a bancada segue a sua orientação, se a convenção confirma os seus nomes e se a oposição consegue derrubar você." },
    { icon: "star", text: "Monte a chapa inteira: governador, senador, deputados, prefeitos e vereadores. Visite lideranças das cidades para trazer nomes novos, nomeie a executiva e acompanhe tudo na página do seu partido." },
    { icon: "newspaper", text: "A imprensa cresce com você: a rádio do bairro dá lugar aos jornais e às TVs do estado e do país conforme o seu cargo." },
    { icon: "ballot", text: "Nas eleições de deputado e vereador aparecem todos os eleitos e os primeiros suplentes, com os votos de cada um." },
    { icon: "landmark", text: "Nenhum cargo fica vago: quando quem governa sai, assume o vice; sem ele, quem preside a Câmara ou o Senado. E ninguém mais acumula dois mandatos." },
    { icon: "gavel", text: "O recurso contra uma condenação voltou a funcionar: o processo continua na tela durante os 30 dias para recorrer." },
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
