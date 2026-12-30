import { GROUP_LABEL, SUPPORT_GROUPS, type SupportGroup, supportView } from "../../apoio-interno";
import { diffDays } from "../../calendar";
import { addToSlate, officeWord, slateOffices, slateView } from "../../chapa";
import { geoName } from "../../elections";
import { ofState, UF_BY_CODE, UF_CODES } from "../../geo";
import { homeCityOf } from "../../housing";
import { AXES, AXIS_INFO, clampAxis, type Axis } from "../../ideology";
import { partyMembersInScope, partyPostOf } from "../../partypost";
import { raceGeoFor } from "../../partycampaign";
import { OFFICES, type OfficeCode } from "../../ruleset";
import type { PersonRow } from "../../types";
import type { StoryCtx } from "../context";
import type { EventDef } from "../def";
import { canAct } from "../world";
import { ev } from "./cotidiano";
import { actor, brl, city, directory, relWith } from "./util";

/**
 * A rotina de quem preside o partido na cidade, no estado ou no país (sugestão do jogador Khyu
 * Araújo): em vez de receber ordens, a pessoa decide a posição do partido, apaga incêndio nos
 * diretórios de baixo, fecha a chapa e administra o próprio apoio (apoio-interno.ts).
 */

const acr = (c: StoryCtx) => c.party?.acronym ?? "partido";
const view = (c: StoryCtx) => supportView(c.ctx.s, c.p, c.st, c.date);
const rank = (c: StoryCtx) => directory(c)?.rank ?? 0;

/** As posições de cada assunto, prontas para "a posição …" (negativo, positivo). */
const LADO: Record<Axis, readonly [string, string]> = {
  economy: ["de mais Estado na economia", "de mais mercado na economia"],
  social: ["progressista", "conservadora"],
  security: ["garantista", "de linha dura"],
  institutions: ["de mais participação popular", "de governo forte e centralizado"],
  environment: ["de desenvolvimento em primeiro lugar", "de proteção do meio ambiente"],
  federalism: ["de mais poder para Brasília", "de mais autonomia para os estados"],
};
const lado = (ax: Axis, v: number) => LADO[ax][v < 0 ? 0 : 1];

/** Filiados fictícios que o cargo alcança. */
function members(c: StoryCtx): PersonRow[] {
  const level = partyPostOf(c.ctx.s, c.p, c.st)?.level;
  return level ? partyMembersInScope(c.ctx.s, c.p, level).filter((x) => canAct(x)) : [];
}

// ------------------------------------------------------------------ a posição do partido

