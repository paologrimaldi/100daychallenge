import { useWords } from "../i18n/index.ts";

/** One fire in the middle, one flame for each person around it. It burns higher as more of them light their day. */
export function Campfire({ lit }: { lit: boolean[] }) {
  const { t } = useWords();
  const count = lit.filter(Boolean).length;
  const heat = lit.length ? 0.45 + 0.55 * (count / lit.length) : 0.45;
  return (
    <svg className="campfire" viewBox="0 0 320 200" role="img" aria-label={t.circle.fire(count, lit.length)}>
      <defs>
        <radialGradient id="glow"><stop offset="0" stopColor="#ffb347" stopOpacity=".55" /><stop offset="1" stopColor="#ffb347" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="160" cy="132" rx="150" ry="62" fill="url(#glow)" opacity={heat} />
      {lit.map((on, i) => {
        // Seen from a little above: the ring is flat, and those in front stand larger.
        // Turned so that nobody stands right behind or in front of the fire.
        const angle = Math.PI + ((i + (lit.length % 4 ? 0 : 0.5)) / lit.length) * 2 * Math.PI;
        return { on, i, x: 160 + Math.cos(angle) * 122, y: 134 + Math.sin(angle) * 46 };
      }).sort((a, b) => a.y - b.y).flatMap(({ on, i, x, y }, place, all) => {
        const size = 0.75 + ((y - 88) / 92) * 0.5;
        const torch = (
          <g key={i} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${size.toFixed(2)})`}>
            <path d="M-2.5 0L-4 -16H4L2.5 0Z" className="post" />
            {on && <path className="tongue" style={{ animationDelay: `${-i * 0.37}s` }} d="M0 -38C6 -29 9 -26 7 -20C5 -14 -5 -14 -7 -20C-9 -26 -6 -29 0 -38Z" />}
          </g>
        );
        const middle = place === all.findIndex((p) => p.y >= 134) || (all.every((p) => p.y < 134) && place === all.length - 1);
        return middle ? (all[place].y >= 134 ? [<Fire key="fire" heat={heat} />, torch] : [torch, <Fire key="fire" heat={heat} />]) : [torch];
      })}
    </svg>
  );
}

function Fire({ heat }: { heat: number }) {
  return (
    <g transform="translate(160 146)">
      <path className="log" d="M-34 6L30 -8M-30 -8L34 6" />
      <g transform={`scale(${heat.toFixed(2)})`}>
        <path className="tongue" d="M0 -98C16 -70 36 -56 30 -26C25 2 -25 2 -30 -26C-36 -56 -12 -66 0 -98Z" />
        <path className="tongue inner" d="M2 -58C10 -42 20 -34 16 -18C12 0 -13 0 -17 -18C-20 -34 -6 -40 2 -58Z" />
      </g>
    </g>
  );
}
