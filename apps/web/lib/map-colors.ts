/** Cores do mapa político (compartilhadas entre servidor e navegador). */
export const MAP_PALETTE = ["#4e79a7", "#f28e2b", "#e15759", "#59a14f", "#edc948", "#b07aa1", "#76b7b2", "#ff9da7", "#9c755f", "#3fb6d9"];
export const MAP_OTHERS = "#d9d2c3";
export const MAP_NONE = "#6b7280";

function hsl(hex: string): { h: number; s: number; l: number } {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: d, l: (max + min) / 2 };
}

/** Duas cores que se confundem no mapa: tom vizinho e claridade parecida. */
function alike(a: string, b: string): boolean {
  const x = hsl(a);
  const y = hsl(b);
  if (x.s < 0.12 || y.s < 0.12) return x.s < 0.12 && y.s < 0.12 && Math.abs(x.l - y.l) < 0.25;
  const dh = Math.min(Math.abs(x.h - y.h), 360 - Math.abs(x.h - y.h));
  return dh < 24 && Math.abs(x.l - y.l) < 0.28;
}

/** A cor de cada um no mapa: a do partido, trocada por uma da paleta quando já há outra parecida. */
export function distinctColors(wanted: string[]): string[] {
  const out: string[] = [];
  for (const c of wanted) {
    const own = /^#[0-9a-f]{6}$/i.test(c) ? c : MAP_PALETTE[0];
    const free = !out.some((x) => alike(x, own)) ? own : MAP_PALETTE.find((p) => !out.some((x) => alike(x, p)));
    out.push(free ?? own);
  }
  return out;
}

export function mixColors(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}