const linha_do_partido: EventDef = {
  id: "linha_do_partido",
  kind: "DECISAO",
  tags: ["PARTIDO"],
  family: "comando_linha",
  cooldown: 170,
  expires: 5,
  when: (c) => (rank(c) >= 2 && c.party && c.phase !== "RETA_FINAL" ? { axis: c.rng.weighted([...AXES], (ax) => 10 + Math.abs(c.p.ideology[ax] - c.party!.ideology[ax])), party: c.party.id } : null),
  valid: (c, b) => c.p.party_id === String(b.party) && rank(c) >= 2,
  render: (c, b) => {
    const d = directory(c)!;
    const party = c.party!;
    const ax = String(b.axis) as Axis;
    const mine = lado(ax, c.p.ideology[ax]);
    const theirs = lado(ax, party.ideology[ax]);
    const house = d.rank === 4 ? "a bancada no Congresso" : d.rank === 3 ? "a bancada na Assembleia" : "a bancada na Câmara Municipal";
    return {
      title: "Que posição o partido vai tomar?",
      text: `O debate sobre ${AXIS_INFO[ax].label.toLowerCase()} esquentou ${d.place}, e ${house} pergunta à presidência ${d.adj} do ${party.acronym}: qual é a linha? ${mine === theirs ? `O partido e você têm a mesma tradição (${mine}), mas há gente com mandato querendo liberdade para votar.` : `A tradição do partido é ${theirs}; a sua é ${mine}. Quem decide desta vez é você.`}`,
      choices: [
        { id: "minha", label: `Fechar questão pela posição ${mine}`, hint: mine === theirs ? "Firmeza; quem tem mandato perde liberdade" : "Você puxa o partido; a militância antiga estranha", tone: "bold", cost: { energy: 6 } },
        ...(mine === theirs ? [] : [{ id: "historica", label: `Manter a tradição do partido (${theirs})`, hint: "A militância agradece; seus eleitores estranham", tone: "safe" as const }]),
        { id: "liberar", label: "Liberar cada um para votar como quiser", hint: "Quem tem mandato gosta; o partido parece sem rumo", tone: "neutral" },
      ],
    };
  },
  resolve: (c, b, choice, fx) => {
    const ax = String(b.axis) as Axis;
    const party = c.party!;
    const same = lado(ax, c.p.ideology[ax]) === lado(ax, party.ideology[ax]);
    if (choice === "minha") {
      fx.energy(-6);
      fx.reputation(0.8);
      if (same) {
        fx.internal(3, { group: "MILITANCIA", text: "Partido fechou questão" });
        fx.internal(-1.5, { group: "MANDATO" });
        return "Questão fechada. A militância aplaudiu; dois parlamentares reclamaram, mas vão cumprir.";
      }
      // quem preside no país muda um pouco o partido; nos outros níveis, só o discurso
      if (rank(c) === 4) {
        party.ideology[ax] = clampAxis(party.ideology[ax] * 0.95 + c.p.ideology[ax] * 0.05);
        c.ctx.save("parties", party);
      }
      fx.internal(-3, { group: "MILITANCIA", text: `Virada na posição sobre ${AXIS_INFO[ax].label.toLowerCase()}` });
      fx.internal(2, { group: "JUVENTUDE" });
      return "Você levou o partido para a sua posição. Os antigos resmungaram, os novos gostaram e a imprensa notou quem manda.";
    }
    if (choice === "historica") {
      fx.internal(3, { group: "MILITANCIA", text: "Tradição do partido mantida" });
      fx.standing(2);
      fx.reputation(-0.6);
      return "A nota saiu com a posição de sempre. Dentro do partido, alívio; fora, perguntaram se você mudou de ideia.";
    }
    fx.internal(3, { group: "MANDATO", text: "Bancada liberada para votar" });
    fx.internal(-2, { group: "MILITANCIA" });
    return "Cada um vota como achar melhor. Os mandatários agradeceram; a militância perguntou para que serve o partido.";
  },
  fallback: "liberar",
};

// ------------------------------------------------------------------ os diretórios de baixo

/** Lugar com o diretório em crise: uma cidade do estado ou um estado do país. */
function troublePlace(c: StoryCtx): { place: string; uf: string } | null {
  const v = view(c);
  if (rank(c) === 4) {
    const list = (v?.states ?? []).filter((x) => x.uf !== c.p.uf).sort((a, b) => a.value - b.value).slice(0, 12);
    const uf = list.length ? c.rng.pick(list).uf : c.rng.pick(UF_CODES.filter((x) => x !== c.p.uf));
    return { place: UF_BY_CODE[uf].name, uf };
  }
  if (rank(c) === 3) {
    const home = homeCityOf(c.p);
    const list = [...(c.ctx.s.cities?.values() ?? [])].filter((x) => x.uf === c.p.uf && x.id !== home).sort((a, b) => b.electorate - a.electorate || a.id.localeCompare(b.id)).slice(0, 40);
    return list.length ? { place: c.rng.pick(list).name, uf: c.p.uf } : null;
  }
  return null;
}

