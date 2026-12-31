import { formatDatePt } from "../../calendar";
import { closeVersion } from "../../crise";
import type { EventDef } from "../def";
import { localOutlet } from "../world";

/**
 * O que acontece depois da entrevista (crise.ts): a versão gravada é confrontada com um depoimento, a
 * imprensa retoma o caso e o partido cobra explicações; ou ninguém desmente, e o assunto morre.
 */

const versionOf = (c: Parameters<EventDef["when"]>[0], id: unknown) => c.s.crise?.versions.find((v) => v.id === id && v.status === "DE_PE") ?? null;

const crise_testemunha: EventDef = {
  id: "crise_testemunha",
  kind: "DECISAO",
  tags: ["BASTIDORES", "IMPRENSA"],
  chained: true,
  expires: 5,
  when: (c, d) => {
    const v = versionOf(c, d?.version);
    if (!v) return null;
    return { version: v.id, on: v.on, quote: v.quote, topic: v.topic, outlet: localOutlet(c.rng), inv: v.inv ?? "" };
  },
  render: (c, b) => ({
    title: "Uma testemunha desmente a sua versão",
    text: `Em ${formatDatePt(String(b.on))}, numa entrevista sobre ${b.topic}, você disse: ${b.quote} Agora, uma testemunha contou ao ${b.outlet} que houve um encontro reservado. A imprensa põe as duas versões lado a lado, e o caso voltou às manchetes.`,
    choices: [
      { id: "reconhecer", label: "Reconhecer o encontro e se desculpar", hint: "Perde agora, mas encerra a contradição", tone: "safe" },
      ...(c.party ? [{ id: "partido", label: "Explicar primeiro à direção do partido", hint: "O partido não é pego de surpresa; a imprensa, sim, reclama", tone: "neutral" as const, cost: { energy: 8 } }] : []),
      { id: "manter", label: "Manter a versão", hint: "Se houver prova do encontro, fica muito pior", tone: "risky" },
      { id: "silencio", label: "Não comentar", hint: "A contradição fica sem resposta", tone: "neutral" },
    ],
  }),
  resolve: (c, b, choice, fx) => {
    const inv = b.inv ? c.ctx.t.investigations.get(String(b.inv)) : undefined;
    const up = (v: number, cause: string) => fx.scandal(v, { source: "REPORTAGEM", cause });
    const guilty = !!inv?.act_ids.length || [...c.ctx.t.illicit_acts.values()].some((a) => a.person_id === c.p.id);
    const charge = () => {
      if (c.party) fx.schedule("crise_partido_cobra", [3, 8], {});
    };
    if (choice === "partido") {
      fx.energy(-8);
      closeVersion(c.st, String(b.version), "DESMENTIDA", c.date);
      up(8, "Depoimento desmentiu a sua entrevista");
      fx.standing(-2);
      fx.reputation(-2);
      return "Você sentou com a direção antes de falar com a imprensa. O partido não gostou do que ouviu, mas agradeceu por não descobrir pelo jornal. Lá fora, a contradição rendeu dois dias de manchete.";
    }
    if (choice === "reconhecer") {
      closeVersion(c.st, String(b.version), "DESMENTIDA", c.date);
      up(5, "Você reconheceu o encontro que tinha negado");
      fx.reputation(-3);
      charge();
      return "Você admitiu o encontro e pediu desculpas pela omissão. Doeu, e muita gente deixou de acreditar em você, mas a história parou de crescer.";
    }
    if (choice === "manter") {
      if (c.roll(guilty ? 0.25 : 0.75)) {
        closeVersion(c.st, String(b.version), "MANTIDA", c.date);
        up(3, "Palavra contra palavra: um depoimento contra a sua entrevista");
        fx.reputation(-1);
        return "Você manteve cada palavra. Sem registro do encontro, ficou palavra contra palavra, e a imprensa seguiu em frente.";
      }
      closeVersion(c.st, String(b.version), "DESMENTIDA", c.date);
      up(16, "Prova do encontro derrubou a sua versão");
      fx.reputation(-6);
      if (inv && !inv.outcome) {
        inv.evidence = Math.min(1, inv.evidence + 0.08);
        inv.evidences.push({ on: c.date, description: "Depoimento sobre encontro reservado, com registro de entrada", strength: 0.08 });
        c.ctx.save("investigations", inv);
      }
      charge();
      return "No dia seguinte apareceu o registro de entrada do prédio, com o seu nome. A entrevista passou a tocar em todo lugar, ao lado da prova.";
    }
    closeVersion(c.st, String(b.version), "DESMENTIDA", c.date);
    up(10, "Depoimento desmentiu a sua entrevista, sem resposta sua");
    fx.reputation(-3);
    charge();
    return "Você não comentou. As duas versões ficaram lado a lado, e só uma delas tinha testemunha.";
  },
  fallback: "silencio",
};

