# Domínio Político · simulador de carreira política

Jogo de navegador em que você começa como cidadão comum e tenta chegar ao Planalto num Brasil que parte do real. Você escolhe o dia seguinte a um 2º turno presidencial, de 2002 a 2026, e entra num país com os partidos, os eleitos e a economia daquele momento. Dali em diante a história é simulada, e o mundo continua andando mesmo quando você sai.

> Projeto de estudo. Partidos, eleitos e resultados do ponto de partida são reais (TSE e Banco Central). Tudo o que acontece depois é simulação e vem marcado como tal. O jogo nunca atribui crimes, falas ou condições de saúde inventadas a pessoas reais.

**No ar:** [dominio-politico.com.br](https://dominio-politico.com.br) (também em [dominio-politico.vercel.app](https://dominio-politico.vercel.app))

![Página inicial](docs/screenshots/inicio.png)

## A ideia

A política brasileira tem regras que mudam de eleição para eleição, partidos que se fundem e trocam de nome, e uma carreira que começa muito antes da urna. O jogo tenta reproduzir isso como sistema, não como texto:

- **O motor decide, o texto narra.** Toda consequência sai de regras e sorteios reprodutíveis. As notícias só descrevem o que o motor já decidiu.
- **Fato e simulação nunca se misturam.** Cada notícia carrega a origem: "Fato real" com fonte, ou "Simulação".
- **O país não espera você.** No mundo compartilhado o tempo anda em rodadas de 2 horas reais: cada jogador vive os próprios dias dentro da rodada e, na virada, o mundo anda para todos. Copom, pesquisas, janelas partidárias, CPIs e eleições acontecem com ou sem jogadores.

### Pontos de partida

Sempre o dia seguinte ao 2º turno presidencial, com o resultado oficial do TSE. Cada ano é um mundo compartilhado e independente.

| Ano | Eleito | Votos válidos | Adversário | Em exercício | Eleitorado |
| --- | --- | --- | --- | --- | --- |
| 2002 | Lula (PT) | 61,27% | José Serra (PSDB) | Fernando Henrique | 115,3 mi |
| 2006 | Lula (PT) | 60,83% | Geraldo Alckmin (PSDB) | Lula | 125,9 mi |
| 2010 | Dilma (PT) | 56,05% | José Serra (PSDB) | Lula | 135,8 mi |
| 2014 | Dilma (PT) | 51,64% | Aécio Neves (PSDB) | Dilma | 142,8 mi |
| 2018 | Jair Bolsonaro (PSL) | 55,13% | Fernando Haddad (PT) | Michel Temer | 147,3 mi |
| 2022 | Lula (PT) | 50,90% | Jair Bolsonaro (PL) | Jair Bolsonaro | 156,5 mi |
| 2026 | Lula (PT) | 51,79% | Flavio Bolsonaro (PL) | Lula | 158,7 mi |

<p align="center">
  <img src="docs/screenshots/mapa.png" alt="Mapa do 2º turno de 2014 por estado, com o balão do Ceará" width="420">
</p>

## O que funciona

- **Carreira:** cidadão, ativista, aproximação partidária, filiado, quadro, pré-candidato, candidato e mandato. Cada ação gasta energia e tem retorno decrescente. A filiação pesa afinidade, reputação, trajetória (ativismo e etapa da carreira), relacionamento, necessidade do partido e alas: quem acabou de chegar à política tem de 25% a 55% de chance nos partidos mais próximos, conforme o perfil; com ativismo e reuniões, passa de 80%.
- **Partidos reais de cada ano,** com bancadas e lideranças do ponto de partida, sucessões e fusões (PFL → DEM → União, PMDB → MDB e outras), ideologia em seis eixos e culturas internas diferentes: alguns abrem a porta, outros só aceitam quem tem padrinho.
- **Eleições completas:**
  - convenções e distribuição do fundo eleitoral;
  - pesquisas com margem de erro e efeito de instituto;
  - debates;
  - majoritárias com 2º turno;
  - proporcionais com quociente eleitoral e sobras pelo método D'Hondt, federações como lista única e coligações onde a época permitia.
- **Regras por época,** calculadas pelo ano da eleição:
  - filiação de 12 meses até 2014, depois 6;
  - domicílio de 12 meses até 2016, depois 6;
  - Ficha Limpa a partir de 2012;
  - doação de empresas até 2014;
  - fundo eleitoral a partir de 2018;
  - coligações proporcionais até 2018 e federações a partir de 2022;
  - janela partidária a partir de 2016;
  - posse em 1º de janeiro até 2022, e em 5 e 6 de janeiro a partir de 2026.
- **Eleitorado por segmentos:** sete segmentos por estado, calibrados para reproduzir o 2º turno real de cada UF.
- **Economia mensal:** PIB, inflação, Selic, câmbio, desemprego e dívida a partir das séries do Banco Central. O Copom decide os juros por uma regra de Taylor, e há choques externos.
- **Governo:** projetos de lei em tramitação e políticas públicas com prazo, custo e efeito.
- **Crimes políticos com rastro (21 condutas):**
  - caixa dois, corrupção passiva e ativa, peculato, rachadinha, funcionário fantasma, notas frias na cota parlamentar, fraude em licitação, desvio de emendas, lavagem de dinheiro, compra de votos, abuso de poder econômico, uso da máquina, desinformação, candidaturas laranjas, desvio do fundo partidário, tráfico de influência, concussão, nepotismo, obstrução de justiça e enriquecimento ilícito;
  - cada conduta tem base legal conforme a época (por exemplo, Lei 8.666 antes de 2021 e Lei 14.133 depois), cargo que dá a oportunidade, ganho, rastro (documentos e testemunhas) e canais por onde costuma vir à tona: Coaf, Tribunal de Contas, Controladoria, imprensa, ex-assessores, adversários, Ministério Público Eleitoral e delação;
  - esquemas recorrentes rendem todo mês e deixam mais rastro a cada mês;
  - investigação em etapas, com quebra de sigilo, busca e apreensão, bloqueio de bens, prisão preventiva e afastamento do cargo;
  - pena calculada pelas acusações: prisão com progressão de regime, multa e devolução, cassação em ilícitos eleitorais e inelegibilidade pela Ficha Limpa;
  - dossiês mostram cada achado concreto, inclusive quando não há nada; partidos também podem ser investigados pelas contas.

  Só personagens fictícios ou de jogadores cometem crimes, e o motor cria com frequência casos entre os personagens fictícios. Eles podem ser filiados a partidos reais, e a reputação e a integridade do partido mudam pelo que eles fazem. Pessoas reais nunca são autoras nem alvos.
- **Dinheiro:** fechamento mensal com extrato por categoria: salário da profissão ou subsídio do cargo (valores de cada época, de vereador a presidente), Imposto de Renda simplificado (com a isenção até R$ 5 mil a partir de 2026), custo de vida, rendimento da reserva pela Selic, contribuição ao partido, empréstimos com juros e dinheiro não declarado separado da conta, que só volta ao bolso lavado e com perda. Os preços seguem a inflação real até o ponto de partida e, depois, o IPCA simulado mês a mês.
- **Partido próprio:** fundação com estatuto e custos, coleta de apoio de eleitores (0,5% dos votos válidos para a Câmara, com mínimo em nove estados) em até dois anos, conferência e registro no TSE, presidência da legenda, pedidos de filiação de outros políticos, convites e fidelidade partidária conforme a época (a criação de partido deixou de ser justa causa em 2015). Na eleição, a presidência indica os candidatos da legenda e, depois das convenções, reparte a cota do partido no fundo eleitoral (FEFC) entre as candidaturas; o que sobra no 1º turno volta ao Tesouro.
- **Passar o tempo, vivendo os dias:** o Painel tem um lugar único para passar 1 dia, 1 semana, 15 dias ou 1 mês (no mundo compartilhado, também "até o fim da rodada"). Os dias correm um a um na tela, com a rotina de cada dia, o que aconteceu e a manchete; uma decisão importante para o relógio, e depois da resposta o tempo segue sozinho (dá para pausar e acelerar). Ao fim, um resumo mostra a sua história no período, o que aconteceu no Brasil (aprovação, Selic, inflação, desemprego, dólar e manchetes) e o que mudou para você.
- **Acontecimentos da carreira (cerca de 75, em `packages/engine/src/story`):** eventos com contexto, escolhas e consequências imediatas ou futuras, inspirados nos jogos de vida e adaptados à política. Um diretor central escolhe o que acontece olhando profissão, dinheiro, reputação, partido, cargo, campanha, contatos, histórico e economia, com ritmo (dias tranquilos, sem empilhar decisões, sem repetir o mesmo tipo) e histórias encadeadas por semanas ou meses (o evento do bairro que leva à liderança, ao projeto e, meses depois, à porta de um partido). Há três tipos: decisão (para o relógio), oportunidade (responde quando quiser) e informativo; sem resposta no prazo, vale a opção mais passiva. No mundo compartilhado vale o mesmo, no dia de cada jogador: a decisão para os dias dele e os prazos correm conforme ele vive os dias. Só personagens fictícios agem nas histórias: pessoas reais nunca recebem falas, ataques ou atitudes inventadas. Pop-up de decisão, central de acontecimentos no topo e histórico organizado na Carreira.
- **Filiação em etapas:** análise de duas a três semanas, objeção dos dirigentes no meio dela (com conversa, padrinho, manter a posição ou desistir), recusa fundamentada com carência de 60 dias, prestígio baixo ao entrar e vida interna: tarefas, alas, eleição do diretório, cargos partidários, orientação da bancada, processo de ética, convites de outras legendas e custo de trocar de partido.
- **Campanha interativa:** estratégia por grupos de eleitores (o apoio conquistado em cada grupo entra no voto), pesquisas que explicam o que mexeu nos números, adversários fictícios com personalidade (atacam, prometem, buscam apoios), debate com momento ao vivo, proposta de financiamento por fora, boatos, gafes, cabos eleitorais, voluntários, apoios de lideranças, promessas cobradas no mandato, reta final, 2º turno com corrida por apoios e prestação de contas. Na Campanha, uma sala de guerra mostra eleitorado, causas das oscilações, adversário principal, projeção de votos (proporcionais) e gastos.
- **Vida, saúde e fim da jornada:** saúde que oscila com idade e desgaste, mortalidade pela idade, aposentadoria e um balanço final da carreira em pop-up (cargos, eleições, partidos, conquistas, marcos, aliados, escândalos e o perfil das escolhas), com a opção de começar uma nova trajetória no mesmo mundo.
- **Jogo completo (R$ 19,90, uma vez só, por Pix):** conta nova joga 1 hora grátis; depois, as telas do jogo pedem a compra; a conta, os Termos e a página `/comprar` ficam abertos. Em `/comprar` o jogador gera um Pix pelo Mercado Pago (QR Code e copia e cola, válido por 1 hora) e a tela confere o pagamento a cada 4 segundos; o aviso automático do Mercado Pago (`/api/pagamento/aviso`) faz o mesmo. Quem libera é sempre a conferência do pagamento na API do Mercado Pago, com a nossa chave: o aviso só aponta o pagamento. Pix aprovado dá o jogo completo, sem vencimento (`public.subscriptions.paid_until` vira 1/1/2200, e `full_at` diz desde quando), uma vez só por pagamento (`private.payments`, função `pay_register`). Devolução ou contestação tira. Pagamento repetido de quem já tem o jogo completo aparece nos erros do `/admin`, para ser devolvido. Quem pagou a assinatura, vendida até 01/01/2027, ganhou o jogo completo. Convidar um amigo que compra dá 7 dias de jogo a quem ainda não comprou. O middleware confere o acesso por um cookie assinado de até 7 dias, e só consulta o banco quando o cookie vence; se o banco falhar, deixa passar. A cobrança só liga com `MP_ACCESS_TOKEN` na Vercel, e as contas de `ADMIN_USER_IDS` jogam sem pagar.
  - **Para voltar à assinatura:** desfazer o commit "Pagamento único de R$ 19,90 no lugar da assinatura" (`git revert`) e trocar a regra de `private.pay_days` pela que está anotada na migração 0045, numa migração nova. Quem tem o jogo completo continua com ele.
- **Sugestões dos jogadores:** a aba Sugestões (em Bastidores) recebe ideias com título, texto, até 3 fotos (reduzidas no próprio aparelho e guardadas na loja privada do Vercel Blob, em `sugestoes/<conta>/`) e o nome para os créditos; até 5 por dia (`suggestion_create`). As fotos só abrem para quem mandou e para o admin (`/api/sugestao-foto`). No `/admin`, o dono do jogo vê todas e marca como concluída ou reprovada, com uma nota (`suggestion_decide`). Concluída vira aviso de atualização para todos os jogadores, com o nome de quem sugeriu; reprovada vira aviso só para quem sugeriu (`suggestion_popups`, uma vez por aparelho). Apagar a conta apaga as sugestões e as fotos.
- **Mundo compartilhado, só seu ou fictício:** na criação do personagem você escolhe onde jogar. O compartilhado reúne todos os jogadores daquele ano. O "só meu" tem os mesmos dados reais, sem outros jogadores, e o relógio fica parado até você avançar. O fictício também é só seu, mas troca todas as pessoas e partidos reais por nomes e siglas inventados (inclusive nas notícias, no mapa e nos municípios), sem fotos nem logos reais; como ninguém ali é real, qualquer político pode cometer crimes e ser investigado. Cada conta tem um mundo próprio por vez, e ele é apagado inteiro com o personagem (em Minha conta). Só o dono enxerga o que acontece nele. Um mundo próprio parado por 90 dias é apagado sozinho, com aviso por e-mail uma semana antes.
- **Conquistas e ranking:** 20 conquistas de carreira (primeira filiação, nome na urna, cada cargo, partido fundado, mãos limpas, inocentado e outras), registradas com a data no jogo e com aviso. Elas somam pontos com o cargo atual e a reputação no ranking dos jogadores de cada mundo. A Carreira mostra também o histórico de mandatos e eleições.
- **Rodadas do mundo compartilhado:** cada ponto de partida tem um mundo compartilhado, que anda em rodadas de 2 horas reais, viradas nas horas pares de Brasília (`packages/engine/src/clock.ts`). Dentro da rodada o mundo fica parado no dia em que ela começou e cada jogador vive os próprios dias, no seu ritmo, pelo Painel (`packages/engine/src/personal.ts`): a história, a energia, os prazos e as ações dele correm no dia dele, até o último dia da rodada. De dia a rodada tem 2 meses de jogo; nas da madrugada (0h, 2h e 4h), 1 semana; na campanha, no máximo 15 dias; e ela para na véspera de um marco do calendário eleitoral (prazo de filiação, convenções, campanha, turnos). Na virada, o mundo anda até o fim da rodada para todos (economia, partidos, eleições, NPCs), e quem não viveu os dias fica sem eles. A virada acontece pelo cron de 15 em 15 minutos (`/api/cron/relogio`, que só abre os mundos com rodada para fechar) e quando alguém abre uma tela ou age.
- **Mapa político dos 5.570 municípios,** com prefeito(a) e câmara de cada cidade no ponto de partida (TSE) e zoom do país até o município. Capitais e a cidade do jogador têm disputa completa; as demais são simuladas de forma determinística a cada eleição municipal.
- **Fotos e logos reais:** fotos oficiais de candidatura do TSE (CC-BY) para 5.702 candidaturas de pessoas reais, sempre com o ano, e logos dos partidos do Wikimedia Commons, só de arquivos em domínio público ou com licença livre, com autor e licença na página de Fontes.
- **Interface do jogo:**
  - painel com próximos passos, pendências, agenda com contagem de dias e um resumo do país;
  - ações com um clique e resultado na hora;
  - notificações lidas ao abrir e convites de filiação respondidos direto do sino, da página de notificações ou do resumo do período;
  - tela de entrar com "Esqueci minha senha" junto da senha e o reenvio da confirmação logo abaixo do botão;
  - eleições com calendário visual e resultados em barras;
  - votação de projetos, resposta a ofertas ilícitas e conversas direto das listas;
  - primeiros passos no Painel (energia, passar o tempo, fechamento do mês, primeiro degrau e partido), que somem quando tudo estiver feito;
  - glossário com dicas nos termos sublinhados (janela partidária, FEFC, cláusula de desempenho e outros);
  - listas de pessoas com filtros por cargo, partido e UF;
  - menu lateral com grupos recolhíveis e, no celular, quatro atalhos e um menu "Mais";
  - acessibilidade: contraste AA nas cores de texto e nas pílulas, foco preso e Esc nos diálogos, setas nos menus, atalho "Pular para o conteúdo" e menos animação para quem prefere.
- **Páginas de cada ponto de partida** (`/partida/2002` a `/partida/2026`): o 2º turno real, o vencedor em cada estado, eleitorado, partidos, Selic, inflação e as regras da primeira eleição geral do mundo, com botão para começar naquele ano.
- **Prévia de link:** imagem própria para WhatsApp e redes sociais, na página inicial e em cada ponto de partida (com a barra do 2º turno).
- **Página não encontrada (404)** no visual do jogo: uma cédula "indeferida", com atalhos para o início, os seus mundos e o manual.
- **Conta:** recuperar senha por e-mail, reenviar a confirmação, trocar senha (pedindo a atual) e trocar e-mail (com confirmação no endereço novo).
- **LGPD:** exportação dos dados em JSON e exclusão da conta. Na exclusão, o personagem sai da política sem nenhum evento negativo.

### Componentes próprios

Nenhum controle tem cara de padrão do navegador:

- campo de texto com ícone;
- senha com mostrar e ocultar e medidor de força;
- caixa de seleção;
- seletor com lista, busca e teclado (padrão combobox);
- slider com zero central;
- cartões de escolha;
- contador;
- botões com carregamento;
- diálogo de confirmação;
- painel de ações em sanfona.

Os campos reais continuam acessíveis a leitores de tela, e os valores seguem para as Server Actions.

| | |
| --- | --- |
| ![Cadastro](docs/screenshots/cadastro.png) | ![Privacidade](docs/screenshots/privacidade.png) |
| **Cadastro.** Layout dividido, senha com medidor e caixas de seleção próprias. | **Privacidade.** Inventário de dados, direitos e operadores em blocos visuais. |
| ![Manual](docs/screenshots/manual.png) | <img src="docs/screenshots/celular.png" alt="Página inicial no celular" width="260"> |
| **Manual.** Índice lateral e seções numeradas. | **Celular.** Menu compacto, sem rolagem horizontal. |

### Dentro do jogo

| | |
| --- | --- |
| ![Eleições](docs/screenshots/jogo-eleicoes.png) | ![Governo e Congresso](docs/screenshots/jogo-governo.png) |
| **Eleições.** Calendário com contagem regressiva e o resultado oficial de 2026 com fotos do TSE. | **Governo e Congresso.** Base do governo, pauta da Câmara e votações recentes. |

![Resumo do período](docs/screenshots/jogo-periodo.png)

**Resumo do período** (dados de exemplo): indicadores do país antes e depois, manchetes e o que mudou para o jogador.

## Pessoas e partidos reais

Para quem existe de verdade, o jogo só mostra fatos com fonte e desempenho simulado em cargos e eleições. A política de conteúdo é verificada depois de cada texto gerado:

| Tipo de afirmação | Pessoa real | Personagem fictício |
| --- | --- | --- |
| Fato com fonte (resultado, cargo, partido) | Sim | Sim |
| Desempenho simulado (votos, aprovação, movimentação política) | Sim | Sim |
| Crime, corrupção, traição política | Não | Sim |
| Citação, condição de saúde, deepfake | Não | Sim |

Veículos de imprensa e institutos de pesquisa do jogo são fictícios, para que nenhuma manchete ou pesquisa simulada pareça vir de uma fonte real.

## Arquitetura

```
apps/web/              site Next.js (App Router, Server Actions)
  app/                 páginas públicas, conta e o jogo em /jogo/[ano]
  components/          kit de formulário, mapa, cabeçalho e rodapé, blocos legais
  components/game/     casca do jogo: barra lateral, sino, passar o tempo, ações rápidas
  lib/sim.ts           ponte motor ↔ banco: carrega, avança o relógio, aplica ações e grava
  lib/snapshot.ts      cópia de cada mundo fora do banco (Vercel Blob privado, compactada e criptografada)
  app/admin/           painel de saúde (restrito às contas em ADMIN_USER_IDS): contas, banco, mundos e erros recentes
  app/partida/[ano]/   página e imagem de compartilhamento de cada ponto de partida
  e2e/                 testes das telas (Playwright) contra o projeto Supabase de testes
  instrumentation.ts   registra os erros do servidor para o painel /admin
  lib/game-view.ts     leituras para as telas: próximos passos, agenda e pendências
  lib/glossary.ts      verbetes do glossário (página e dicas nas telas)
  lib/photos.json      fotos do TSE por pessoa (arquivos em public/fotos)
  lib/logos.json       logos dos partidos com licença e autor (arquivos em public/logos)
packages/engine/       motor da simulação em TypeScript puro (sem React, sem banco)
  src/                 eleições, partidos, economia, governo, crime, notícias, relógio
    crimes.ts          catálogo das condutas ilícitas (lei, oportunidade, rastro, canais, pena)
    finance.ts         subsídios, imposto, custo de vida, fundo partidário e fechamento mensal
    partyfounding.ts   fundação de partidos, apoiamento, registro e pedidos de filiação
    partycampaign.ts   chapa do partido próprio e repasse do fundo eleitoral
    clock.ts           rodadas de 2 horas do mundo compartilhado
    personal.ts        dias pessoais de cada jogador dentro da rodada
    account.ts         limpeza dos dados do jogador na exclusão de conta
    achievements.ts    conquistas e pontos de carreira do ranking
    fiction.ts         modo fictício: nomes e siglas inventados, determinísticos por mundo
  test/                testes dos pontos de partida e simulação longa
packages/data/         carrega os snapshots por ano
data/                  snapshots reais (snapshot-2002.json … snapshot-2026.json)
                       e municípios por ano (municipios-2002.json … municipios-2026.json)
scripts/
  import-snapshot/     importadores do TSE e do Banco Central, municípios e fotos
  build-startpoints.mjs  gera os fatos dos pontos de partida
  build-icons.mjs        gera favicon e ícones a partir do logo
supabase/migrations/   esquema, RLS e funções do motor
supabase/templates/    e-mails de autenticação no visual do jogo
.github/workflows/     CI (tipos, testes e build) e backup diário do banco
```

**Motor determinístico.** Cada sorteio vem de `hash(semente do mundo | fase | dia | chave)`, sem `Math.random`. O mesmo mundo, com as mesmas ações, sempre produz a mesma história. Isso permite processar dias atrasados a qualquer momento e testar décadas de simulação em segundos.

**Relógio preguiçoso.** O mundo não precisa de um processo rodando: ao abrir uma página ou executar uma ação, o servidor vê se alguma rodada já terminou sem o mundo ter andado até o fim dela e processa a diferença. A rota `/api/cron/relogio` faz o mesmo de 15 em 15 minutos pelo Vercel Cron (`apps/web/vercel.json`), para que o mundo vire mesmo sem ninguém abrindo o jogo. Mundos próprios têm velocidade zero: só andam quando o dono avança.

**Poda do banco.** O plano grátis do Supabase trava o banco em modo só leitura acima de 500 MB, então o próprio banco apaga o que o jogo já não lê, a cada 10 minutos (`pg_cron`, tarefa `poda-mundos`, que chama `private.prune_all()`), em lotes pequenos para não travar o jogo:

- eventos sem jogadores com mais de 30 dias de jogo;
- notícias com mais de um ano de jogo (menos os fatos com fonte, as notícias privadas e as que citam jogadores);
- notificações lidas com mais de 180 dias de jogo;
- o estado interno (`person_states`) de quem saiu de cena e não é jogador (a pessoa continua, com nome, mandatos e perfil);
- filiações encerradas de quem não é jogador;
- investigações concluídas, menos as 100 mais recentes de cada mundo, as que envolvem jogadores e as contra partidos.

Cada mundo só passa pela poda depois de andar 10 dias de jogo desde a última passada (`private.prune_marks`), então os mundos parados não custam nada. A rodada não começa, e para no meio, quando o banco está ocupado com o jogo (`private.db_busy()`: 4 ou mais consultas rodando ao mesmo tempo, ou alguma há mais de 3 s), apaga no máximo 1000 linhas por tabela e por mundo e dura no máximo 25 s; o resto fica para os horários calmos. Mundos marcados para apagar saem aos pedaços pelo mesmo caminho. `DELETE` não devolve espaço em disco: a tarefa `compactar-banco` roda `vacuum (full, analyze)` nas tabelas maiores toda madrugada, às 4h05 de Brasília.

**Mundos próprios parados.** A tarefa diária chama `sim_maintenance`. Um mundo com menos de 30 dias de jogo, parado há 7 dias, gera um aviso por e-mail ao dono e é apagado aos 10. Um mundo mais jogado recebe o aviso aos 83 dias e é apagado aos 90. Quem volta a jogar depois do aviso cancela a remoção. Os avisos saem pela API da Resend, com uma chave própria, separada da usada no SMTP do Supabase. Sem `RESEND_API_KEY`, essa parte não roda: ninguém é avisado e nada é apagado.

**Erros e métricas.** Erros de páginas, ações e da tarefa diária ficam guardados por 14 dias (fora da API pública) e aparecem no painel `/admin`. As visitas são contadas pelo Vercel Web Analytics (aba Analytics do projeto), sem cookies.

**Mundos próprios.** O id diz o tipo: `br2026` (compartilhado), `br2026p…` (só meu) e `br2026f…` (fictício), com o começo do id da conta. No fictício, a troca de nomes é determinística (semente do mundo + nome real), então os dados estáticos dos municípios são convertidos de novo a cada carga, sem guardar uma tabela de nomes; o mundo guarda só o número de cada sigla real, para achar o partido correspondente. A função `sim_drop_world` apaga um mundo próprio inteiro e recusa os compartilhados.

**Cópia do mundo fora do banco.** Cada servidor guarda os mundos na memória, mas a Vercel liga e desliga servidores o tempo todo, e cada servidor novo precisava montar o mundo inteiro no banco: de 5 a 10 s de processamento por mundo, até 18 MB de dados, umas 500 vezes por dia. No plano grátis, quando vários servidores faziam isso ao mesmo tempo, o banco travava e as telas estouravam o limite de 60 s (o erro 504). Agora o servidor novo lê uma cópia do mundo guardada no Vercel Blob (loja privada `dominio-politico-mundos`, em São Paulo), de 1 a 3 MB, e pede ao banco só o que mudou depois dela (`sim_world_delta`). A cópia é renovada a cada 30 min enquanto o mundo tem atividade, sempre a partir de uma memória que está exatamente na revisão do banco, e só vale se o banco ainda tiver o registro de tudo o que mudou depois dela (3 h). Cópia velha demais, ilegível ou de outro mundo com o mesmo id (cada mundo novo leva `born_at` em `stats`) é ignorada, e o mundo é montado no banco como antes. A cópia é compactada (brotli) e criptografada (AES-256-GCM, chave derivada de `SIM_SECRET`).

**Leitura e gravação.** O estado é lido em partes paralelas e gravado em lotes paralelos; um lote que estoura o tempo do banco é dividido ao meio e tentado de novo (a gravação é idempotente). Com o jogador logado, as chamadas usam o papel autenticado, que tem mais tempo por comando. As telas usam um cache curto, descartado na hora quando o dia de jogo mudou ou o jogador agiu.

### Segurança

- **RLS em todas as tabelas.** Os mundos compartilhados são de leitura pública; os mundos próprios, só para o dono (`private.can_read_world`). Notificações, finanças, dossiês e notícias privadas são sempre só do dono. As funções da conta (`my_characters`, `delete_my_data`, `mark_notifications_read`) exigem login.
- **Nenhuma escrita pelo cliente.** O motor grava por funções `SECURITY DEFINER` que exigem um segredo de servidor, guardado no banco só como hash SHA-256.
- **Sementes dos mundos e vínculo conta ↔ personagem** ficam num schema privado, fora da API.
- **Concorrência:** cada mundo tem um lease no banco, e a gravação confere o dia esperado antes de aplicar.
- **Anti-robô:** Cloudflare Turnstile (modo Managed) no cadastro, entrada, recuperação de senha e reenvio de confirmação, ligado em produção. O token é conferido pelo próprio Supabase Auth (Attack Protection, com a chave secreta); o site só tem a chave pública (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`). Os hostnames do widget são `dominio-politico.com.br`, `www.dominio-politico.com.br` e `dominio-politico.vercel.app`. Sem a chave pública configurada, o widget não aparece; nesse caso, desligue também a proteção no Supabase.
- **Coleta mínima:** e-mail e senha. Nada de CPF, título de eleitor, endereço ou telefone.

## Tecnologias

- [Next.js 15](https://nextjs.org) (App Router, Server Actions) e React 19
- TypeScript em todo o projeto, com workspaces do npm
- [Supabase](https://supabase.com): Postgres, autenticação e RLS
- [d3-geo](https://d3js.org/d3-geo) e [topojson-client](https://github.com/topojson/topojson-client) para o mapa
- [Vitest](https://vitest.dev) no motor
- Poppins e IBM Plex Mono via `next/font`
- Publicado na [Vercel](https://vercel.com) (plano Pro, região São Paulo); cada push na `main` gera uma nova versão. Ver [Publicação](#publicação)

## Rodando

Requisitos: Node.js 20 ou superior e um projeto no Supabase.

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # testes do motor
npm run typecheck
npm run build
```

### Banco

Rode as migrations de `supabase/migrations/` em ordem no SQL Editor (ou com a CLI do Supabase). Depois registre o hash do segredo do servidor, um por ambiente:

```sql
insert into private.app_secrets (name, hash)
values ('local', encode(extensions.digest('SEU_SIM_SECRET', 'sha256'), 'hex'));
```

Os mundos são criados sozinhos quando o primeiro jogador escolhe um ano.

### E-mails da conta

Em produção, os e-mails de cadastro, recuperação de senha e troca de e-mail já saem pela Resend, de `Domínio Político <nao-responda@dominio-politico.com.br>`, com os modelos do jogo (testado de ponta a ponta com a recuperação de senha). Os modelos estão em `supabase/templates/`. Para montar em outro projeto (o Supabase só deixa editar os modelos com um SMTP próprio), a ordem é:

1. **SMTP.** O jogo usa a [Resend](https://resend.com) com o domínio `dominio-politico.com.br` verificado (registros DKIM, SPF e MX de `send.` no DNS). Em **Authentication → Emails → SMTP Settings**: host `smtp.resend.com`, porta `465`, usuário `resend`, senha = chave de API da Resend (permissão só de envio), remetente `nao-responda@dominio-politico.com.br` e nome `Domínio Político`. Depois, em **Rate Limits**, aumente o limite de e-mails (em produção: 30 por hora; o plano grátis da Resend envia até 100 por dia e 3.000 por mês).
2. **Modelos** (**Authentication → Emails → Templates**):

   | Modelo | Assunto | Arquivo |
   | --- | --- | --- |
   | Confirm signup | `Confirme seu e-mail · Domínio Político` | `confirmacao.html` |
   | Reset password | `Crie uma senha nova · Domínio Político` | `recuperacao.html` |
   | Change email address | `Confirme o e-mail novo · Domínio Político` | `troca-email.html` |

3. **URLs** (**Authentication → URL Configuration**): **Site URL** `https://dominio-politico.com.br` e, nas **Redirect URLs**, `https://dominio-politico.com.br/**`, `https://www.dominio-politico.com.br/**` e as do `.vercel.app` (para links enviados antes da troca de domínio). Na Vercel, `NEXT_PUBLIC_SITE_URL` é `https://dominio-politico.com.br`.

O link do e-mail usa `token_hash` e passa pela rota `/auth/callback`, então a confirmação funciona mesmo quando a pessoa abre o e-mail em outro aparelho, e ela volta para onde estava indo (por exemplo, a criação de personagem do ano escolhido).

### Variáveis de ambiente

Em `apps/web/.env.local` (fora do Git):

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Sim | URL do projeto Supabase. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Sim | Chave publicável do Supabase. |
| `SIM_SECRET` | Sim | Segredo do motor. O hash dele precisa estar em `private.app_secrets`. |
| `NEXT_PUBLIC_SITE_URL` | Em produção | URL pública, usada nos links de confirmação de e-mail. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Não | Chave pública do Cloudflare Turnstile. A chave secreta vai no Supabase (Authentication → Attack Protection), não aqui. |
| `ADMIN_USER_IDS` | Não | Ids das contas (separados por vírgula) que podem abrir `/admin`. Essas contas também jogam sem pagar. |
| `MP_ACCESS_TOKEN` | Não | Chave de acesso de produção do Mercado Pago (`APP_USR-...`). Com ela, a cobrança liga: as telas do jogo passam a exigir o jogo completo (ou o teste grátis e os dias de convite). Sem ela, o jogo segue aberto. |
| `MP_WEBHOOK_SECRET` | Não | Assinatura secreta dos webhooks do Mercado Pago, para conferir os avisos de pagamento. Sem ela, vale só a conferência do pagamento na API (que é sempre feita). |
| `PAYWALL` | Não | `off` desliga a cobrança mesmo com a chave do Mercado Pago. |
| `RESEND_API_KEY` | Não | Chave da Resend (só envio) para os avisos de mundo parado. Sem ela, os avisos não saem por e-mail. |
| `MAIL_FROM` | Não | Remetente dos avisos. Padrão: `Domínio Político <nao-responda@dominio-politico.com.br>`. |
| `MAX_PRIVATE_WORLDS` | Não | Quantos mundos próprios podem existir ao mesmo tempo (cada um ocupa alguns MB). Padrão: 30. |
| `CRON_SECRET` | Não | Protege `/api/cron/tick`. Na Vercel, o cron envia sozinho. Sem ele, a rota usa o `SIM_SECRET`. |
| `WORLD_MAX_CATCHUP_TICKS` | Não | Máximo de dias processados por requisição. Padrão: 45. |
| `WORLD_CACHE_MAX` | Não | Mundos guardados na memória de cada instância. Padrão: 12. |
| `WORLD_CACHE_HEAP_MB` | Não | Memória usada a partir da qual os mundos menos usados saem da memória. Padrão: 1100. |
| `BLOB_READ_WRITE_TOKEN` | Não | Criada pela Vercel ao conectar a loja Blob `dominio-politico-mundos`. Com ela, os servidores novos leem a cópia do mundo em vez de montá-lo no banco. |
| `WORLD_SNAPSHOTS` | Não | `0` desliga a cópia do mundo sem publicar código. |

### Publicação

O site roda na Vercel, no plano Pro: US$ 20 por mês, com US$ 20 de crédito de uso incluídos. O consumo de outubro de 2026 sairia por uns US$ 4 nesse plano. O projeto `dominio-politico` usa:

- **Root Directory** `apps/web`, framework Next.js, Node 24.x;
- **Funções** em São Paulo (`gru1`, perto do banco), com tempo máximo de 60 s;
- **Deployment Protection** só nas versões de prévia; a produção é pública;
- **Domínios:** `dominio-politico.com.br` e `www.dominio-politico.com.br` (redireciona com 308). O DNS fica no Registro.br: dois registros **A** do domínio para a Vercel e o **CNAME** do `www`;
- **Variáveis:** as da tabela acima, com `NEXT_PUBLIC_DONATIONS=1`. `SIM_SECRET` e `CRON_SECRET` são do tipo *Sensitive* e só existem em produção; o hash do `SIM_SECRET` está em `private.app_secrets` com o nome `vercel-pro-2026-11`. Uma variável nova só vale depois de uma nova publicação;
- **Ignored Build Step:** só publica quando o commit muda `apps/web`, `packages`, `data` ou os `package*.json` da raiz. Commits só de banco (`supabase/`), documentação ou `deploy/` não geram publicação: cada publicação nova obriga os servidores a reler os mundos inteiros do banco. Para publicar de novo o mesmo commit (por exemplo, depois de mudar uma variável), use **Redeploy** e desmarque **Use project's Ignore Build Step**;
- **Spend Management** (Settings → Billing): use um orçamento baixo com **Pause** ligado. Assim, se o crédito acabar, o site pausa em vez de cobrar mais. O padrão da Vercel só avisa por e-mail e continua cobrando.

Para trocar o segredo do motor: gere um novo, salve na Vercel, cadastre o hash em `private.app_secrets` com outro nome, publique de novo e só então apague a linha antiga.

**Plano B: servidor próprio.** Em `deploy/servidor/` há um kit para rodar o jogo num servidor Ubuntu (AWS, Oracle ou qualquer outro): Node, HTTPS automático com Caddy, publicação sozinha a cada commit na `main` e tarefa diária. O passo a passo está em [`deploy/servidor/LEIAME.md`](deploy/servidor/LEIAME.md).

### Backup e CI

- **CI** (`.github/workflows/ci.yml`): a cada push e pull request, roda `typecheck`, os testes do motor e o build.
- **Testes das telas** (`.github/workflows/e2e.yml`): sobe o site contra o projeto Supabase **de testes** (`dominio-politico-testes`, com o mesmo esquema da produção e sem anti-robô) e, com o Playwright, confere as páginas públicas e a 404, entra com uma conta de teste, cria um personagem num mundo só dela, confere os logos dos partidos, passa um mês, responde um convite se aparecer e apaga o mundo. Precisa dos segredos `E2E_SIM_SECRET` e `E2E_PASSWORD` (cadastrados no repositório; valem só para o banco de testes, onde o hash do segredo fica em `private.app_secrets` com o nome `ci-e2e`); sem eles, só a parte pública roda. Localmente: `npx next build && npx playwright test` em `apps/web`, com as mesmas variáveis.
- **Backup diário** (`.github/workflows/backup.yml`): `pg_dump` do banco, criptografado com GPG e guardado por 30 dias como artefato do GitHub Actions. Precisa de dois segredos no repositório: `SUPABASE_DB_URL` (a string de conexão do pooler de sessão, em Supabase → Connect) e `BACKUP_PASSPHRASE` (a senha do arquivo). Para restaurar: baixe o artefato, rode `gpg -d dominio-politico-AAAA-MM-DD.dump.gpg > copia.dump` (pede a senha) e depois `pg_restore --no-owner --clean --if-exists -d "$URL" copia.dump`.

### Dados

Os snapshots já estão em `data/`. Para gerar de novo a partir do TSE e do Banco Central:

```bash
npm run import:2026
npm run import:historico -- --year 2018
npm run build:startpoints
```

Os arquivos do TSE ficam em cache em `.cache/tse/` (fora do Git).

## Testes e validação

| Verificação | Resultado |
| --- | --- |
| `npm test`: os 7 pontos de partida reproduzem o eleito real, 513 cadeiras na Câmara e 81 no Senado; municípios e eleições municipais; crimes nunca atribuídos a pessoas reais; dossiês; fundação de partido até o registro; chapa e fundo eleitoral do partido próprio; subsídios e imposto por época; filiação de novatos; inflação simulada; relógio compartilhado; exclusão de conta; conquistas; mundo fictício sem nenhuma pessoa ou sigla real; simulação de 2026 até depois da eleição de 2030 | 34 de 34 |
| `npm run test:integration`: criação do mundo, personagem, ações e avanço de 15 dias contra o Supabase real | aprovado |
| Testes das telas (Playwright): páginas públicas, 404 e o fluxo do jogo num mundo próprio, local e no GitHub Actions | 2 de 2 |
| `npm run test:private-world`: mundo fictício próprio criado (7,5 s), carregado, com personagem, avançado 7 dias e apagado | aprovado |
| Totais do 2º turno contra o TSE (ex.: Lula 2002 com 52.793.364 votos, Lula 2022 com 60.345.999) | iguais |
| `npm run typecheck` e `npm run build` | sem erros |
| Rolagem horizontal em 390 e 1360 px nas páginas públicas e do jogo, temas claro e escuro | nenhuma |

**Limites conhecidos:**

- Nem toda candidatura tem foto: o TSE só publica fotos a partir de 2004, e parte dos arquivos não existe.
- Os logos seguem a sigla e a época do ponto de partida, mas nem toda sigla antiga tem logo com licença livre (PSDC e PT do B, por exemplo); essas aparecem pela sigla e cor.
- O ranking compara só jogadores do mesmo mundo.
- O remetente dos e-mails não tem foto: o domínio só envia (não recebe), e o logo oficial no Gmail (BIMI) exige certificado de marca pago.
- Com o plano grátis da Resend, o jogo envia no máximo 100 e-mails por dia.

## Créditos

Dados: [Tribunal Superior Eleitoral](https://dadosabertos.tse.jus.br) (CC-BY, incluindo as fotos de candidatura), [Banco Central do Brasil](https://www3.bcb.gov.br/sgspub) (SGS) e malhas do [IBGE](https://www.ibge.gov.br) via [geodata-br](https://github.com/tbrugz/geodata-br).

Logos dos partidos: [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Logos_of_political_parties_in_Brazil), cada um com a licença e o autor listados na página [Fontes](https://dominio-politico.vercel.app/fontes). As marcas pertencem aos partidos; o uso é só de identificação, sem relação com eles.

Design e código: [Saymon Oliveira](https://saymonthedev.com).