const crise_diretorio = ev({
  id: "crise_diretorio",
  kind: "DECISAO",
  tags: ["PARTIDO", "BASTIDORES"],
  family: "comando_crise",
  cooldown: 160,
  max: 8,
  expires: 6,
  when: (c) => {
    if (rank(c) < 3) return null;
    const at = troublePlace(c);
    return at ? { ...at, motivo: c.rng.pick(["dois grupos registraram chapas diferentes para a mesma direção", "a tesouraria sumiu com os recibos", "metade do diretório quer apoiar o adversário", "o presidente do diretório não convoca reunião há um ano"]) } : null;
  },
  valid: (c) => rank(c) >= 3,
  title: (_c, b) => `Racha no diretório de ${b.place}`,
  text: (c, b) => `Em ${b.place}, ${b.motivo}. Os dois lados ligam para você, que preside o ${acr(c)} ${directory(c)?.adj === "nacional" ? "no país" : "no estado"}, e cada um garante que o outro é o problema.`,
  opts: [
    { id: "mediar", label: "Ir até lá e costurar um acordo", hint: "Viagem e paciência", tone: "safe", cost: (c) => ({ energy: 12, money: c.money(900) }), run: (c, b, fx) => {
      if (c.roll(0.55 + c.charisma * 0.3)) {
        fx.internal(4, { uf: String(b.uf), text: `Acordo no diretório de ${b.place}` });
        fx.standing(2);
        return `Seis horas de reunião e uma direção de consenso. ${b.place} voltou a trabalhar junto.`;
      }
      fx.internal(1, { uf: String(b.uf) });
      return "O acordo durou até você entrar no carro. Pelo menos os dois lados sabem que você foi até lá.";
    } },
    { id: "intervir", label: "Decretar intervenção e nomear uma comissão provisória", hint: "Resolve na marra; quem perde não esquece", tone: "risky", run: (c, b, fx) => {
      fx.internal(c.roll(0.5) ? 2 : -4, { uf: String(b.uf), text: `Intervenção em ${b.place}` });
      fx.internal(-1.5, { group: "MANDATO" });
      return "Comissão provisória nomeada, chaves da sede trocadas. A crise acabou no papel.";
    } },
    { id: "deixar", label: "Deixar que se resolvam", tone: "neutral", run: (_c, b, fx) => {
      fx.internal(-3, { uf: String(b.uf), text: `Crise sem resposta em ${b.place}` });
      return "Sem ninguém para arbitrar, os dois lados foram à Justiça. O diretório parou.";
    } },
  ],
  fallback: "deixar",
});

const estado_insatisfeito = ev({
  id: "estado_insatisfeito",
  kind: "DECISAO",
  tags: ["PARTIDO", "BASTIDORES"],
  family: "comando_crise",
  cooldown: 140,
  max: 10,
  expires: 6,
  when: (c) => {
    if (rank(c) !== 4) return null;
    const low = view(c)?.states.filter((x) => x.uf !== c.p.uf && x.value < 44).sort((a, b) => b.weight / (b.value + 5) - a.weight / (a.value + 5));
    return low?.length ? { uf: c.rng.pick(low.slice(0, 5)).uf } : null;
  },
  valid: (c) => rank(c) === 4,
  title: (_c, b) => `O diretório ${ofState(String(b.uf))} ameaça romper`,
  text: (c, b) => `A direção do ${acr(c)} em ${UF_BY_CODE[String(b.uf)].name} diz que só é lembrada em ano de eleição e ameaça apoiar outro grupo na próxima convenção nacional. Seu apoio no estado está em ${Math.round(view(c)?.states.find((x) => x.uf === b.uf)?.value ?? 40)} de 100.`,
  opts: [
    { id: "viajar", label: "Passar o fim de semana no estado", hint: "Presença conta mais que promessa", tone: "safe", cost: (c) => ({ energy: 14, money: c.money(2500) }), run: (_c, b, fx) => {
      fx.internal(8, { uf: String(b.uf), text: `Fim de semana em ${UF_BY_CODE[String(b.uf)].name}` });
      return "Três cidades, duas plenárias e muito café. A foto com o diretório inteiro saiu na página do partido.";
    } },
    { id: "verba", label: "Mandar dinheiro do partido para a sede de lá", hint: "Sai do caixa do partido", tone: "neutral", run: (c, b, fx) => {
      const party = c.party!;
      const v = Math.min(Math.max(0, party.cash), c.money(60_000));
      if (v < c.money(5_000)) {
        fx.internal(-3, { uf: String(b.uf) });
        return "Você prometeu verba e descobriu que o caixa nacional está vazio. A promessa vazia caiu mal.";
      }
      party.cash -= v;
      c.ctx.save("parties", party);
      fx.internal(6, { uf: String(b.uf), text: `Verba para o diretório ${ofState(String(b.uf))}` });
      return `${brl(v)} saíram do caixa nacional para aluguel, telefone e carro do diretório. A ameaça virou nota de agradecimento.`;
    } },
    { id: "enfrentar", label: "Dizer que o partido não cede a ameaça", hint: "Firmeza com os outros estados; lá, piora", tone: "bold", run: (_c, b, fx) => {
      fx.internal(-7, { uf: String(b.uf), text: `Atrito com ${UF_BY_CODE[String(b.uf)].name}` });
      fx.internal(1);
      return "Os outros estados gostaram da firmeza. Lá, a oposição interna ganhou um diretório inteiro.";
    } },
  ],
  fallback: "enfrentar",
});

