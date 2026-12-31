import type { ActionDef, ActionResult } from "./actions";
import { nudgeRelationship } from "./affiliation";
import { bumpApproval } from "./approval";
import { addDays, diffDays, formatDatePt, type ISODate } from "./calendar";
import { ideologyAffinity, type Axis } from "./ideology";
import { billForecast, chamberOf, chamberSeats, electorateLean, executivePartyOf, isImpeachment, localAlignment, partyLineOn, shortChamber } from "./plenario";
import type { Rng } from "./rng";
import type { OfficeCode } from "./ruleset";
import type { Ctx } from "./state";
import { scheduleStory, storyOf } from "./story/state";
import { canAct } from "./story/world";
import type { BillCamp, BillRow, PartyRow, PersonRow, PersonStateRow, VoteChoice } from "./types";

/**
 * A vida da Câmara Municipal e da Assembleia (sugestão do jogador João Vitor): os colegas da base, da
 * oposição e os aliados apresentam projetos todo mês, dos consensuais aos polêmicos, e quem tem cadeira
 * decide como votar, articula com as bancadas para aprovar ou derrubar e, presidindo a Casa, comanda a
 * pauta. Quem assina é sempre um político fictício ou uma bancada: pessoas reais não apresentam
 * projetos inventados.
 */

export interface LocalBillTemplate {
  id: string;
  axis: Axis;
  dir: 1 | -1;
  title: string;
  summary: string;
  camp: BillCamp;
  /** popular por si só (2) ou rejeitado (-2), fora da ideologia */
  pop: number;
  /** o que a própria Casa quer, fora da ideologia (pontos) */
  pull?: number;
  polemic?: string;
}

