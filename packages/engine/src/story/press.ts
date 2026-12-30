import { ofState, UF_BY_CODE } from "../geo";
import { partyPostOf, postRank } from "../partypost";
import { OFFICES } from "../ruleset";
import type { StoryCtx } from "./context";
import { localOutlet } from "./world";

/**
 * Quem procura o personagem: a imprensa cresce com a carreira (sugestão do jogador Khyu Araújo).
 * Vereador e liderança de bairro falam na rádio da cidade; deputado estadual, prefeito, secretário de
 * estado e presidente estadual de partido, nos veículos do estado; deputado federal, senador,
 * governador, ministro e presidente nacional de partido, na imprensa do país. Todos fictícios.
 */
export type PressLevel = 0 | 1 | 2;

export interface Press {
  level: PressLevel;
  /** nome do veículo, sem artigo */
  name: string;
  /** "a Rede Aurora", "o Canal Horizonte" */
  the: string;
  /** "da Rede Aurora", "do Canal Horizonte" */
  of: string;
  /** tv, rádio, jornal, portal (muda o jeito do convite) */
  kind: "RADIO" | "TV" | "JORNAL" | "PORTAL";
}

const NATIONAL: ReadonlyArray<[string, "a" | "o", Press["kind"]]> = [
  ["Rede Aurora", "a", "TV"],
  ["Canal Horizonte", "o", "TV"],
  ["Folha do Planalto", "a", "JORNAL"],
  ["Gazeta Nacional", "a", "JORNAL"],
  ["Portal Pauta", "o", "PORTAL"],
];
/** Afiliadas e edições estaduais dos veículos fictícios do jogo. */
const STATE: ReadonlyArray<[string, "a" | "o", Press["kind"]]> = [
  ["TV Aurora", "a", "TV"],
  ["Canal Horizonte", "o", "TV"],
  ["Rádio Pauta", "a", "RADIO"],
  ["Folha do Planalto, edição", "a", "JORNAL"],
];

/** Tamanho político do personagem para a imprensa: 0 cidade, 1 estado, 2 país. */
export function pressReach(c: StoryCtx): PressLevel {
  const { p, st, ctx } = c;
  const rank = p.office_code ? OFFICES[p.office_code].rank : 0;
  const post = postRank(partyPostOf(ctx.s, p, st)?.level);
  const pasta = c.s.secretaria?.office;
  const race = c.cand && c.phase !== "PRE" ? c.cand.office_code : null;
  if (rank >= OFFICES.DEP_FEDERAL.rank || post >= 4 || pasta === "PRESIDENTE" || race === "PRESIDENTE" || p.visibility >= 60) return 2;
  if (rank >= OFFICES.DEP_ESTADUAL.rank || post >= 3 || pasta === "GOVERNADOR" || race === "GOVERNADOR" || race === "SENADOR" || p.visibility >= 30) return 1;
  return 0;
}

function make(name: string, art: "a" | "o", kind: Press["kind"], level: PressLevel): Press {
  return { level, name, the: `${art} ${name}`, of: `d${art} ${name}`, kind };
}

/** Um veículo do tamanho do personagem; às vezes, um menor (quem é do país também fala na rádio da cidade). */
export function pressFor(c: StoryCtx, level: PressLevel = pressReach(c)): Press {
  const drop = c.rng.float();
  const at: PressLevel = level === 2 ? (drop < 0.68 ? 2 : drop < 0.9 ? 1 : 0) : level === 1 ? (drop < 0.72 ? 1 : 0) : 0;
  if (at === 2) {
    const [name, art, kind] = c.rng.pick([...NATIONAL]);
    return make(name, art, kind, 2);
  }
  if (at === 1 && UF_BY_CODE[c.p.uf]) {
    const [name, art, kind] = c.rng.pick([...STATE]);
    return make(`${name} ${ofState(c.p.uf)}`, art, kind, 1);
  }
  const name = localOutlet(c.rng);
  return make(name, "a", name.startsWith("TV") ? "TV" : "RADIO", 0);
}

/** Só veículos com programa ao vivo (entrevista de estúdio). */
export function pressOnAir(c: StoryCtx): Press {
  for (let i = 0; i < 6; i++) {
    const v = pressFor(c);
    if (v.kind === "TV" || v.kind === "RADIO") return v;
  }
  return make(localOutlet(c.rng), "a", "RADIO", 0);
}

/** Quanto a exposição rende: a TV do país alcança mais gente que a rádio da cidade. */
export const PRESS_BOOST: Record<PressLevel, number> = { 0: 1, 1: 1.6, 2: 2.4 };