// ------------------------------------------------------------------ os grupos

const juventude_espaco = ev({
  id: "juventude_espaco",
  kind: "DECISAO",
  tags: ["PARTIDO"],
  family: "comando_grupos",
  cooldown: 240,
  max: 6,
  expires: 6,
  when: (c) => (rank(c) >= 2 ? {} : null),
  title: () => "A juventude quer vaga, não aplauso",
  text: (c) => `A juventude ${directory(c)?.adj ?? "municipal"} do ${acr(c)} levou uma carta com mil assinaturas: quer uma em cada cinco vagas da chapa para quem tem menos de 30 anos e um assento na executiva. "Bandeira a gente já carrega."`,
  opts: [
    { id: "aceitar", label: "Aceitar as duas coisas", hint: "A juventude abraça; os veteranos chiam", tone: "bold", run: (_c, _b, fx) => {
      fx.internal(7, { group: "JUVENTUDE", text: "Vagas para a juventude na chapa" });
      fx.internal(-2.5, { group: "BASE" });
      return "Teve gente chorando na saída da reunião. Entre os veteranos sem mandato, a conta foi outra: menos vaga para eles.";
    } },
    { id: "assento", label: "Dar o assento na executiva e estudar as vagas", hint: "Meio-termo", tone: "safe", run: (_c, _b, fx) => {
      fx.internal(3, { group: "JUVENTUDE", text: "Assento da juventude na executiva" });
      return "Um assento com voz e voto. A carta com as vagas ficou em cima da sua mesa.";
    } },
    { id: "negar", label: "Dizer que vaga se conquista com voto", tone: "risky", run: (_c, _b, fx) => {
      fx.internal(-6, { group: "JUVENTUDE", text: "Pedido da juventude negado" });
      fx.internal(1, { group: "BASE" });
      return "O vídeo da resposta rodou com legenda irônica. Dois núcleos fecharam as portas.";
    } },
  ],
  fallback: "assento",
});

const PEDIDOS: Record<SupportGroup, ReadonlyArray<{ pede: string; sim: string; nao: string }>> = {
  MANDATO: [
    { pede: "que o partido pague uma pesquisa e um curso para os gabinetes antes da próxima eleição", sim: "Pesquisa contratada e curso marcado. Quem tem mandato sentiu que o partido serve para alguma coisa.", nao: "Cada gabinete vai se virar sozinho, e todos lembraram disso na votação seguinte." },
    { pede: "ser ouvidos antes de qualquer decisão sobre aliança", sim: "Você criou uma reunião fixa com os mandatários. Toma tempo, mas ninguém mais reclama de surpresa.", nao: "Você disse que a executiva decide. Eles disseram que a bancada também." },
  ],
  BASE: [
    { pede: "a promessa, por escrito, de que haverá vaga na chapa para quem perdeu a última eleição", sim: "O critério foi escrito e aprovado. Quem estava com um pé fora voltou às reuniões.", nao: "Sem garantia, três nomes conhecidos começaram a conversar com outras legendas." },
    { pede: "ajuda para montar escritórios políticos nas cidades em que o partido não tem mandato", sim: "Os primeiros escritórios abriram as portas com cadeira usada e muita vontade.", nao: "\"Então o partido só existe onde tem gabinete\", concluíram." },
  ],
  MILITANCIA: [
    { pede: "um congresso do partido, com voto de verdade para quem é filiado", sim: "Congresso marcado. Tem gente escrevendo tese que ninguém lia há vinte anos.", nao: "A resposta foi lida em voz alta na plenária seguinte, e vaiada." },
    { pede: "que a sede volte a abrir à noite e nos fins de semana", sim: "Luz acesa, café e debate toda quinta. A sede voltou a ter cheiro de campanha.", nao: "A chave continua com o porteiro, e a militância, na calçada." },
  ],
  JUVENTUDE: [
    { pede: "verba para um acampamento de formação com jovens de todo o partido", sim: "Trezentas barracas, oficina de vídeo e gente voltando para casa com vontade de disputar grêmio e eleição.", nao: "O acampamento saiu do mesmo jeito, sem a logomarca do partido." },
    { pede: "comandar as redes sociais do partido por seis meses", sim: "O tom mudou, os números também. Você só pediu para ler antes dos memes mais pesados.", nao: "\"As redes do partido parecem ofício\", respondeu a juventude, num meme." },
  ],
};