/** Projetos da Câmara Municipal. */
export const MUNICIPAL_BILLS: LocalBillTemplate[] = [
  // da base de quem governa a cidade
  { id: "iptu_valor", axis: "economy", dir: -1, camp: "BASE", pop: -0.6, title: "PL que atualiza o IPTU pelo valor de mercado dos imóveis", summary: "Quem mora em área valorizada paga mais; casas simples ficam isentas. A prefeitura diz que o cadastro parou no tempo.", polemic: "moradores dos bairros valorizados prometem lotar a galeria" },
  { id: "terceiriza_ubs", axis: "economy", dir: 1, camp: "BASE", pop: -0.2, title: "PL que entrega a gestão dos postos de saúde a organizações sociais", summary: "A prefeitura paga por resultado e a entidade contrata as equipes.", polemic: "sindicatos falam em privatização; a prefeitura fala em fila menor" },
  { id: "guarda_armada", axis: "security", dir: 1, camp: "BASE", pop: 0.3, title: "PL que arma a guarda municipal", summary: "Autoriza o uso de armas de fogo depois de curso e avaliação psicológica.", polemic: "metade da cidade pede mais segurança, a outra metade teme mais violência" },
  { id: "predios_altos", axis: "environment", dir: -1, camp: "BASE", pop: -0.2, title: "PL que libera prédios mais altos perto do centro", summary: "Muda o plano diretor para atrair construções e moradia perto do emprego.", polemic: "associações de bairro temem trânsito, sombra e aluguel mais caro" },
  { id: "divida_comercio", axis: "economy", dir: 1, camp: "BASE", pop: 0.4, title: "PL que parcela as dívidas do comércio com a prefeitura", summary: "Desconto de multa e juros para quem aderir em seis meses." },
  { id: "camera_facial", axis: "security", dir: 1, camp: "BASE", pop: 0.1, title: "PL de câmeras com reconhecimento facial nas praças", summary: "Liga as câmeras do centro ao banco de procurados.", polemic: "entidades de direitos apontam erros e risco à privacidade" },
  { id: "vagas_professor", axis: "economy", dir: -1, camp: "BASE", pop: 1, title: "PL que abre vagas para professores da rede municipal", summary: "Cria os cargos e autoriza o concurso para o próximo ano letivo." },
  { id: "emprestimo_obras", axis: "economy", dir: -1, camp: "BASE", pop: 0.2, title: "PL que autoriza a prefeitura a tomar empréstimo para obras", summary: "O dinheiro vai para asfalto e drenagem, com dez anos para pagar.", polemic: "a oposição diz que a conta fica para o próximo governo" },
  // da oposição
  { id: "contratos_abertos", axis: "institutions", dir: -1, camp: "OPOSICAO", pop: 1.1, title: "PL que obriga a prefeitura a publicar todos os contratos na internet", summary: "Contrato, valor e fiscal responsável no ar em até 48 horas." },
  { id: "passagem_congelada", axis: "economy", dir: -1, camp: "OPOSICAO", pop: 1, title: "PL que congela a passagem de ônibus por dois anos", summary: "O reajuste só volta depois de uma auditoria nas planilhas das empresas.", polemic: "as empresas ameaçam cortar linhas e a prefeitura fala em subsídio" },
  { id: "corte_comissionados", axis: "economy", dir: 1, camp: "OPOSICAO", pop: 1.1, title: "PL que corta pela metade os cargos de confiança da prefeitura", summary: "Sobram os cargos de chefia; o resto só por concurso." },
  { id: "orcamento_bairros", axis: "institutions", dir: -1, camp: "OPOSICAO", pop: 0.7, title: "PL que cria o orçamento participativo nos bairros", summary: "Os moradores escolhem, em assembleia, parte das obras do ano." },
  { id: "propaganda_zero", axis: "institutions", dir: -1, camp: "OPOSICAO", pop: 0.9, title: "PL que proíbe propaganda da prefeitura em ano de eleição", summary: "Só avisos de saúde e de utilidade pública ficam liberados." },
  { id: "tarifa_social_agua", axis: "economy", dir: -1, camp: "OPOSICAO", pop: 0.9, title: "PL que cria a tarifa social da água", summary: "Desconto na conta para famílias inscritas nos programas sociais." },
  // de interesse específico, ideológicos ou polêmicos
  { id: "salario_vereadores", axis: "economy", dir: -1, camp: "INTERESSE", pop: -1.9, pull: 50, title: "PL que aumenta o salário dos vereadores", summary: "O reajuste vale a partir da próxima legislatura.", polemic: "a imprensa da cidade já chama de afronta, e os colegas pedem silêncio" },
  { id: "terreno_templo", axis: "social", dir: 1, camp: "INTERESSE", pop: -0.1, title: "PL que doa um terreno público para a construção de um templo", summary: "A entidade promete creche e distribuição de cestas no local.", polemic: "uns veem obra social, outros veem favor com patrimônio da cidade" },
  { id: "semana_familia", axis: "social", dir: 1, camp: "INTERESSE", pop: 0.2, title: "PL que cria a Semana da Família nas escolas municipais", summary: "Palestras e atividades com pais e alunos, definidas pela comunidade.", polemic: "professores temem pregação em sala de aula" },
  { id: "nome_social", axis: "social", dir: -1, camp: "INTERESSE", pop: 0, title: "PL que garante o uso do nome social nos serviços da prefeitura", summary: "Vale para posto de saúde, escola e assistência social.", polemic: "a galeria se dividiu já na primeira leitura" },
  { id: "rodeio", axis: "environment", dir: -1, camp: "INTERESSE", pop: 0.1, title: "PL que libera rodeios e provas com animais no município", summary: "Exige veterinário e regras de bem-estar durante os eventos.", polemic: "produtores de eventos falam em turismo; protetores, em maus-tratos" },
  { id: "sacola_plastica", axis: "environment", dir: 1, camp: "INTERESSE", pop: -0.3, title: "PL que proíbe sacolas plásticas no comércio", summary: "O comércio tem um ano para trocar por sacolas reutilizáveis.", polemic: "os supermercados dizem que o custo vai para o preço" },
  { id: "limite_aplicativo", axis: "economy", dir: -1, camp: "INTERESSE", pop: -0.9, title: "PL que limita o número de carros de aplicativo na cidade", summary: "Cria uma licença municipal, com vagas contadas.", polemic: "taxistas pressionam a favor; motoristas e passageiros, contra" },
  { id: "comercio_domingo", axis: "economy", dir: 1, camp: "INTERESSE", pop: 0.2, title: "PL que libera o comércio aos domingos e feriados", summary: "Cada loja decide se abre, com folga garantida na semana.", polemic: "lojistas comemoram; o sindicato dos comerciários promete greve" },
  { id: "escola_civico_militar", axis: "security", dir: 1, camp: "INTERESSE", pop: 0.1, title: "PL que cria escolas cívico-militares na rede municipal", summary: "Policiais da reserva cuidam da disciplina; os professores, das aulas.", polemic: "pais fazem fila por vaga, educadores fazem protesto" },
  { id: "imovel_vazio", axis: "economy", dir: -1, camp: "INTERESSE", pop: 0.5, title: "PL que cobra mais imposto de imóveis vazios no centro", summary: "A alíquota sobe a cada ano em que o imóvel fica fechado." },
  { id: "isencao_industria", axis: "economy", dir: 1, camp: "INTERESSE", pop: 0.1, pull: 15, title: "PL que isenta de imposto uma indústria que promete 300 empregos", summary: "Dez anos sem IPTU nem ISS, com terreno cedido pela prefeitura.", polemic: "ninguém garante os empregos, e o texto não prevê multa" },
  { id: "arvore_obra", axis: "environment", dir: 1, camp: "INTERESSE", pop: 0.6, title: "PL que obriga o plantio de árvores nas obras novas", summary: "Uma árvore a cada cem metros quadrados construídos." },
  { id: "acolhimento_rua", axis: "security", dir: -1, camp: "INTERESSE", pop: -0.2, title: "PL que troca a remoção de moradores de rua por acolhimento", summary: "Vagas em abrigo e trabalho antes de qualquer retirada.", polemic: "comerciantes do centro querem a remoção já" },
  { id: "ficha_limpa_cargos", axis: "institutions", dir: -1, camp: "INTERESSE", pop: 1.4, title: "PL que exige ficha limpa para cargos de confiança", summary: "Quem tem condenação por órgão colegiado não pode ser nomeado." },
];

