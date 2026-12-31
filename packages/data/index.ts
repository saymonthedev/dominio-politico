/**
 * Snapshots reais (TSE, BCB, IBGE) de cada ponto de partida.
 * Gerados por scripts/import-snapshot/*. Importações estáticas para que o
 * bundler inclua os arquivos nas funções serverless.
 */
import type { BairrosFile, CityBase, LocalEconomyFile, Snapshot } from "@dp/engine";

const loaders: Record<number, () => Promise<{ default: unknown }>> = {
  2002: () => import("../../data/snapshot-2002.json"),
  2006: () => import("../../data/snapshot-2006.json"),
  2010: () => import("../../data/snapshot-2010.json"),
  2014: () => import("../../data/snapshot-2014.json"),
  2018: () => import("../../data/snapshot-2018.json"),
  2022: () => import("../../data/snapshot-2022.json"),
  2026: () => import("../../data/snapshot-2026.json"),
};

export async function loadSnapshot(year: number): Promise<Snapshot> {
  const loader = loaders[year];
  if (!loader) throw new Error(`Não há snapshot para ${year}`);
  return (await loader()).default as Snapshot;
}

const cityLoaders: Record<number, () => Promise<{ default: unknown }>> = {
  2002: () => import("../../data/municipios-2002.json"),
  2006: () => import("../../data/municipios-2006.json"),
  2010: () => import("../../data/municipios-2010.json"),
  2014: () => import("../../data/municipios-2014.json"),
  2018: () => import("../../data/municipios-2018.json"),
  2022: () => import("../../data/municipios-2022.json"),
  2026: () => import("../../data/municipios-2026.json"),
};

/** Municípios reais no ponto de partida: prefeito, câmara, eleitorado e 2º turno presidencial. */
export async function loadCities(year: number): Promise<CityBase[]> {
  const loader = cityLoaders[year];
  if (!loader) throw new Error(`Não há dados municipais para ${year}`);
  return ((await loader()).default as { municipalities: CityBase[] }).municipalities;
}

/** Economia de cada estado e município em cada ponto de partida (IBGE e Tesouro Nacional). Ver scripts/build-economia.mjs. */
export async function loadEconomia(): Promise<LocalEconomyFile> {
  return (await import("../../data/economia.json")).default as unknown as LocalEconomyFile;
}

/** Bairros (ou distritos) de cada município com população e renda (IBGE, Censo 2022). Ver scripts/build-bairros.mjs. */
export async function loadBairros(): Promise<BairrosFile> {
  return (await import("../../data/bairros.json")).default as unknown as BairrosFile;
}