const pauta_grupo = ev({
  id: "pauta_grupo",
  kind: "DECISAO",
  tags: ["PARTIDO"],
  chained: true,
  expires: 6,
  when: (c, d) => {
    const group = String(d?.group ?? "") as SupportGroup;
    if (!SUPPORT_GROUPS.includes(group) || !partyPostOf(c.ctx.s, c.p, c.st)) return null;
    return { uf: String(d?.uf ?? c.p.uf), group, i: c.rng.int(0, PEDIDOS[group].length - 1) };
  },
  valid: (c) => !!partyPostOf(c.ctx.s, c.p, c.st),
  title: (_c, b) => `${GROUP_LABEL[String(b.group) as SupportGroup]} ${ofState(String(b.uf))}: o pedido depois da reunião`,
  text: (_c, b) => `A reunião rendeu, e agora veio a conta. ${GROUP_LABEL[String(b.group) as SupportGroup]} ${ofState(String(b.uf))}: o grupo quer ${PEDIDOS[String(b.group) as SupportGroup][Number(b.i)].pede}.`,
  opts: [
    { id: "atender", label: "Atender o pedido", hint: "Trabalho e dinheiro do partido", tone: "bold", cost: () => ({ energy: 10 }), run: (c, b, fx) => {
      const group = String(b.group) as SupportGroup;
      const party = c.party;
      if (party && party.cash > 0) {
        party.cash = Math.max(0, party.cash - c.money(12_000));
        c.ctx.save("parties", party);
      }
      fx.internal(6, { uf: String(b.uf), group, text: `Pedido atendido: ${GROUP_LABEL[group].toLowerCase()} ${ofState(String(b.uf))}` });
      return PEDIDOS[group][Number(b.i)].sim;
    } },
    { id: "prometer", label: "Prometer para o semestre que vem", hint: "Ganha tempo", tone: "neutral", run: (c, b, fx) => {
      const group = String(b.group) as SupportGroup;
      const ok = c.roll(0.5 + c.charisma * 0.2);
      fx.internal(ok ? 1.5 : -2, { uf: String(b.uf), group });
      return ok ? "Aceitaram esperar. Anotaram a data." : "\"Já ouvimos essa antes\", respondeu alguém no fundo da sala.";
    } },
    { id: "negar", label: "Dizer que não dá", tone: "risky", run: (_c, b, fx) => {
      const group = String(b.group) as SupportGroup;
      fx.internal(-4, { uf: String(b.uf), group, text: `Pedido negado: ${GROUP_LABEL[group].toLowerCase()} ${ofState(String(b.uf))}` });
      return PEDIDOS[group][Number(b.i)].nao;
    } },
  ],
  fallback: "prometer",
});

// ------------------------------------------------------------------ a oposição interna