/** Projetos da Assembleia Legislativa. */
export const STATE_BILLS: LocalBillTemplate[] = [
  // da base de quem governa o estado
  { id: "icms_combustivel", axis: "economy", dir: 1, camp: "BASE", pop: 1, title: "PL que reduz o ICMS dos combustíveis", summary: "Corta a alíquota da gasolina e do diesel por dois anos.", polemic: "a Fazenda calcula a perda para a saúde e a educação" },
  { id: "previdencia_servidores", axis: "economy", dir: 1, camp: "BASE", pop: -0.7, title: "PL que muda a aposentadoria dos servidores do estado", summary: "Aumenta a idade mínima e a contribuição dos salários mais altos.", polemic: "servidores acampam na porta da Assembleia" },
  { id: "saneamento_privado", axis: "economy", dir: 1, camp: "BASE", pop: -0.4, title: "PL que autoriza vender parte da companhia de saneamento", summary: "O dinheiro da venda vai para obras de água e esgoto.", polemic: "uns prometem investimento, outros preveem conta mais cara" },
  { id: "concurso_policia", axis: "security", dir: 1, camp: "BASE", pop: 0.8, title: "PL que abre concurso para as polícias do estado", summary: "Cria vagas para a Polícia Militar e a Polícia Civil." },
  { id: "tempo_integral", axis: "economy", dir: -1, camp: "BASE", pop: 0.9, title: "PL que amplia o ensino em tempo integral", summary: "Metade das escolas estaduais em tempo integral em quatro anos." },
  { id: "pedagio", axis: "economy", dir: 1, camp: "BASE", pop: -1, title: "PL que concede rodovias estaduais à iniciativa privada", summary: "A empresa duplica as pistas e cobra pedágio por trinta anos.", polemic: "produtores querem estrada boa, mas ninguém quer a praça na porta" },
  { id: "emprestimo_estado", axis: "economy", dir: -1, camp: "BASE", pop: 0, title: "PL que autoriza o estado a tomar empréstimo no exterior", summary: "O dinheiro vai para rodovias e hospitais regionais.", polemic: "a oposição pergunta quem paga se o dólar subir" },
  { id: "fundo_municipios", axis: "federalism", dir: 1, camp: "BASE", pop: 0.4, title: "PL que aumenta o repasse aos municípios pequenos", summary: "Cidades de até vinte mil habitantes recebem uma fatia maior do ICMS." },
  // da oposição
  { id: "incentivo_aberto", axis: "institutions", dir: -1, camp: "OPOSICAO", pop: 1, title: "PL que obriga o estado a divulgar quem recebe incentivo fiscal", summary: "Nome da empresa, valor e empregos gerados, todo semestre." },
  { id: "piso_enfermagem", axis: "economy", dir: -1, camp: "OPOSICAO", pop: 1, title: "PL que garante o piso da enfermagem na rede estadual", summary: "Paga o piso nacional já no próximo semestre.", polemic: "o governo diz que não cabe no orçamento" },
  { id: "corte_secretarias", axis: "economy", dir: 1, camp: "OPOSICAO", pop: 1, title: "PL que corta pela metade o número de secretarias", summary: "Junta pastas e extingue os cargos que sobrarem." },
  { id: "camera_farda", axis: "security", dir: -1, camp: "OPOSICAO", pop: 0.4, title: "PL que obriga câmeras nas fardas dos policiais", summary: "Gravação contínua e imagens guardadas por um ano.", polemic: "a tropa reclama; entidades mostram queda nas mortes" },
  { id: "publicidade_estado", axis: "institutions", dir: -1, camp: "OPOSICAO", pop: 0.9, title: "PL que limita o gasto do estado com publicidade", summary: "O teto passa a ser o que se gasta com remédio de alto custo." },
  { id: "transporte_estudante", axis: "economy", dir: -1, camp: "OPOSICAO", pop: 0.9, title: "PL que dá passe livre intermunicipal a estudantes", summary: "Vale para quem estuda em outra cidade e tem baixa renda." },
  // de interesse específico, ideológicos ou polêmicos
  { id: "auxilio_deputados", axis: "economy", dir: -1, camp: "INTERESSE", pop: -2, pull: 50, title: "PL que cria auxílio-moradia para os deputados estaduais", summary: "O valor não depende de comprovar aluguel.", polemic: "a notícia já corre nas redes, e os colegas pedem votação simbólica" },
  { id: "vagas_concurso", axis: "social", dir: -1, camp: "INTERESSE", pop: 0, title: "PL que reserva vagas para negros e indígenas nos concursos do estado", summary: "Reserva de 25% das vagas, com banca de verificação.", polemic: "a tribuna vira debate sobre mérito e desigualdade" },
  { id: "civico_militar_estado", axis: "security", dir: 1, camp: "INTERESSE", pop: 0.1, title: "PL que cria escolas cívico-militares na rede estadual", summary: "A comunidade escolar vota se adere ao modelo.", polemic: "pais e sindicatos lotam as audiências, em lados opostos" },
  { id: "agrotoxico_aereo", axis: "environment", dir: 1, camp: "INTERESSE", pop: 0.4, title: "PL que proíbe pulverização aérea de agrotóxicos perto de cidades", summary: "Faixa livre de quinhentos metros de casas, escolas e rios.", polemic: "o setor rural fala em prejuízo na safra" },
  { id: "licenca_rapida", axis: "environment", dir: -1, camp: "INTERESSE", pop: 0, title: "PL que simplifica a licença ambiental de pequenas obras", summary: "O próprio dono declara que cumpre as regras, e o estado fiscaliza depois.", polemic: "ambientalistas chamam de licença no escuro" },
  { id: "novos_municipios", axis: "federalism", dir: 1, camp: "INTERESSE", pop: -0.8, pull: 12, title: "PL que facilita a criação de novos municípios", summary: "Distritos com oito mil habitantes podem pedir plebiscito.", polemic: "novas prefeituras, novos cargos e a mesma arrecadação" },
  { id: "ipva_moto", axis: "economy", dir: 1, camp: "INTERESSE", pop: 1.1, title: "PL que isenta do IPVA as motos de até 170 cilindradas", summary: "Beneficia entregadores e quem mora longe do trabalho." },
  { id: "loteria_estado", axis: "economy", dir: 1, camp: "INTERESSE", pop: -0.1, title: "PL que cria a loteria do estado", summary: "Parte da arrecadação vai para a segurança e o esporte.", polemic: "a bancada religiosa e os economistas brigam por motivos diferentes" },
  { id: "cannabis_medicinal", axis: "social", dir: -1, camp: "INTERESSE", pop: 0.5, title: "PL que garante remédio à base de cannabis na rede estadual", summary: "Só com receita e para as doenças listadas pela vigilância sanitária.", polemic: "mães de pacientes emocionam o plenário; parte da Casa resiste" },
  { id: "capelania", axis: "social", dir: 1, camp: "INTERESSE", pop: 0.4, title: "PL que garante assistência religiosa em hospitais e presídios", summary: "Entrada de voluntários de qualquer religião em horário marcado." },
  { id: "pesca_suspensa", axis: "environment", dir: 1, camp: "INTERESSE", pop: -0.2, title: "PL que suspende a pesca comercial nos rios do estado por cinco anos", summary: "Pescadores cadastrados recebem um auxílio durante a proibição.", polemic: "comunidades de pescadores dizem que o auxílio não chega" },
  { id: "incentivo_montadora", axis: "economy", dir: 1, camp: "INTERESSE", pop: 0.2, pull: 15, title: "PL que dá incentivo fiscal a uma montadora de veículos", summary: "Quinze anos de imposto reduzido em troca da instalação da fábrica.", polemic: "outros estados fazem a mesma oferta, e a conta só cresce" },
  { id: "rancho_policia", axis: "security", dir: 1, camp: "INTERESSE", pop: 0.1, title: "PL que endurece as regras para visitas em presídios", summary: "Menos visitas e revista por aparelho em todas as unidades.", polemic: "familiares e agentes penitenciários ocupam lados opostos da galeria" },
  { id: "consulta_popular", axis: "institutions", dir: -1, camp: "INTERESSE", pop: 0.8, title: "PL que facilita projetos de iniciativa popular", summary: "Assinatura pela internet, com metade do mínimo de hoje." },
];

