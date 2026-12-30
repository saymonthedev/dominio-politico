/**
 * Cena do presente de boas festas: a noite de Brasília com fogos sobre o Congresso (a marca do jogo) e a
 * caixa com a faixa dourada. A tampa, o brilho e os papéis picados têm classe própria: a página anima
 * quando o jogador abre. A mesma arte, parada, é a imagem do e-mail (public/imagens/presente-2027.jpg).
 */

/** Um fogo de artifício: raios em volta do centro, com as pontas em bolinhas. */
function Burst({ x, y, r, n, color, className }: { x: number; y: number; r: number; n: number; color: string; className?: string }) {
  const rays = Array.from({ length: n }, (_, i) => {
    const a = (Math.PI * 2 * i) / n;
    const long = i % 2 ? 0.72 : 1;
    const at = (k: number): [string, string] => [(x + Math.cos(a) * r * k * long).toFixed(1), (y + Math.sin(a) * r * k * long).toFixed(1)];
    return { from: at(0.32), to: at(0.86), dot: at(1) };
  });
  return (
    <g className={className} stroke={color} fill={color} strokeLinecap="round">
      {rays.map((k, i) => (
        <g key={i}>
          <line x1={k.from[0]} y1={k.from[1]} x2={k.to[0]} y2={k.to[1]} strokeWidth={i % 2 ? 1.6 : 2.2} opacity={i % 2 ? 0.55 : 0.95} />
          <circle cx={k.dot[0]} cy={k.dot[1]} r={i % 2 ? 1.6 : 2.3} stroke="none" opacity={i % 2 ? 0.7 : 1} />
        </g>
      ))}
    </g>
  );
}

const STARS: Array<[number, number, number]> = [[42, 40, 1.4], [96, 88, 1], [150, 30, 1.1], [214, 118, 1], [262, 44, 1.5], [318, 22, 1], [372, 96, 1.2], [430, 36, 1], [476, 120, 1.3], [520, 62, 1], [28, 132, 1.1], [540, 150, 1.2], [186, 70, 0.9], [350, 60, 0.9]];
/** papéis picados que saltam quando a caixa abre: [x, y, giro, cor] */
const CONFETTI: Array<[number, number, number, string]> = [
  [-118, -96, 24, "#f4d58d"], [-86, -138, -18, "#ffffff"], [-52, -108, 42, "#5fc793"], [-24, -156, 12, "#d4a53c"], [18, -146, -30, "#ffffff"], [46, -112, 20, "#8fb4ff"],
  [78, -142, -12, "#f4d58d"], [112, -98, 36, "#5fc793"], [-138, -52, -40, "#8fb4ff"], [136, -58, 14, "#ffffff"], [-70, -72, 8, "#d4a53c"], [66, -70, -26, "#d4a53c"],
];

export function GiftArt({ open = false, title }: { open?: boolean; title: string }) {
  return (
    <svg className={`giftart${open ? " is-open" : ""}`} viewBox="0 0 560 300" role="img" aria-label={title} preserveAspectRatio="xMidYMax slice">
      <defs>
        <linearGradient id="ga-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#081629" />
          <stop offset=".62" stopColor="#10284b" />
          <stop offset="1" stopColor="#1d3f70" />
        </linearGradient>
        <linearGradient id="ga-box" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fffdf8" />
          <stop offset="1" stopColor="#e6dcc6" />
        </linearGradient>
        <linearGradient id="ga-faixa" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f4d58d" />
          <stop offset="1" stopColor="#d4a53c" />
        </linearGradient>
        <radialGradient id="ga-glow">
          <stop offset="0" stopColor="#f4d58d" stopOpacity=".85" />
          <stop offset=".5" stopColor="#d4a53c" stopOpacity=".28" />
          <stop offset="1" stopColor="#d4a53c" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="560" height="300" fill="url(#ga-sky)" />
      {STARS.map(([x, y, r]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#fff" opacity=".6" />
      ))}
      <Burst className="giftart__fogo a" x={92} y={98} r={54} n={18} color="#f4d58d" />
      <Burst className="giftart__fogo b" x={462} y={84} r={62} n={20} color="#d4a53c" />
      <Burst className="giftart__fogo c" x={188} y={48} r={32} n={16} color="#ffffff" />
      {/* o Congresso ao fundo: torres, cúpula e cuia (desenho da marca do jogo) */}
      <g transform="translate(24 92) scale(8)" fill="#2b5290">
        <rect x="27.8" y="-6" width="3.4" height="28" rx=".4" />
        <rect x="32.8" y="-6" width="3.4" height="28" rx=".4" />
        <rect x="27.8" y="1.6" width="8.4" height="1.8" />
        <path d="M8 18.2h14a7 5 0 0 1-14 0z" />
        <path d="M42 22a7 5.6 0 0 1 14 0z" />
        <rect x="2" y="21.8" width="60" height="1.4" rx=".7" />
      </g>
      <rect y="272" width="560" height="28" fill="#0b1f3a" />
      <rect y="272" width="560" height="2" fill="#d4a53c" opacity=".55" />
      {/* a caixa */}
      <g transform="translate(280 0)">
        <ellipse cx="0" cy="283" rx="92" ry="7" fill="#04101f" opacity=".55" />
        <circle className="giftart__brilho" cx="0" cy="196" r="96" fill="url(#ga-glow)" opacity="0" />
        <g className="giftart__papel">
          {CONFETTI.map(([x, y, a, c], i) => (
            <rect key={i} x={x - 4} y={196 + y - 2.5} width="8" height="5" rx="1" fill={c} transform={`rotate(${a} ${x} ${196 + y})`} />
          ))}
        </g>
        <rect x="-66" y="196" width="132" height="86" rx="7" fill="url(#ga-box)" />
        <rect x="-66" y="196" width="132" height="12" fill="#0b1f3a" opacity=".1" />
        <rect x="-12" y="196" width="24" height="86" fill="url(#ga-faixa)" />
        <g className="giftart__tampa">
          <rect x="-75" y="174" width="150" height="27" rx="7" fill="#fffdf8" />
          <rect x="-75" y="194" width="150" height="7" rx="3.5" fill="#d9ceb5" opacity=".7" />
          <rect x="-12" y="174" width="24" height="27" fill="url(#ga-faixa)" />
          {/* o laço */}
          <path d="M-3 174c-14-2-46-6-44-24 1-13 19-13 30-1 7 8 12 17 14 25z" fill="#d4a53c" />
          <path d="M3 174c14-2 46-6 44-24-1-13-19-13-30-1-7 8-12 17-14 25z" fill="#d4a53c" />
          <path d="M-7 171c-9-4-28-7-28-18 1-7 11-6 17 1 5 6 9 12 11 17z" fill="#8d6a1c" opacity=".45" />
          <path d="M7 171c9-4 28-7 28-18-1-7-11-6-17 1-5 6-9 12-11 17z" fill="#8d6a1c" opacity=".45" />
          <rect x="-10" y="160" width="20" height="17" rx="6" fill="#f4d58d" />
        </g>
      </g>
    </svg>
  );
}
