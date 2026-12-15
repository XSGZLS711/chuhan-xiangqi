import { useId } from 'react';
import { label, type Board } from '@/lib/xiangqi';

/** A small board for studying the shape of a position. Coordinates are shared
 * with the playing board. The last move's origin stays visible. */
export default function PositionDiagram({
  board,
  last,
  title,
}: {
  board: Board;
  last?: [number, number];
  title: string;
}) {
  const finish = useId();
  const x = (n: number) => 20 + (n % 9) * 32;
  const y = (n: number) => 20 + Math.floor(n / 9) * 32;
  return (
    <svg viewBox="0 0 296 328" className="position-diagram">
      <title>{title}</title>
      <defs>
        <radialGradient id={finish} cx="36%" cy="28%" r="84%">
          <stop stopColor="var(--board-center)" />
          <stop offset="0.75" stopColor="var(--board-start)" />
          <stop offset="1" stopColor="var(--board-end)" />
        </radialGradient>
      </defs>
      <rect
        x="1"
        y="1"
        width="294"
        height="326"
        rx="7"
        fill={`url(#${finish})`}
        stroke="var(--board-ink)"
        strokeWidth="2"
      />
      <path d="M6 6h284v316H6Z" stroke="#fff1bc" opacity=".46" fill="none" />
      <g stroke="var(--board-ink)" fill="none" strokeWidth="1.4" opacity=".78">
        {Array.from({ length: 10 }, (_, i) => (
          <path key={i} d={`M20 ${y(i * 9)}h256`} />
        ))}
        {Array.from({ length: 9 }, (_, i) => (
          <path key={i} d={`M${x(i)} 20v128m0 32v128`} />
        ))}
        <path d="M20 148v32M276 148v32M116 20l64 64M180 20l-64 64M116 244l64 64M180 244l-64 64" />
      </g>
      {last && (
        <g fill="none" stroke="var(--piece-red)" strokeWidth="2">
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
              fill={`var(--piece-${piece.side})`}
            >
              <circle cy="2" r="14" fill="#2618099e" />
              <circle r="14" fill="var(--piece-start)" stroke="#fff5da" />
              <circle
                r="12"
                stroke={`var(--piece-${piece.side})`}
                fill="none"
              />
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