const BY_LEVEL: Record<string, LocalBillTemplate[]> = { MUNICIPAL: MUNICIPAL_BILLS, ASSEMBLEIA: STATE_BILLS };

export const CAMP_LABEL: Record<BillCamp, string> = { BASE: "da base", OPOSICAO: "da oposição", INTERESSE: "de interesse específico" };

/** Casa com projetos de colegas: Câmara Municipal ou Assembleia. */
const isLocal = (chamber: string | null | undefined): chamber is string => !!chamber && (chamber.startsWith("MUNICIPAL:") || chamber.startsWith("ASSEMBLEIA:"));
const officeIn = (chamber: string): OfficeCode => (chamber.startsWith("MUNICIPAL:") ? "VEREADOR" : "DEP_ESTADUAL");

/** Colegas fictícios com cadeira na Casa, por partido. */
function colleaguesByParty(ctx: Ctx, chamber: string): Map<string, PersonRow[]> {
  const out = new Map<string, PersonRow[]>();
  const office = officeIn(chamber);
  const geo = chamber.split(":")[1];
  for (const x of ctx.t.persons.values()) {
    if (!canAct(x) || x.office_code !== office || x.office_geo !== geo || !x.party_id) continue;
    out.set(x.party_id, [...(out.get(x.party_id) ?? []), x]);
  }
  for (const list of out.values()) list.sort((a, b) => a.id.localeCompare(b.id));
  return out;
}