const oposicao_interna = ev({
  id: "oposicao_interna",
  kind: "DECISAO",
  tags: ["PARTIDO", "BASTIDORES"],
  family: "comando_crise",
  cooldown: 260,
  max: 5,
  expires: 6,
  when: (c) => {
    const v = rank(c) >= 2 ? view(c) : null;
    if (!v || v.total >= 48) return null;
    const who = members(c).sort((a, b) => relWith(c, a.id) - relWith(c, b.id) || b.reputation - a.reputation)[0];
    return who ? { who: who.id } : null;
  },
  valid: (c, b) => rank(c) >= 2 && actor(c, b.who)?.party_id === c.p.party_id,
  weightFn: (c) => 1 + (48 - (view(c)?.total ?? 48)) / 10,
  who: (c, b) => actor(c, b.who),
  title: (c, b) => `${actor(c, b.who)!.name} monta a oposição interna`,
  text: (c, b) => `${actor(c, b.who)!.name} juntou descontentes do ${acr(c)} e lançou uma ala chamada "Renovar por Dentro". O alvo é a sua presidência. Seu apoio interno está em ${Math.round(view(c)?.total ?? 40)} de 100, e o grupo sabe disso.`,
  opts: [
    { id: "compor", label: "Chamar para a direção e dividir decisões", hint: "Acalma; você perde um pouco do comando", tone: "safe", run: (c, b, fx) => {
      const who = actor(c, b.who)!;
      const m = [...c.ctx.t.memberships.values()].find((x) => x.person_id === who.id && x.status === "ATIVA");
      if (m && m.role === "MEMBRO") {
        m.role = "DIRIGENTE";
        c.ctx.save("memberships", m);
      }
      fx.rel(who.id, 16);
      fx.capital(-3);
      fx.internal(4, { text: `${who.name} entrou na direção` });
      return `${who.name} agora tem sala, voto e cargo. A ala continua existindo, só que do seu lado da mesa.`;
    } },
    { id: "disputar", label: "Percorrer os diretórios e disputar cada grupo", hint: "Cansa; pode virar o jogo", tone: "bold", cost: () => ({ energy: 20 }), run: (c, b, fx) => {
      fx.rel(String(b.who), -8);
      if (c.roll(0.4 + c.charisma * 0.4)) {
        fx.internal(7, { text: "Rodada pelos diretórios" });
        return "Uma semana de estrada, plenária por plenária. A ala perdeu metade das assinaturas.";
      }
      fx.internal(1.5);
      return "Você falou para salas meio vazias. O outro grupo tinha passado na véspera.";
    } },
    { id: "ignorar", label: "Ignorar", tone: "neutral", run: (c, _b, fx) => {
      fx.internal(-4, { text: "Oposição interna cresceu" });
      if (c.roll(0.6)) fx.schedule("rebeliao_interna", [20, 45], { via: "oposicao" });
      return "A ala fez a primeira reunião com cem pessoas. Já se fala em moção.";
    } },
  ],
  fallback: "ignorar",
});

// ------------------------------------------------------------------ fechar a chapa

/** Cargo ainda sem nome na chapa e a pessoa mais forte para ele. */
function openSlot(c: StoryCtx): { office: OfficeCode; who: PersonRow; year: number } | null {
  const level = partyPostOf(c.ctx.s, c.p, c.st)?.level;
  const e = [...c.ctx.t.elections.values()].filter((x) => x.status !== "ENCERRADA" && c.date <= x.calendar.conventionEnd).sort((a, b) => a.year - b.year)[0];
  if (!level || !e || diffDays(e.calendar.conventionStart, c.date) > 200) return null;
  const named = slateView(c.ctx, c.p, c.st);
  const busy = new Set(named.map((x) => x.id));
  const people = members(c).filter((x) => !busy.has(x.id));
  for (const office of slateOffices(level)) {
    if (OFFICES[office].election !== e.kind || named.some((x) => x.office === office)) continue;
    // na chapa de prefeito de uma direção estadual há centenas de cidades: aqui, só a da própria cidade
    if (office === "PREFEITO" && level !== "PRES_MUNICIPAL") continue;
    const who = people
      .filter((x) => (office === "GOVERNADOR" || office === "SENADOR" ? x.uf === c.p.uf : true) && Number(c.date.slice(0, 4)) - x.birth_year > OFFICES[office].minAge)
      .map((x) => ({ x, s: x.reputation + x.visibility * 0.4 - Math.abs((x.office_code ? OFFICES[x.office_code].rank : 1) - OFFICES[office].rank) * 6 }))
      .sort((a, b) => b.s - a.s)[0]?.x;
    if (who) return { office, who, year: e.year };
  }
  return null;
}