const crise_partido_cobra: EventDef = {
  id: "crise_partido_cobra",
  kind: "DECISAO",
  tags: ["PARTIDO", "BASTIDORES"],
  chained: true,
  expires: 5,
  when: (c) => (c.party ? { party: c.party.acronym } : null),
  render: (c, b) => ({
    title: `O ${b.party} cobra explicações`,
    text: `A direção do ${b.party} chamou você para uma reunião a portas fechadas. Depois do depoimento, há filiados pedindo distância do caso, e a pergunta na mesa é uma só: ainda há mais alguma coisa para aparecer?`,
    choices: [
      { id: "abrir", label: "Contar tudo o que há", hint: "Custa prestígio, mas a direção ajuda a segurar a crise", tone: "safe" },
      { id: "garantir", label: "Garantir que não há mais nada", hint: "Se houver, a cobrança volta em dobro", tone: "bold" },
      { id: "afastar", label: "Oferecer se afastar das funções no partido por um tempo", hint: "Perde espaço e tira o caso de cima da legenda", tone: "neutral" },
    ],
  }),
  resolve: (c, b, choice, fx) => {
    if (choice === "abrir") {
      fx.standing(-3);
      fx.capital(-2);
      fx.scandal(-4, { source: "RESPOSTA", cause: `A direção do ${b.party} ajudou a conter o caso` });
      return `A reunião foi dura. Sabendo de tudo, a direção do ${b.party} combinou uma linha de resposta e escalou gente para segurar a pressão.`;
    }
    if (choice === "afastar") {
      fx.standing(-7);
      fx.scandal(-7, { source: "RESPOSTA", cause: `Você se afastou das funções no ${b.party}` });
      return `Você deixou as funções de direção até o caso esfriar. O gesto foi bem recebido, e o seu lugar na mesa não ficou vazio por muito tempo.`;
    }
    const hidden = [...c.ctx.t.illicit_acts.values()].some((a) => a.person_id === c.p.id && !a.discovered);
    if (hidden && c.roll(0.55)) {
      fx.standing(-9);
      fx.scandal(4, { source: "REPORTAGEM", cause: "Novo documento apareceu dias depois de você garantir que não havia mais nada" });
      return `Você deu a sua palavra. Quatro dias depois surgiu outro documento, e quem tinha defendido você na reunião não atende mais o telefone.`;
    }
    fx.standing(-1);
    return `Você deu a sua palavra, e a direção do ${b.party} decidiu esperar. Por enquanto, ninguém fala em afastamento.`;
  },
  fallback: "garantir",
};

const crise_versao_vale: EventDef = {
  id: "crise_versao_vale",
  kind: "INFO",
  tags: ["IMPRENSA"],
  chained: true,
  when: (c, d) => {
    const v = versionOf(c, d?.version);
    return v ? { version: v.id, on: v.on, topic: v.topic } : null;
  },
  render: (_c, b) => ({
    title: "Sua versão ficou de pé",
    text: `Semanas depois da entrevista de ${formatDatePt(String(b.on))} sobre ${b.topic}, ninguém apareceu para desmentir você. Os repórteres foram atrás de outra história.`,
    choices: [{ id: "ok", label: "Seguir em frente" }],
  }),
  resolve: (c, b, _choice, fx) => {
    closeVersion(c.st, String(b.version), "MANTIDA", c.date);
    fx.scandal(-3, { source: "TEMPO", cause: "Ninguém desmentiu a sua entrevista" });
    return "Sem contradição, o assunto perdeu a graça.";
  },
};

export const CRISIS_EVENTS: EventDef[] = [crise_testemunha, crise_partido_cobra, crise_versao_vale];