/** Sorteia o lado: base e oposição apresentam mais; interesse específico, de vez em quando. */
const pickCamp = (rng: Rng, hasExec: boolean): BillCamp => {
  const r = rng.float();
  if (!hasExec) return r < 0.6 ? "INTERESSE" : r < 0.8 ? "BASE" : "OPOSICAO";
  return r < 0.36 ? "BASE" : r < 0.7 ? "OPOSICAO" : "INTERESSE";
};

/** Monta e salva o projeto de um colega (ou de uma bancada). null: a Casa não tem quem o apresente. */
export function newLocalBill(ctx: Ctx, chamber: string, members: PersonRow[], rng: Rng): BillRow | null {
  const catalog = BY_LEVEL[chamber.split(":")[0]];
  const seats = chamberSeats(ctx, chamber);
  if (!catalog || !seats.length) return null;
  const exec = executivePartyOf(ctx, chamber);
  const flags = members.map((p) => storyOf(ctx.pstate(p.id)!, p, ctx.date).flags);
  const since = addDays(ctx.date, -1100);
  const seen = (t: LocalBillTemplate) => flags.some((f) => typeof f[`pl:${t.id}`] === "string" && (f[`pl:${t.id}`] as string) > since);
  const fresh = catalog.filter((t) => !seen(t));
  const pool = fresh.length ? fresh : catalog;
  const camp = pickCamp(rng, !!exec);
  const options = pool.filter((t) => t.camp === camp);
  const tpl = rng.pick(options.length ? options : pool);
  // a bancada autora: do lado certo de quem governa e com posição parecida no tema
  const fit = ({ party, seats: n }: { party: PartyRow; seats: number }) => {
    const side = localAlignment(party, exec);
    const camped = !exec || tpl.camp === "INTERESSE" ? 1 : tpl.camp === "BASE" ? Math.max(0, side) : Math.max(0, 0.35 - side);
    const view = (party.ideology[tpl.axis] ?? 0) * tpl.dir;
    return n * camped * Math.max(0.05, 0.5 + view / 100);
  };
  const benches = seats.filter((x) => fit(x) > 0);
  const shared = (tpl.pull ?? 0) >= 40;
  const bench = shared ? null : rng.weighted(benches.length ? benches : seats, (x) => Math.max(0.01, fit(x)));
  const people = bench ? colleaguesByParty(ctx, chamber).get(bench.party.id) ?? [] : [];
  const author = people.length ? rng.pick(people) : null;
  const plural = chamber.startsWith("MUNICIPAL:") ? "vereadores" : "deputados";
  const bill: BillRow = {
    id: ctx.id("bill", "local", chamber, tpl.id),
    world_id: ctx.world.id,
    chamber,
    title: tpl.title,
    summary: tpl.summary,
    axis: tpl.axis,
    direction: tpl.dir,
    author_party_id: bench?.party.id ?? null,
    author_person_id: author?.id ?? null,
    gov_position: !exec || tpl.camp === "INTERESSE" ? 0 : tpl.camp === "BASE" ? 1 : -1,
    vote_on: addDays(ctx.date, rng.int(14, 45)),
    status: "TRAMITANDO",
    votes: {
      yes: 0,
      no: 0,
      abstain: 0,
      local: { tpl: tpl.id, camp: tpl.camp, author: author?.name ?? (bench ? `Bancada do ${bench.party.acronym}` : `Um grupo de ${plural} de vários partidos`), pop: tpl.pop, pull: tpl.pull ?? 0, ...(tpl.polemic ? { polemic: tpl.polemic } : {}) },
    },
    player_votes: {},
    fiscal_effect: 0,
  };
  ctx.save("bills", bill);
  for (const f of flags) f[`pl:${tpl.id}`] = ctx.date;
  return bill;
}

/** Projetos de colegas ainda em votação numa Casa. */
export function openLocalBills(ctx: Ctx, chamber: string): BillRow[] {
  return [...ctx.t.bills.values()].filter((b) => b.chamber === chamber && b.status === "TRAMITANDO" && !!b.votes.local);
}

/**
 * Dia 1: nas Câmaras Municipais e Assembleias em que algum jogador tem cadeira, os colegas apresentam
 * um ou dois projetos. Janeiro é recesso; em julho, no máximo um. Com a pauta cheia, ninguém apresenta.
 */