const fechar_chapa = ev({
  id: "fechar_chapa",
  kind: "DECISAO",
  tags: ["PARTIDO", "ELEICAO"],
  family: "comando_eleicao",
  cooldown: 25,
  max: 24,
  expires: 6,
  weight: 1.6,
  when: (c) => {
    const slot = rank(c) >= 2 ? openSlot(c) : null;
    return slot ? { office: slot.office, who: slot.who.id, year: slot.year } : null;
  },
  valid: (c, b) => rank(c) >= 2 && actor(c, b.who)?.party_id === c.p.party_id,
  who: (c, b) => actor(c, b.who),
  title: (c, b) => `Falta um nome para ${officeWord(String(b.office) as OfficeCode, c.p.uf)}`,
  text: (c, b) => {
    const who = actor(c, b.who)!;
    const office = String(b.office) as OfficeCode;
    return `As convenções de ${b.year} estão chegando e o ${acr(c)} ainda não tem nome fechado para ${officeWord(office, who.uf)}${OFFICES[office].scope === "BR" ? "" : ` em ${geoName(raceGeoFor(who, office), c.ctx.s)}`}. A executiva ${directory(c)?.adj ?? "municipal"} sugere ${who.name}, com reputação de ${Math.round(who.reputation)}. A decisão é da presidência.`;
  },
  opts: [
    { id: "fechar", label: "Fechar com esse nome", hint: "Entra na sua chapa", tone: "safe", run: (c, b, fx) => {
      const who = actor(c, b.who)!;
      const r = addToSlate(c.ctx, c.p, c.st, who, String(b.office) as OfficeCode);
      if (r.ok) fx.internal(1, { uf: who.uf, group: who.office_code ? "MANDATO" : "BASE" });
      return r.message;
    } },
    { id: "eu", label: "Pôr o seu próprio nome", hint: "Os outros grupos vão comentar", tone: "risky", run: (c, b, fx) => {
      const r = addToSlate(c.ctx, c.p, c.st, c.p, String(b.office) as OfficeCode);
      if (r.ok) fx.internal(-2, { group: "BASE", text: "Você se indicou para a chapa" });
      return r.message;
    } },
    { id: "previas", label: "Abrir prévias entre os filiados", hint: "Democrático; você não controla o resultado", tone: "bold", cost: () => ({ energy: 8 }), run: (_c, _b, fx) => {
      fx.internal(2.5, { group: "MILITANCIA", text: "Prévias abertas aos filiados" });
      return "Inscrições abertas. A militância gostou de votar, e a convenção vai decidir com base no resultado.";
    } },
    { id: "depois", label: "Deixar para a convenção", tone: "neutral", run: (_c, _b, fx) => {
      fx.internal(-0.5);
      return "O lugar segue vazio. Quando a presidência não decide, a convenção decide por ela.";
    } },
  ],
  fallback: "depois",
});

/** Uma vez por mandato na direção: explica onde estão os poderes de quem acabou de assumir. */
const primeira_reuniao = ev({
  id: "primeira_reuniao_direcao",
  kind: "INFO",
  tags: ["PARTIDO"],
  blocking: true,
  cooldown: 20,
  max: 3,
  weight: 4,
  // uma vez em cada nível: município, estado e país
  when: (c) => (rank(c) >= 2 && !c.flag(`direcao_vista:${rank(c)}`) ? {} : null),
  title: (c) => `Primeira reunião da sua executiva ${directory(c)?.adj ?? ""}`.trim(),
  text: (c) => {
    const d = directory(c)!;
    const v = view(c);
    return `Mesa comprida, café forte e todo mundo de olho em você. A partir de agora, a posição do ${acr(c)} ${d.place} sai desta sala: quem entra na executiva, quem vai para a chapa e como a bancada vota. ${v ? `Seu apoio interno é de ${Math.round(v.total)} de 100, dividido entre ${GROUP_LABEL.MANDATO.toLowerCase()}, ${GROUP_LABEL.BASE.toLowerCase()}, militância e juventude.` : ""} Tudo fica na página do partido, em "Comando do partido".`;
  },
  opts: [
    { id: "ok", label: "Começar os trabalhos", run: (c, _b, fx) => {
      fx.flag(`direcao_vista:${rank(c)}`, c.date);
      return `Ata aprovada. ${c.p.office_code ? "Agora são duas agendas: a do mandato e a do partido." : `O partido em ${rank(c) === 2 ? city(c) : rank(c) === 3 ? UF_BY_CODE[c.p.uf].name : "todo o país"} espera por você.`}`;
    } },
  ],
  fallback: "ok",
});

export const DIRECTION_EVENTS: EventDef[] = [primeira_reuniao, linha_do_partido, crise_diretorio, estado_insatisfeito, juventude_espaco, pauta_grupo, oposicao_interna, fechar_chapa];
