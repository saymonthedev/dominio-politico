import { addDays, formatDatePt } from "../../calendar";
import { cityName } from "../../cities";
import { cityIndicators, INDICATOR_AREAS, type IndicatorArea } from "../../economia-local";
import { bumpTie, governorMandate, INDICATOR_AREA, investInCity, tieOf, weakestArea } from "../../governador";
import { budgetView } from "../../orcamento";
import { ufOfMunicipality } from "../../geo";
import { cityChoices } from "../../forca";
import type { StoryCtx } from "../context";
import type { Binding } from "../types";
import { ev } from "./cotidiano";

/**
 * O governador nas cidades (governador.ts): o que se vê na visita, a prefeitura que pede socorro e os
 * prefeitos que reclamam. Quem fala é a prefeitura, como instituição, ou gente da cidade.
 */

const isGovernor = (c: StoryCtx) => !!governorMandate(c.ctx, c.p.id);
const cityOk = (c: StoryCtx, id: unknown) => isGovernor(c) && ufOfMunicipality(String(id)) === governorMandate(c.ctx, c.p.id)!.geo;
const nameOf = (c: StoryCtx, b: Binding) => cityName(c.ctx.s, String(b.city)) ?? "a cidade";
const areaOf = (b: Binding) => String(b.area) as IndicatorArea;
const areaLabel = (b: Binding) => INDICATOR_AREAS[areaOf(b)].toLowerCase();

/** O que a comitiva encontrou, conforme o ponto mais fraco da cidade. */
const SCENE: Record<IndicatorArea, string[]> = {
  infra: [
    "Uma rua inteira de barro vermelho, com esgoto correndo na frente das casas. Uma moradora mostra a marca da última enchente na parede da sala.",
    "A ponte que liga dois bairros está interditada há meses. As crianças dão a volta de quatro quilômetros para chegar à escola.",
    "A água chega dia sim, dia não. Os moradores enchem baldes na sua frente e perguntam quando isso acaba.",
  ],
  saude: [
    "O hospital regional tem macas no corredor e um raio-x parado por falta de peça. Uma enfermeira segura o seu braço: \"não some depois da foto, não\".",
    "O posto fechou às 11h porque o único médico foi atender em outra cidade. A fila ficou, e olhou para você.",
    "A ambulância da cidade está no conserto. A paciente de hemodiálise vai de carona, três vezes por semana, até a cidade vizinha.",
  ],
  educacao: [
    "A escola estadual tem goteira na biblioteca e quadra sem cobertura. A diretora mostra a lista de pedidos dos últimos cinco anos.",
    "Falta professor de matemática desde março. Os alunos fizeram um cartaz: \"a gente também quer passar\".",
    "O ônibus escolar quebra toda semana. Metade da turma da zona rural chega depois do recreio, quando chega.",
  ],
};