export function monthlyLocalBills(ctx: Ctx): void {
  const month = Number(ctx.date.slice(5, 7));
  if (month === 1) return;
  const houses = new Map<string, PersonRow[]>();
  for (const p of ctx.t.persons.values()) {
    if (p.kind !== "PLAYER" || p.status !== "ACTIVE" || !ctx.pstate(p.id)) continue;
    const chamber = chamberOf(p);
    if (isLocal(chamber)) houses.set(chamber, [...(houses.get(chamber) ?? []), p]);
  }
  for (const [chamber, members] of [...houses].sort(([a], [b]) => a.localeCompare(b))) {
    const rng = ctx.rng("camara", chamber);
    const n = Math.min(month === 7 ? rng.int(0, 1) : rng.int(1, 2), 5 - openLocalBills(ctx, chamber).length);
    const made: BillRow[] = [];
    for (let i = 0; i < n; i++) {
      const b = newLocalBill(ctx, chamber, members, rng);
      if (b) made.push(b);
    }
    if (!made.length) continue;
    const list = made.map((b) => `${b.title} (${b.votes.local!.author}; votação em ${formatDatePt(b.vote_on)})`).join(". ");
    for (const p of members) {
      ctx.notify(p.id, made.length > 1 ? `Projetos novos ${shortChamber(chamber).at}` : `Projeto novo ${shortChamber(chamber).at}`, `${list}. Veja a previsão de votos, decida o seu voto e articule com as bancadas.`, "/jogo/governo#pauta");
      askPlayer(ctx, p, made, rng);
      ctx.save("person_states", ctx.pstate(p.id)!);
    }
  }
}

/** O projeto bate à porta do gabinete: quem assina pede o voto, ou a imprensa quer saber a posição do jogador. */
function askPlayer(ctx: Ctx, p: PersonRow, made: BillRow[], rng: Rng): void {
  const st = ctx.pstate(p.id)!;
  const mine = made.filter((b) => b.author_person_id !== p.id);
  const hot = mine.find((b) => b.votes.local?.polemic);
  const asked = mine.find((b) => b.author_party_id && b !== hot) ?? mine.find((b) => b.author_party_id);
  const due = (b: BillRow) => addDays(ctx.date, rng.int(3, Math.max(4, Math.min(12, diffDays(b.vote_on, ctx.date) - 4))));
  if (hot && rng.chance(0.55)) scheduleStory(st, "camara_polemica", due(hot), { bill: hot.id });
  else if (asked && rng.chance(0.6)) scheduleStory(st, "camara_pedido_voto", due(asked), { bill: asked.id });
}

/* ---------------------------------------------------------------- presidência da Casa e pauta */

/** Casa que o jogador preside agora (a flag guarda o cargo e o fim do biênio: story/catalog/mesa.ts), ou null. */
export function presidedChamber(p: PersonRow, st: Pick<PersonStateRow, "story"> | undefined, date: ISODate): string | null {
  const v = st?.story?.flags?.mesa_pres;
  if (typeof v !== "string") return null;
  const [office, until] = v.split("|");
  return p.office_code === office && date < until ? chamberOf(p) : null;
}

export const MAX_HOLDS = 2;

/** Projetos em votação na Casa do jogador, sem os processos de impeachment. */
export function houseBills(ctx: Ctx, p: PersonRow): BillRow[] {
  const chamber = chamberOf(p);
  if (!chamber) return [];
  return [...ctx.t.bills.values()].filter((b) => b.status === "TRAMITANDO" && b.chamber === chamber && !isImpeachment(b)).sort((a, b) => a.vote_on.localeCompare(b.vote_on) || a.id.localeCompare(b.id));
}

/** Quem assina o projeto gostou (ou não) do que o jogador fez com ele. Só com autoria de personagem fictício. */
export function authorFeels(ctx: Ctx, p: PersonRow, bill: BillRow, delta: number): PersonRow | null {
  const author = bill.author_person_id ? ctx.person(bill.author_person_id) : undefined;
  if (!canAct(author) || author.id === p.id) return null;
  nudgeRelationship(ctx, p.id, author.id, delta);
  return author;
}

/**
 * O voto do jogador num projeto: o eleitorado reage, quem assina também. Só conta quando o voto muda.
 * weight: voto declarado em público pesa mais. approve: quem mostra a variação (as histórias) aplica a dele.
 */
export function castVote(
  ctx: Ctx,
  p: PersonRow,
  st: PersonStateRow,
  bill: BillRow,
  vote: VoteChoice,
  weight = 1,
  approve: (delta: number, cause: string) => void = (delta, cause) => void bumpApproval(p, st, ctx.date, delta, cause),
): string {
  const before = bill.player_votes[p.id];
  bill.player_votes[p.id] = vote;
  ctx.save("bills", bill);
  if (before === vote) return "";
  const lean = electorateLean(ctx, p.uf, bill);
  const pop = Math.abs(bill.votes.local?.pop ?? 0);
  if (vote !== "ABSTENCAO" && Math.abs(lean) > 3) {
    const withVoters = (vote === "SIM") === lean > 0;
    approve((withVoters ? 0.8 + pop * 0.5 : -1 - pop * 0.8) * weight, `${withVoters ? "Voto alinhado ao eleitorado" : "Voto contra o que o eleitorado pensa"}: ${bill.title}`);
  }
  const author = vote === "ABSTENCAO" ? authorFeels(ctx, p, bill, -1) : authorFeels(ctx, p, bill, vote === "SIM" ? 4 : -3);
  return author && vote !== "ABSTENCAO" ? (vote === "SIM" ? ` ${author.name} agradeceu o apoio.` : ` ${author.name} não gostou.`) : "";
}

