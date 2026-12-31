"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { geoArea, geoMercator, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import type { Topology } from "topojson-specification";
import { distinctColors, MAP_NONE, mixColors } from "@/lib/map-colors";
import { UF_IBGE } from "@/lib/startpoints";
import type { VoteMapData, VoteMapPlace } from "@/lib/vote-map";

const W = 640;
const H = 620;
/** Lugares na lista antes de "ver todos". */
const TOP = 10;
const CODE_TO_UF: Record<string, string> = Object.fromEntries(Object.entries(UF_IBGE).map(([uf, c]) => [c, uf]));
const num = (v: number) => Math.round(v).toLocaleString("pt-BR");
const pct = (v: number, d = 1) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d })}%`;

/** Algumas malhas trazem anéis invertidos: o d3 desenharia "o mundo menos a cidade". */
function fixWinding<T extends Feature<Geometry>>(f: T): T {
  const g = f.geometry;
  const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
  for (const poly of polys) if (geoArea({ type: "Polygon", coordinates: poly }) > 2 * Math.PI) poly.forEach((r) => r.reverse());
  return f;
}

const PLACE = {
  BR: { one: "estado", many: "os", list: "estados", the: "O estado", loyal: "o mais fiel", em: "no país" },
  UF: { one: "cidade", many: "as", list: "cidades", the: "A cidade", loyal: "a mais fiel", em: "no estado" },
  CIDADE: { one: "bairro", many: "os", list: "bairros", the: "O bairro", loyal: "o mais fiel", em: "na cidade" },
} as const;

/**
 * Onde saíram os votos (sugestão do jogador João Vitor): o mapa pinta quem venceu em cada lugar ou a força
 * de um nome, e a lista mostra os votos por estado, cidade ou bairro.
 */
export function VoteMap({ data }: { data: VoteMapData }) {
  const { cands, places, scope } = data;
  const colors = useMemo(() => distinctColors(cands.map((c) => c.color)), [cands]);
  // -1: quem venceu em cada lugar; senão, o nome escolhido
  const [view, setView] = useState(data.list ? 0 : data.me >= 0 ? data.me : -1);
  const [shapes, setShapes] = useState<{ box: string; areas: Array<{ id: string; d: string }> } | null>(null);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const byId = useMemo(() => new Map(places.map((p) => [p[0], p])), [places]);
  const words = PLACE[scope];

  useEffect(() => {
    if (scope === "CIDADE") return;
    let alive = true;
    fetch(scope === "BR" ? "/geo/brasil-uf.json" : `/geo/mun-${UF_IBGE[data.uf ?? ""]}.json`)
      .then((r) => r.json())
      .then((topo: Topology) => {
        if (!alive) return;
        const fc = feature(topo, topo.objects[Object.keys(topo.objects)[0]]) as unknown as FeatureCollection<Geometry, { id?: string; uf?: string }>;
        fc.features.forEach(fixWinding);
        const path = geoPath(geoMercator().fitExtent([[10, 10], [W - 10, H - 10]], fc));
        // a caixa do desenho acompanha a forma do estado: sem faixas vazias em cima e embaixo
        const [[x0, y0], [x1, y1]] = path.bounds(fc);
        setShapes({
          box: `${x0 - 10} ${y0 - 10} ${x1 - x0 + 20} ${y1 - y0 + 20}`,
          areas: fc.features.map((f) => ({ id: scope === "BR" ? CODE_TO_UF[f.properties.uf ?? ""] ?? String(f.properties.uf) : String(f.properties.id), d: path(f) ?? "" })),
        });
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [scope, data.uf]);

  const share = (p: VoteMapPlace, c: number) => (p[2] ? (p[3][c] / p[2]) * 100 : 0);
  const winnerOf = (p: VoteMapPlace) => p[3].reduce((best, v, i) => (v > p[3][best] ? i : best), 0);
  const range = useMemo(() => {
    if (view < 0) return { lo: 0, hi: 1 };
    const s = places.filter((p) => p[2] > 0).map((p) => (p[3][view] / p[2]) * 100).sort((a, b) => a - b);
    // sem os extremos, para uma cidade pequena fora da curva não apagar o resto do mapa
    return { lo: s[Math.floor(s.length * 0.04)] ?? 0, hi: s[Math.ceil(s.length * 0.96) - 1] ?? 1 };
  }, [places, view]);

  const fill = (p: VoteMapPlace | undefined): string => {
    if (!p || !p[2]) return MAP_NONE;
    if (view < 0) return colors[winnerOf(p)];
    const t = Math.max(0, Math.min(1, (share(p, view) - range.lo) / Math.max(0.01, range.hi - range.lo)));
    return mixColors("#f1e9d8", colors[view], 0.08 + 0.92 * t);
  };

  const ranked = useMemo(() => [...places].sort((a, b) => (view < 0 ? b[2] - a[2] : b[3][view] - a[3][view])), [places, view]);
  const maxRow = view < 0 ? 100 : Math.max(1, ranked[0]?.[3][view] ?? 1);
  const won = cands.map((_, i) => places.filter((p) => p[2] > 0 && winnerOf(p) === i).length);
  const me = data.me >= 0 ? cands[data.me] : null;
  const best = me ? [...places].filter((p) => p[2] > 0).sort((a, b) => b[3][data.me] - a[3][data.me])[0] : null;
  const strong = me ? [...places].filter((p) => p[3][data.me] >= 20).sort((a, b) => share(b, data.me) - share(a, data.me))[0] : null;
  const focus = byId.get(hover?.id ?? picked ?? "");

  const facts = (p: VoteMapPlace) => (
    <>
      <div className="map-tip__head">
        <b>{p[1]}</b>
        <span>{num(p[2])} válidos</span>
      </div>
      {p[3]
        .map((v, i) => ({ v, i }))
        .sort((a, b) => b.v - a.v)
        .filter((x, k) => k < 4 || x.i === data.me)
        .map(({ v, i }, k) => (
          <div key={cands[i].id} className={`map-tip__row${k === 0 && !data.list ? " win" : ""}`}>
            <i style={{ background: colors[i] }} />
            <span>{cands[i].me ? "Você" : cands[i].name}</span>
            <span className="v">
              {num(v)} · {pct(share(p, i))}
            </span>
          </div>
        ))}
    </>
  );

  const legend = (
    <ul className="vmap__legend">
      {cands.map((c, i) =>
        won[i] ? (
          <li key={c.id}>
            <i style={{ background: colors[i] }} /> {c.me ? "Você" : c.name}: {won[i]} {won[i] === 1 ? words.one : words.list}
          </li>
        ) : null,
      )}
    </ul>
  );

  return (
    <div className="vmap">
      {me && best && (
        <p className="vmap__lead">
          Você teve <b>{num(me.votes)} votos</b>. {words.the} que mais votou em você foi <b>{best[1]}</b>, com {num(best[3][data.me])}
          {strong && strong[0] !== best[0] ? (
            <>
              ; {words.loyal} foi <b>{strong[1]}</b>, onde você teve {pct(share(strong, data.me))} dos votos válidos
            </>
          ) : null}
          .
        </p>
      )}
      {!data.list && (
        <div className="vmap__views" role="group" aria-label="O que o mapa mostra">
          <button type="button" aria-pressed={view === -1} onClick={() => setView(-1)}>
            Quem venceu
          </button>
          {cands.map((c, i) => (
            <button type="button" key={c.id} aria-pressed={view === i} onClick={() => setView(i)} style={{ ["--c" as string]: colors[i] }}>
              <i /> {c.me ? "Você" : c.name}
            </button>
          ))}
        </div>
      )}
      <div className={`vmap__grid${scope === "CIDADE" ? " is-list" : ""}`}>
        {scope !== "CIDADE" && (
          <div className="vmap__map" ref={box}>
            {shapes ? (
              <svg viewBox={shapes.box} role="img" aria-label={view < 0 ? `Mapa de quem venceu em cada ${words.one}` : `Mapa da votação de ${cands[view].me ? "você" : cands[view].name} por ${words.one}`}>
                {shapes.areas.map((s) => (
                  <path
                    key={s.id}
                    d={s.d}
                    className={`vmap__area${picked === s.id ? " is-on" : ""}`}
                    fill={fill(byId.get(s.id))}
                    onClick={() => setPicked((p) => (p === s.id ? null : s.id))}
                    onPointerMove={(e) => {
                      if (e.pointerType === "touch") return;
                      const r = box.current!.getBoundingClientRect();
                      setHover({ id: s.id, x: e.clientX - r.left, y: e.clientY - r.top });
                    }}
                    onPointerLeave={() => setHover(null)}
                  />
                ))}
              </svg>
            ) : (
              <p className="vmap__wait">{failed ? "O mapa não carregou. A lista ao lado tem todos os lugares." : "Carregando o mapa…"}</p>
            )}
            {hover && focus && (
              <div className={`map-tip${hover.y < 170 ? " below" : ""}`} style={{ left: Math.max(125, Math.min(hover.x, (box.current?.clientWidth ?? 500) - 125)), top: hover.y }}>
                {facts(focus)}
              </div>
            )}
            {view < 0 ? (
              legend
            ) : (
              <div className="vmap__scale">
                <span>{pct(range.lo)}</span>
                <i style={{ background: `linear-gradient(90deg, ${mixColors("#f1e9d8", colors[view], 0.08)}, ${colors[view]})` }} />
                <span>{pct(range.hi)} dos votos válidos</span>
              </div>
            )}
          </div>
        )}
        <div className="vmap__list">
          {picked && focus && !hover && scope !== "CIDADE" && <div className="vmap__pick">{facts(focus)}</div>}
          {scope === "CIDADE" && view < 0 && legend}
          <p className="vmap__order">{view < 0 ? "Dos lugares com mais votos aos com menos" : cands[view].me ? "Onde você teve mais votos" : `Onde ${cands[view].name} teve mais votos`}</p>
          <ol className={view < 0 ? "is-plain" : undefined}>
            {(all ? ranked : ranked.slice(0, TOP)).map((p, i) => {
              const c = view < 0 ? winnerOf(p) : view;
              const v = view < 0 ? share(p, c) : p[3][c];
              return (
                <li key={p[0]}>
                  {view >= 0 && <span className="mono">{i + 1}º</span>}
                  <div>
                    <b>{p[1]}</b>
                    <small>{view < 0 ? `${cands[c].me ? "Você" : cands[c].name} (${cands[c].party})` : `${pct(share(p, c))} dos válidos`}</small>
                    <i>
                      <em style={{ width: `${(v / maxRow) * 100}%`, background: colors[c] }} />
                    </i>
                  </div>
                  <b className="mono">{view < 0 ? pct(share(p, c)) : num(p[3][c])}</b>
                </li>
              );
            })}
          </ol>
          {ranked.length > TOP && (
            <button type="button" className="vmap__all" onClick={() => setAll((v) => !v)} aria-expanded={all}>
              {all ? "Mostrar menos" : `Ver ${words.many} ${ranked.length} ${words.list}`}
            </button>
          )}
        </div>
      </div>
      <p className="muted small">
        {data.list ? `Seus votos ${words.em}, por ${words.one}.` : `Votos do ${data.round}º turno por ${words.one}.`} Cada nome rende mais onde mora, onde levou emenda, obra ou presença, e onde o partido dele é forte.
      </p>
    </div>
  );
}