const gov_visita = ev({
  id: "gov_visita",
  kind: "DECISAO",
  tags: ["MANDATO", "COMUNIDADE"],
  chained: true,
  cooldown: 5,
  expires: 5,
  when: (c, d) => (d && cityOk(c, d.city) ? { city: String(d.city), area: String(d.area), cena: c.rng.int(0, 2) } : null),
  valid: (c, b) => cityOk(c, b.city),
  title: (c, b) => `O que a visita a ${nameOf(c, b)} mostrou`,
  text: (c, b) => `${SCENE[areaOf(b)][Number(b.cena) || 0]} A equipe confirma: ${areaLabel(b)} é o ponto mais fraco de ${nameOf(c, b)} (nota ${cityIndicators(c.ctx.s, String(b.city))[areaOf(b)]} de 100). Tem câmera ligada e microfone aberto.`,
  opts: [
    { id: "prometer", label: "Prometer investimento em até 120 dias", hint: "Sobe agora; se não cumprir, cai mais", tone: "risky", run: (c, b, fx) => {
      const tie = tieOf(c.ctx, c.p, c.st, String(b.city));
      tie.promise = { area: areaOf(b), until: addDays(c.date, 120) };
      tie.ask = areaOf(b);
      bumpTie(c.ctx, c.p, c.st, String(b.city), 6);
      fx.approval(0.8, `Prometeu investir em ${nameOf(c, b)}`);
      fx.reach(0.004);
      return `"Eu volto aqui com a obra." A praça aplaudiu, e a prefeitura anotou a data: ${formatDatePt(tie.promise.until)}. Use "Anunciar investimento do estado" para cumprir.`;
    } },
    { id: "ja", label: "Liberar um pequeno investimento na hora", hint: "1% da verba do ano; resolve o mais urgente", tone: "safe", requires: (c) => ((budgetView(c.ctx, c.p, c.st)?.left ?? 0) > 0 ? null : "A verba do ano já acabou."), run: (c, b, fx) => {
      const r = investInCity(c.ctx, c.p, c.st, String(b.city), INDICATOR_AREA[areaOf(b)], "PEQUENO", (delta, cause) => fx.approval(delta, cause));
      fx.visibility(1);
      return `Você ligou para o palácio ali mesmo, no viva-voz: R$ ${r.amount.toLocaleString("pt-BR")} para ${areaLabel(b)} em ${r.name}. O vídeo rodou o estado.`;
    } },
    { id: "ouvir", label: "Ouvir tudo e dizer a verdade: não há verba agora", hint: "Reputação; a cidade esperava mais", tone: "neutral", run: (c, b, fx) => {
      fx.reputation(1.2);
      bumpTie(c.ctx, c.p, c.st, String(b.city), -2);
      return "Você não prometeu o que não tinha. Uma parte da praça vaiou, outra respeitou. O pedido está registrado.";
    } },
    { id: "cobrar", label: "Cobrar a prefeitura na frente de todos", hint: "Divide a conta; azeda a relação", tone: "bold", run: (c, b, fx) => {
      bumpTie(c.ctx, c.p, c.st, String(b.city), -16);
      if (c.roll(0.35 + c.charisma * 0.35)) {
        fx.approval(0.7, `Cobrou a prefeitura de ${nameOf(c, b)}`);
        fx.visibility(2);
        return "\"Dinheiro do estado chegou aqui. Cadê?\" A pergunta virou manchete, e a prefeitura passou a semana se explicando.";
      }
      fx.approval(-0.6, `Bate-boca com a prefeitura de ${nameOf(c, b)}`);
      return "A cobrança soou como empurra-empurra. A manchete: \"Governo e prefeitura discutem; o problema continua\".";
    } },
  ],
  fallback: "ouvir",
});

/** Uma prefeitura pede socorro para um problema da cidade. */
const PLEA: Record<IndicatorArea, string> = {
  infra: "a chuva da semana levou o aterro da entrada da cidade, e os caminhões não passam",
  saude: "o hospital vai fechar a emergência no fim do mês se não chegar ajuda",
  educacao: "o telhado de uma escola caiu no fim de semana, e 400 alunos estão sem aula",
};

const gov_socorro = ev({
  id: "gov_socorro",
  kind: "DECISAO",
  tags: ["MANDATO"],
  weight: 2.2,
  cooldown: 75,
  expires: 6,
  when: (c) => {
    const m = governorMandate(c.ctx, c.p.id);
    if (!m || !c.ctx.s.cities?.size) return null;
    const list = cityChoices(c.ctx.s, m.geo, { limit: 30 }).map((x) => x.value).filter((id) => !c.s.municipios?.[id]?.promise);
    if (!list.length) return null;
    const city = c.rng.pick(list);
    return { city, area: weakestArea(c.ctx, city) };
  },
  valid: (c, b) => cityOk(c, b.city),
  title: (c, b) => `${nameOf(c, b)} pede socorro ao estado`,
  text: (c, b) => `A prefeitura de ${nameOf(c, b)} ligou para o seu gabinete: ${PLEA[areaOf(b)]}. O município diz que não tem caixa e pede verba do estado ainda nesta semana.`,
  opts: [
    { id: "verba", label: "Liberar verba (3% do ano)", hint: "Resolve e aproxima; pesa no orçamento", tone: "safe", run: (c, b, fx) => {
      tieOf(c.ctx, c.p, c.st, String(b.city)).ask = areaOf(b);
      const r = investInCity(c.ctx, c.p, c.st, String(b.city), INDICATOR_AREA[areaOf(b)], "MEDIO", (delta, cause) => fx.approval(delta, cause));
      return `R$ ${r.amount.toLocaleString("pt-BR")} liberados em 48 horas. A prefeitura de ${r.name} agradeceu em nota, e o conserto começou antes do fim da semana.${r.over > 0 ? " A conta passou do orçamento do ano." : ""}`;
    } },
    { id: "equipe", label: "Mandar técnicos e máquinas do estado", hint: "Mais barato; ajuda um pouco", tone: "neutral", cost: () => ({ energy: 8 }), run: (c, b, fx) => {
      bumpTie(c.ctx, c.p, c.st, String(b.city), 6);
      if (c.roll(0.45 + c.competence * 0.35)) {
        fx.approval(0.5, `Socorreu ${nameOf(c, b)}`);
        return "Em três dias, a equipe do estado montou uma solução provisória que funcionou. Barato e bem feito.";
      }
      return "A equipe foi, olhou, fotografou e deixou um relatório. Ajudou, mas a cidade esperava mais.";
    } },
    { id: "negar", label: "Dizer que cada um cuida do seu orçamento", hint: "Poupa verba; a cidade não esquece", tone: "bold", run: (c, b, fx) => {
      bumpTie(c.ctx, c.p, c.st, String(b.city), -15);
      fx.approval(-0.7, `Negou ajuda a ${nameOf(c, b)}`);
      return "O estado guardou o dinheiro, e a prefeitura guardou o seu nome. A foto do problema rodou os jornais da região.";
    } },
  ],
  fallback: "equipe",
});