const articularVotos: ActionDef = {
  id: "articular_votos",
  label: "Articular votos num projeto",
  description: "Conversar com uma bancada da sua Casa para aprovar ou derrubar um projeto em votação. Rende mais com quem pensa parecido com você; cada conversa gasta 4 de capital político (sugestão do jogador João Vitor).",
  category: "MANDATO",
  energy: 12,
  params: [
    { name: "bill", label: "Projeto", type: "house_bill" },
    { name: "bench", label: "Bancada", type: "house_bench" },
    {
      name: "side",
      label: "O que você quer",
      type: "choice",
      options: [
        { value: "SIM", label: "Aprovar o projeto" },
        { value: "NAO", label: "Derrubar o projeto" },
      ],
    },
  ],
  available: (ctx, p, st) => {
    if (!chamberOf(p)) return "Disponível para vereadores, deputados e senadores.";
    if (!houseBills(ctx, p).length) return "Nenhum projeto em votação na sua Casa agora.";
    return st.political_capital < 4 ? "Falta capital político (4) para negociar." : null;
  },
  run: ({ ctx, p, st, params, dr }): ActionResult => {
    const bill = houseBills(ctx, p).find((b) => b.id === params.bill);
    if (!bill) return { ok: false, message: "Esse projeto não está em votação na sua Casa." };
    const bench = chamberSeats(ctx, bill.chamber).find((x) => x.party.id === params.bench);
    if (!bench) return { ok: false, message: "Escolha uma bancada com cadeira na sua Casa." };
    if (params.side !== "SIM" && params.side !== "NAO") return { ok: false, message: "Escolha se quer aprovar ou derrubar." };
    if (st.political_capital < 4) return { ok: false, message: "Falta capital político (4) para negociar." };
    const { party } = bench;
    const own = party.id === p.party_id;
    const close = own ? 1 : Math.max(0.12, Math.min(1, (ideologyAffinity(p.ideology, party.ideology) - 0.55) / 0.4));
    const points = Math.max(2, Math.round((8 + 15 * close + 6 * st.traits.charisma) * dr(`articular:${party.id}`)));
    const before = billForecast(ctx, bill);
    const lobby = { ...(bill.votes.lobby ?? {}) };
    lobby[party.id] = Math.max(-60, Math.min(60, (lobby[party.id] ?? 0) + (params.side === "SIM" ? points : -points)));
    bill.votes = { ...bill.votes, lobby };
    ctx.save("bills", bill);
    st.political_capital = Math.max(0, st.political_capital - 4);
    if (!own) authorFeels(ctx, p, bill, params.side === "SIM" ? 2 : -2);
    const after = billForecast(ctx, bill);
    const now = after.benches.find((x) => x.id === party.id)!;
    const was = before.benches.find((x) => x.id === party.id)!;
    const mood = now.lean === "SIM" ? "tende a votar sim" : now.lean === "NAO" ? "tende a votar não" : "está dividida";
    return { ok: true, message: `Você conversou com a bancada do ${party.acronym} (${bench.seats} ${bench.seats === 1 ? "cadeira" : "cadeiras"}): ela ${was.lean !== now.lean ? "agora" : "segue como estava e"} ${mood}. Previsão: ${after.yes} sim e ${after.no} não.` };
  },
};

