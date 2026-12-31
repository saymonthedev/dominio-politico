import type { Rng } from "./rng";

/** Nomes procedurais. Combinações genéricas; nomes de figuras políticas reais são evitados pela moderação. */
const FIRST = [
  "Ana", "Beatriz", "Camila", "Daniela", "Eduarda", "Fernanda", "Gabriela", "Helena", "Isabela", "Joana",
  "Karina", "Larissa", "Mariana", "Natália", "Patrícia", "Raquel", "Sabrina", "Tatiana", "Vanessa", "Yasmin",
  "Adriana", "Bruna", "Cláudia", "Débora", "Elaine", "Flávia", "Glória", "Ingrid", "Jéssica", "Lívia",
  "André", "Bruno", "Carlos", "Diego", "Eduardo", "Fábio", "Gustavo", "Henrique", "Igor", "João",
  "Leonardo", "Marcelo", "Nelson", "Otávio", "Paulo", "Rafael", "Sérgio", "Thiago", "Vinícius", "Wagner",
  "Alexandre", "Caio", "Davi", "Emerson", "Felipe", "Hugo", "Júlio", "Lucas", "Mateus", "Rodrigo",
  "Antônia", "Cecília", "Francisca", "Luana", "Rosana", "Simone", "Valéria", "Zilda", "Benedito", "Raimundo",
];

const LAST = [
  "Almeida", "Barbosa", "Cardoso", "Castro", "Correia", "Costa", "Dias", "Duarte", "Farias", "Fernandes",
  "Freitas", "Gomes", "Lacerda", "Lima", "Lopes", "Macedo", "Martins", "Medeiros", "Melo", "Monteiro",
  "Moraes", "Moreira", "Nascimento", "Nogueira", "Oliveira", "Pereira", "Pinheiro", "Queiroz", "Ramos", "Rezende",
  "Ribeiro", "Rocha", "Sampaio", "Santana", "Siqueira", "Soares", "Tavares", "Teixeira", "Valente", "Vasconcelos",
  "Viana", "Xavier", "Aragão", "Bezerra", "Brandão", "Cavalcanti", "Coutinho", "Figueiredo", "Guimarães", "Holanda",
  "Leal", "Magalhães", "Matos", "Nunes", "Paiva", "Prado", "Rangel", "Sales", "Toledo", "Uchoa",
];

/** Chaves já calculadas (a mesma pessoa é conferida muitas vezes). */
const KEYS = new Map<string, string>();

/** Como dois nomes são comparados: sem acento, maiúscula nem espaço sobrando ("Julio Rocha " e "Júlio Rocha" são o mesmo nome). */
export function nameKey(name: string): string {
  let key = KEYS.get(name);
  if (key === undefined) {
    key = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
    if (KEYS.size >= 60_000) KEYS.clear();
    KEYS.set(name, key);
  }
  return key;
}

/**
 * Nomes em uso, comparados pela chave. Os dados oficiais trazem nomes sem acento ou com espaço no fim, e na
 * comparação letra por letra um personagem inventado podia nascer com o nome de uma pessoa real.
 */
export class NameSet extends Set<string> {
  override add(name: string): this {
    return super.add(nameKey(name));
  }
  override has(name: string): boolean {
    return super.has(nameKey(name));
  }
  override delete(name: string): boolean {
    return super.delete(nameKey(name));
  }
}

export function generateName(rng: Rng): string {
  const first = rng.pick(FIRST);
  const a = rng.pick(LAST);
  if (rng.chance(0.35)) {
    let b = rng.pick(LAST);
    if (b === a) b = rng.pick(LAST);
    return `${first} ${a} ${b}`;
  }
  return `${first} ${a}`;
}

/**
 * O mesmo nome com um sobrenome do meio que o torne único no mundo: "Ana Pereira" vira, por
 * exemplo, "Ana Rocha Pereira". Serve para desfazer nomes repetidos sem trocar a pessoa de cara.
 */
export function distinctName(name: string, taken: ReadonlySet<string>, rng: Rng): string {
  const [first, ...rest] = name.split(" ");
  const start = rng.int(0, LAST.length - 1);
  for (let i = 0; i < LAST.length; i++) {
    const mid = LAST[(start + i) % LAST.length];
    if (rest.includes(mid)) continue;
    const next = [first, mid, ...rest].join(" ");
    if (!taken.has(next)) return next;
  }
  for (let i = 0; i < LAST.length * LAST.length; i++) {
    const a = LAST[(start + i) % LAST.length];
    const b = LAST[Math.floor(i / LAST.length)];
    if (a === b || rest.includes(a) || rest.includes(b)) continue;
    const next = [first, a, b, ...rest].join(" ");
    if (!taken.has(next)) return next;
  }
  return `${name} ${start + 2}`;
}

/** Um nome que ainda ninguém usa no mundo (sorteia de novo e, se preciso, ganha um sobrenome do meio). */
export function freshName(rng: Rng, taken: ReadonlySet<string>): string {
  let name = generateName(rng);
  for (let i = 0; i < 30 && taken.has(name); i++) name = generateName(rng);
  return taken.has(name) ? distinctName(name, taken, rng) : name;
}

export const PROFESSIONS = [
  { id: "professor", label: "professor(a)", income: 6500, competence: 0.08, charisma: 0.03 },
  { id: "advogado", label: "advogado(a)", income: 12000, competence: 0.1, charisma: 0.04 },
  { id: "medico", label: "médico(a)", income: 22000, competence: 0.1, charisma: 0.02 },
  { id: "empresario", label: "empresário(a)", income: 18000, competence: 0.06, charisma: 0.05 },
  { id: "sindicalista", label: "sindicalista", income: 5500, competence: 0.04, charisma: 0.1 },
  { id: "comunicador", label: "comunicador(a)", income: 9000, competence: 0.03, charisma: 0.12 },
  { id: "policial", label: "policial", income: 8000, competence: 0.05, charisma: 0.06 },
  { id: "agricultor", label: "produtor(a) rural", income: 10000, competence: 0.05, charisma: 0.05 },
  { id: "servidor", label: "servidor(a) público(a)", income: 9500, competence: 0.08, charisma: 0.02 },
  { id: "pastor", label: "líder religioso(a)", income: 6000, competence: 0.03, charisma: 0.12 },
  { id: "economista", label: "economista", income: 15000, competence: 0.12, charisma: 0.01 },
  { id: "estudante", label: "estudante", income: 1800, competence: 0.02, charisma: 0.06 },
  { id: "engenheiro", label: "engenheiro(a)", income: 14000, competence: 0.1, charisma: 0.02 },
  { id: "autonomo", label: "trabalhador(a) autônomo(a)", income: 3500, competence: 0.03, charisma: 0.07 },
] as const;

export type ProfessionId = (typeof PROFESSIONS)[number]["id"];

export function profession(id: string) {
  return PROFESSIONS.find((p) => p.id === id) ?? PROFESSIONS[PROFESSIONS.length - 1];
}

export const ORIGINS = [
  { id: "periferia", label: "periferia urbana", savings: 4000, assets: 15000, reach: 0.02 },
  { id: "classe_media", label: "classe média urbana", savings: 25000, assets: 280000, reach: 0.02 },
  { id: "interior", label: "interior do estado", savings: 12000, assets: 150000, reach: 0.03 },
  { id: "elite", label: "família tradicional da elite local", savings: 120000, assets: 1500000, reach: 0.05 },
  { id: "rural", label: "zona rural", savings: 8000, assets: 200000, reach: 0.02 },
] as const;

export function origin(id: string) {
  return ORIGINS.find((o) => o.id === id) ?? ORIGINS[1];
}
