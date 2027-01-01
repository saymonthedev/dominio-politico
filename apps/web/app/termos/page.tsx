import { pageMeta } from "@/lib/seo";
import { Callout, ContentPage } from "@/components/ContentPage";
import { DoDont, Steps, SummaryTiles, UpdatedAt } from "@/components/Legal";
import { DISCLAIMER } from "@/components/SiteChrome";
import { AUTHOR } from "@/lib/author";
import { PRICE_LABEL } from "@/lib/price";

export const metadata = pageMeta({ title: "Termos de Uso", path: "/termos", description: "Termos de uso do Domínio Político: regras de conduta, contas, conteúdo e limites da simulação política. Jogo de entretenimento, para maiores de 16 anos." });

export default function Page() {
  return (
    <ContentPage
      kicker="Regras do jogo"
      title="Termos de Uso"
      lede="Ao criar uma conta, você concorda com estas regras. Elas existem para que a simulação continue sendo um jogo, e não uma ferramenta de campanha."
      heroExtra={
        <>
          <SummaryTiles
            items={[
              { icon: "shield", title: "16 anos ou mais", text: "Classificação indicativa do jogo." },
              { icon: "book", title: "Entretenimento", text: "E educação política. Não é propaganda eleitoral." },
              { icon: "users", title: "Sem gente real", text: "Personagens de jogadores não podem imitar políticos reais." },
              { icon: "lock", title: "Fica no jogo", text: "Nada é publicado em redes sociais reais." },
            ]}
          />
          <UpdatedAt date="01/01/2027" version="1.6" />
        </>
      }
      sections={[
        {
          id: "natureza",
          title: "O que é o Domínio Político",
          icon: "book",
          body: (
            <>
              <p>{DISCLAIMER}</p>
              <Callout tone="real" title="Fatos reais, futuro simulado">
                O ponto de partida usa resultados oficiais do TSE e séries do Banco Central. Tudo o que acontece depois é simulação e vem marcado como tal.
              </Callout>
            </>
          ),
        },
        {
          id: "conduta",
          title: "Conduta",
          icon: "users",
          body: (
            <DoDont
              dos={[
                "Criar um personagem fictício com qualquer posição política",
                "Fazer campanha, alianças e oposição dentro do jogo",
                "Investigar e denunciar personagens que cometeram ilícitos no jogo",
                "Compartilhar capturas de tela identificadas como simulação",
              ]}
              donts={[
                "Usar o nome ou a imagem de políticos reais no seu personagem",
                "Publicar conteúdo ofensivo, discriminatório ou de ódio",
                "Apresentar eventos do jogo como notícia real",
                "Automatizar ações ou explorar falhas do sistema",
              ]}
            />
          ),
        },
        {
          id: "pessoas-reais",
          title: "Pessoas e partidos reais",
          icon: "shield",
          body: (
            <>
              <p>
                Os partidos e os eleitos do ponto de partida são reais. Para essas pessoas, o jogo só mostra fatos com fonte e desempenho simulado em cargos e eleições.
              </p>
              <Callout tone="warn" title="Nunca atribuímos crimes, falas ou condições de saúde a pessoas reais">
                Crimes e escândalos do jogo são cometidos apenas por personagens fictícios ou de jogadores, que podem ser filiados a partidos reais. A reputação dos partidos
                muda pelo que esses personagens fazem dentro da simulação.
              </Callout>
            </>
          ),
        },
        {
          id: "moderacao",
          title: "Moderação e sanções",
          icon: "gavel",
          body: (
            <Steps
              items={[
                { title: "Filtro automático", text: "Nomes de personagens e títulos de propostas passam por verificação antes de entrar no mundo." },
                { title: "Correção", text: "Conteúdo que viole estes termos pode ser renomeado ou removido." },
                { title: "Suspensão", text: "Violações repetidas ou graves podem levar à suspensão da conta." },
              ]}
            />
          ),
        },
        {
          id: "pagamento",
          title: "Compra e pagamento",
          icon: "coins",
          body: (
            <>
              <p>
                O jogo completo custa {PRICE_LABEL}, pago uma vez só, por Pix. O pagamento é processado pelo Mercado Pago, e o acesso libera assim que o Pix é
                confirmado.
              </p>
              <ul>
                <li>
                  Conta criada a partir de 13/11/2026 pode jogar 1 hora grátis, uma vez, contada a partir da primeira entrada no jogo. Depois dela, para continuar, é
                  preciso comprar o jogo completo.
                </li>
                <li>Não há mensalidade, renovação nem cobrança automática. O acesso de quem comprou não vence: ele vale enquanto o jogo estiver no ar.</li>
                <li>Quem pagou a assinatura mensal ou anual, vendida até 01/01/2027, recebeu o jogo completo sem pagar de novo.</li>
                <li>
                  Sem o jogo completo e sem tempo de jogo, as telas do jogo ficam bloqueadas, e os personagens ficam guardados. Para todas as contas, mundos só seus
                  que ficam parados são apagados, sempre com aviso por e-mail antes: os quase sem uso (menos de 30 dias de jogo) depois de 10 dias parados, e os outros,
                  depois de 90.
                </li>
                <li>
                  Direito de arrependimento: em até 7 dias do pagamento, você pode pedir a devolução integral pelo Instagram{" "}
                  <a href={AUTHOR.instagram} target="_blank" rel="noopener">
                    {AUTHOR.handle}
                  </a>{" "}
                  (art. 49 do Código de Defesa do Consumidor). Com a devolução, a conta perde o jogo completo.
                </li>
                <li>
                  Você pode apagar a conta quando quiser, em Minha conta. O jogo completo vai junto com ela e, depois dos 7 dias do pagamento, o valor não é devolvido.
                </li>
                <li>
                  Convite de amigos: cada conta tem um link de convite. Quando alguém cria uma conta nova pelo seu link e compra o jogo, você ganha 7 dias de jogo, uma
                  vez por amigo. Quem tem o jogo completo já joga sem vencimento e não precisa desses dias. Contas criadas só para ganhar dias, ou convites da própria
                  pessoa, não valem e podem ser desfeitos.
                </li>
                <li>Se o preço mudar, o novo valor só vale para quem ainda não comprou.</li>
              </ul>
            </>
          ),
        },
        {
          id: "simulacao",
          title: "Sem vantagens pagas",
          icon: "coins",
          body: (
            <Callout title="Tudo se conquista jogando">
              O pagamento dá acesso ao jogo, igual para todos. Não há venda de votos, imunidade, cargos ou qualquer vantagem eleitoral paga. Boatos e desinformação existem
              apenas dentro do mundo simulado.
            </Callout>
          ),
        },
      ]}
    />
  );
}