/** Prefeituras distantes se juntam para reclamar. */
const gov_prefeitos_reclamam = ev({
  id: "gov_prefeitos_reclamam",
  kind: "DECISAO",
  tags: ["MANDATO", "IMPRENSA"],
  weight: 2.4,
  cooldown: 150,
  expires: 6,
  when: (c) => {
    if (!isGovernor(c)) return null;
    const n = Object.values(c.s.municipios ?? {}).filter((t) => t.rel <= -15).length;
    return n >= 3 ? { n } : null;
  },
  title: () => "Prefeitos assinam uma carta contra o governo",
  text: (_c, b) => `${b.n} prefeituras divulgaram uma carta aberta: dizem que o governo do estado só aparece para foto e que o interior foi esquecido. A imprensa quer a sua resposta até o fim do dia.`,
  opts: [
    { id: "receber", label: "Receber todos no palácio", hint: "Acalma as prefeituras mais distantes", tone: "safe", cost: () => ({ energy: 12 }), run: (c, _b, fx) => {
      for (const [id, t] of Object.entries(c.s.municipios ?? {})) if (t.rel < 0) bumpTie(c.ctx, c.p, c.st, id, 10);
      fx.capital(-2);
      fx.reputation(0.8);
      return "Foram quatro horas de reunião, café forte e nenhuma promessa solta. Na saída, o tom já era outro.";
    } },
    { id: "numeros", label: "Responder com o que o estado já investiu", hint: "Convence se houver investimento para mostrar", tone: "neutral", run: (c, _b, fx) => {
      const invested = Object.values(c.s.municipios ?? {}).reduce((a, t) => a + (t.invested ?? 0), 0);
      if (invested > 0 && c.roll(0.6)) {
        fx.approval(0.6, "Mostrou o que o estado investiu nas cidades");
        return `Você publicou a lista: R$ ${invested.toLocaleString("pt-BR")} nas cidades. A carta perdeu força em dois dias.`;
      }
      fx.approval(-0.8, "Prefeitos reclamam do governo do estado");
      return "A lista era curta, e os prefeitos trouxeram outra, com o que falta. A deles era maior.";
    } },
    { id: "ignorar", label: "Tratar como disputa política", tone: "bold", run: (c, _b, fx) => {
      for (const [id, t] of Object.entries(c.s.municipios ?? {})) if (t.rel < 0) bumpTie(c.ctx, c.p, c.st, id, -6);
      fx.approval(-1.2, "Ignorou a carta dos prefeitos");
      fx.standing(1);
      return "\"É coisa de adversário.\" Uma parte era. A outra parte leu a declaração e assinou a próxima carta.";
    } },
  ],
  fallback: "numeros",
});

export const GOVERNOR_EVENTS = [gov_visita, gov_socorro, gov_prefeitos_reclamam];