const comandarPauta: ActionDef = {
  id: "comandar_pauta",
  label: "Comandar a pauta da Casa",
  description: "Quem preside a Casa decide quando cada projeto vai a voto: apressar a votação ou segurar o projeto na gaveta (no máximo duas vezes, e custa capital político).",
  category: "MANDATO",
  energy: 6,
  params: [
    { name: "bill", label: "Projeto", type: "house_bill" },
    {
      name: "move",
      label: "Decisão",
      type: "choice",
      options: [
        { value: "PAUTAR", label: "Pautar já (votação em 5 dias)" },
        { value: "SEGURAR", label: "Segurar por 60 dias (6 de capital político)" },
      ],
    },
  ],
  available: (ctx, p, st) => (!presidedChamber(p, st, ctx.date) ? "Só para quem preside a Casa." : houseBills(ctx, p).length ? null : "Nenhum projeto em votação na sua Casa agora."),
  run: ({ ctx, p, st, params }): ActionResult => {
    const chamber = presidedChamber(p, st, ctx.date);
    const bill = houseBills(ctx, p).find((b) => b.id === params.bill);
    if (!chamber || !bill) return { ok: false, message: "Esse projeto não está na pauta da sua Casa." };
    if (params.move === "PAUTAR") {
      const on = addDays(ctx.date, 5);
      if (bill.vote_on <= on) return { ok: false, message: `Esse projeto já vai a voto em ${formatDatePt(bill.vote_on)}.` };
      bill.vote_on = on;
      ctx.save("bills", bill);
      const author = authorFeels(ctx, p, bill, 5);
      tellHouse(ctx, p, bill, "Projeto pautado", `A presidência da Casa marcou a votação para ${formatDatePt(on)}: ${bill.title}.`);
      return { ok: true, message: `Projeto pautado: a votação é em ${formatDatePt(on)}.${author ? ` ${author.name} agradeceu.` : ""}` };
    }
    if (params.move !== "SEGURAR") return { ok: false, message: "Escolha entre pautar e segurar." };
    if ((bill.votes.held ?? 0) >= MAX_HOLDS) return { ok: false, message: "Você já segurou esse projeto duas vezes: as bancadas exigem a votação." };
    if (st.political_capital < 6) return { ok: false, message: "Segurar um projeto custa 6 de capital político." };
    st.political_capital -= 6;
    bill.votes = { ...bill.votes, held: (bill.votes.held ?? 0) + 1 };
    bill.vote_on = addDays(bill.vote_on, 60);
    ctx.save("bills", bill);
    const author = authorFeels(ctx, p, bill, -10);
    const pop = bill.votes.local?.pop ?? 0;
    if (pop >= 0.8) bumpApproval(p, st, ctx.date, -1, `Segurou na gaveta: ${bill.title}`);
    else if (pop <= -1.5) bumpApproval(p, st, ctx.date, 1.2, `Segurou na gaveta: ${bill.title}`);
    tellHouse(ctx, p, bill, "Votação adiada", `A presidência da Casa segurou o projeto: ${bill.title}. A nova data é ${formatDatePt(bill.vote_on)}.`);
    return { ok: true, message: `Projeto na gaveta: a votação ficou para ${formatDatePt(bill.vote_on)}.${author ? ` ${author.name} saiu do gabinete batendo a porta.` : ""}${(bill.votes.held ?? 0) >= MAX_HOLDS ? " Foi a última vez que deu para segurar." : ""}` };
  },
};

/** Avisa os outros jogadores com cadeira na Casa. */
function tellHouse(ctx: Ctx, me: PersonRow, bill: BillRow, title: string, body: string): void {
  for (const x of ctx.t.persons.values()) {
    if (x.kind === "PLAYER" && x.status === "ACTIVE" && x.id !== me.id && chamberOf(x) === bill.chamber) ctx.notify(x.id, title, body, "/jogo/governo#pauta");
  }
}

export const CAMARA_ACTIONS: ActionDef[] = [articularVotos, comandarPauta];

/** Opções das ações desta tela: os projetos da Casa e as bancadas, com a tendência de cada uma. */
export function camaraParamOptions(ctx: Ctx, p: PersonRow, type: string): Array<{ value: string; label: string }> | undefined {
  if (type === "house_bill") return houseBills(ctx, p).map((b) => ({ value: b.id, label: `${b.title} · votação em ${formatDatePt(b.vote_on)}` }));
  if (type === "house_bench") {
    const chamber = chamberOf(p);
    return chamber ? chamberSeats(ctx, chamber).sort((a, b) => b.seats - a.seats || a.party.acronym.localeCompare(b.party.acronym)).map(({ party, seats }) => ({ value: party.id, label: `${party.acronym}: ${seats} ${seats === 1 ? "cadeira" : "cadeiras"}${party.id === p.party_id ? " · seu partido" : ""}` })) : [];
  }
  return undefined;
}

export interface HouseBillView {
  author: string;
  camp: BillCamp | null;
  polemic: string | null;
  /** o que a direção do partido do jogador espera dele */
  partyLine: "SIM" | "NAO" | null;
  /** para que lado o eleitorado do estado pende (positivo: a favor) */
  voters: "FAVOR" | "CONTRA" | "DIVIDIDO";
  forecast: ReturnType<typeof billForecast>;
  held: number;
  /** para quem preside: ainda dá para apressar a votação e para segurar o projeto? */
  rush: boolean;
  hold: boolean;
}

/** Para a tela: quem assina, de que lado vem, o que o partido e o eleitorado esperam e a previsão do placar. */
export function houseBillView(ctx: Ctx, p: PersonRow, bill: BillRow): HouseBillView {
  const party = p.party_id ? ctx.t.parties.get(p.party_id) : undefined;
  const lean = electorateLean(ctx, p.uf, bill);
  const author = bill.author_person_id ? ctx.person(bill.author_person_id) : undefined;
  return {
    author: author?.name ?? bill.votes.local?.author ?? (bill.author_party_id ? `Bancada do ${ctx.t.parties.get(bill.author_party_id)?.acronym ?? "partido"}` : ""),
    camp: bill.votes.local?.camp ?? null,
    polemic: bill.votes.local?.polemic ?? null,
    partyLine: party ? partyLineOn(ctx, bill, party) : null,
    voters: lean > 3 ? "FAVOR" : lean < -3 ? "CONTRA" : "DIVIDIDO",
    forecast: billForecast(ctx, bill),
    held: bill.votes.held ?? 0,
    rush: bill.vote_on > addDays(ctx.date, 5),
    hold: (bill.votes.held ?? 0) < MAX_HOLDS,
  };
}
