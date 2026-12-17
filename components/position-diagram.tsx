import { useId } from 'react';
import { label, type Board } from '@/lib/xiangqi';

/** A small board for studying the shape of a position. Coordinates are shared
 * with the playing board. The last move's origin stays visible. `half` shows black's
 * half alone, for a mate whose pieces all stand there. */
export default function PositionDiagram({
  board,
  last,
  title,
  half,
}: {
  board: Board;
  last?: [number, number];
  title: string;
  half?: boolean;
}) {
  const finish = useId();
  const disc = (side: string) => `${finish}-${side}`;
  const x = (n: number) => 20 + (n % 9) * 32;
  const y = (n: number) => 20 + Math.floor(n / 9) * 32;
  return (
    <svg
      viewBox={half ? '0 0 296 166' : '0 0 296 328'}
      className="position-diagram"
    >
      <title>{title}</title>
      <defs>
        <radialGradient id={finish} cx="36%" cy="28%" r="84%">
          <stop stopColor="var(--table-light)" />
          <stop offset="0.75" stopColor="var(--table-base)" />
          <stop offset="1" stopColor="var(--table-shade)" />
        </radialGradient>
        {(['red', 'black'] as const).map((side) => (
          <linearGradient key={side} id={disc(side)} x2="0.82" y2="1">
            <stop stopColor={`var(--disc-${side}-light)`} />
            <stop offset=".58" stopColor={`var(--disc-${side}-mid)`} />
            <stop offset="1" stopColor={`var(--disc-${side}-shade)`} />
          </linearGradient>
        ))}
      </defs>
      <rect
        x="1"
        y="1"
        width="294"
        height="326"
        rx="7"
        fill={`url(#${finish})`}
        stroke="var(--table-ink)"
        strokeWidth="2"
      />
      <path
        d="M6 6h284v316H6Z"
        stroke="var(--table-trim)"
        opacity=".85"
        fill="none"
      />
      <g stroke="var(--table-ink)" fill="none" strokeWidth="1.4" opacity=".78">
        {Array.from({ length: 10 }, (_, i) => (
          <path key={i} d={`M20 ${y(i * 9)}h256`} />
        ))}
        {Array.from({ length: 9 }, (_, i) => (
          <path key={i} d={`M${x(i)} 20v128m0 32v128`} />
        ))}
        <path d="M20 148v32M276 148v32M116 20l64 64M180 20l-64 64M116 244l64 64M180 244l-64 64" />
      </g>
      {last && (
        <g fill="none" stroke="var(--diagram-mark)" strokeWidth="2">
          <circle cx={x(last[0])} cy={y(last[0])} r="5" />
          <path
            d={`M${x(last[0])} ${y(last[0])}L${x(last[1])} ${y(last[1])}`}
            strokeDasharray="3 4"
          />
          <circle cx={x(last[1])} cy={y(last[1])} r="15.3" />
        </g>
      )}
      {board.map(
        (piece, n) =>
          piece && (
            <g
              key={piece.id}
              transform={`translate(${x(n)} ${y(n)})`}
              fill="currentColor"
              color={`var(--piece-letter-${piece.side})`}
            >
              <circle cy="2" r="14" fill="#2618099e" />
              <circle
                r="14"
                fill={`url(#${disc(piece.side)})`}
                stroke="var(--diagram-rim)"
              />
              <circle r="12" stroke="var(--diagram-ring)" fill="none" />
              <text
                y="6.8"
                textAnchor="middle"
                fontSize="20"
                fontFamily="Chuhan Pieces,serif"
              >
                {label(piece)}
              </text>
            </g>
          ),
      )}
    </svg>
  );
}
