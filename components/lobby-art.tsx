import { useId, type CSSProperties } from 'react';
import { zhMessages } from '@/lib/locales/zh';

// Each moving layer shares the coordinates of the painting beneath it.
// Every moving part is its own HTML box so the compositor animates it:
// an animated element inside an SVG makes the page lay out on each frame.
const WING_L = 'M.7 1Q-2-5-8-3Q-3-2-1 1.8L0 2Z';
const WING_R = 'M-.6 1Q2-4 8-4Q3-2 1 1.8L0 2Z';
// Position (fan units, 340 × 199), turn, size, wing phase and body.
const BIRDS: [number, number, number, number, string, string?][] = [
  [21, -6, -8, 0.86, '0s', 'M-1.3.8Q3-2 2.6.2L-.4 2.4L-2 3Z'],
  [6, -1, 12, 0.64, '-.31s', 'M-1 1Q3-2 2.6.2L-1 3Z'],
  [-8, 8, 6, 0.52, '-.52s'],
  [-10, -6, -4, 0.38, '-.79s'],
];
// Each bird box is 20 × 12 units centred on the bird.
const birdBox = (x: number, y: number) => ({
  left: `${((x - 10) / 3.4).toFixed(3)}%`,
  top: `${((y - 6) / 1.99).toFixed(3)}%`,
});

// Chrome animates an <svg> itself on the main thread, so a box turns it.
function BirdPart({ className, d }: { className?: string; d: string }) {
  return (
    <span className={className}>
      <svg viewBox="-10 -6 20 12">
        <path d={d} />
      </svg>
    </span>
  );
}

export function Fan() {
  return (
    <span className="lobby-art" aria-hidden="true">
      <span className="club-fold">
        <span className="club-flock">
          {BIRDS.map(([x, y, turn, size, phase, body]) => (
            <span
              key={phase}
              className="club-bird"
              style={
                {
                  ...birdBox(x, y),
                  transform: `rotate(${turn}deg) scale(${size})`,
                  '--wing-phase': phase,
                } as CSSProperties
              }
            >
              <BirdPart className="club-wing-l" d={WING_L} />
              <BirdPart className="club-wing-r" d={WING_R} />
              {body && <BirdPart d={body} />}
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}

// The circuit's traces start with a diagonal 11 × 12 and run straight on
// for 22 or 29 units. A light slides along each, forwards or back. It moves
// a dot behind a trace-shaped mask, which the compositor can animate.
type Wire = [number, number, 22 | 29, boolean, string];
const TURNED_WIRES: Wire[] = [
  [0, -91, 22, false, '4.15s'],
  [-33, -98, 29, false, '4.46s'],
  [11, -98, 29, false, '4.73s'],
  [-33, -98, 29, true, '10.85s'],
];
const WIRES: Wire[] = [
  [-33, -98, 29, true, '5.51s'],
  [0, -91, 22, true, '5.82s'],
  [-22, -91, 22, false, '9.88s'],
];

function Wires({ wires }: { wires: Wire[] }) {
  return wires.map(([x, y, length, back, delay]) => (
    <span
      key={delay}
      className={`club-wire club-wire-${length}`}
      style={{
        left: `${((x - 6) / 2.57).toFixed(3)}%`,
        top: `${((y - 6) / 1.99).toFixed(3)}%`,
      }}
    >
      <span>
        <span
          className={back ? 'club-spark club-spark-back' : 'club-spark'}
          style={{ animationDelay: delay }}
        />
      </span>
    </span>
  ));
}

export function Chip() {
  const core = useId();
  const centre = 'translate(206 129) rotate(13.751) scale(.94)';
  return (
    <span className="lobby-art" aria-hidden="true">
      <span className="club-glow">
        <svg viewBox="0 0 257 199">
          <defs>
            <radialGradient id={core}>
              <stop stopColor="#8fddff" stopOpacity=".03" />
              <stop offset=".72" stopColor="#67e3ff" stopOpacity=".28" />
              <stop offset=".82" stopColor="#c2fcff" stopOpacity=".62" />
              <stop offset="1" stopColor="#4fdaff" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle transform={centre} r="50" fill={`url(#${core})`} />
        </svg>
      </span>
      <span className="club-ring">
        <svg viewBox="0 0 257 199">
          <circle
            transform={centre}
            r="41"
            fill="none"
            stroke="#a7f6ff"
            strokeWidth="1.9"
          />
        </svg>
      </span>
      <span className="club-circuit">
        <span className="club-circuit-turn">
          <Wires wires={TURNED_WIRES} />
        </span>
        <Wires wires={WIRES} />
      </span>
    </span>
  );
}

const LAMPS: [string, string][] = [
  ['translate(0 -44) scale(.78)', '7.25s'],
  ['translate(0 -25) scale(.89)', '7.7s'],
  ['translate(0 -6)', '8.15s'],
];

export function Mountains() {
  return (
    <span className="lobby-art" aria-hidden="true">
      <svg viewBox="0 0 125 409">
        <defs>
          <radialGradient id="club-haze">
            <stop stopColor="#fff6d6" />
            <stop offset=".54" stopColor="#ffebc2" stopOpacity=".61" />
            <stop offset="1" stopColor="#ffebc2" stopOpacity="0" />
          </radialGradient>
          <path
            id="club-windows"
            d="M-10.8-15.8h1.4v1.95h-1.4zM-10.8-12.1h1.4v5.1h-1.4zM-6.8-15.8h2.7v1.95h-2.7zM-6.8-12.1h2.7v5.1h-2.7zM-1.9-16h3.4v2.2h-3.4zM-1.9-12h3.4v5h-3.4zM3.7-16h2.9v2h-2.9zM3.7-12h2.9v5h-2.9zM9.2-15.8h2v1.95h-2zM9.2-12h2v5h-2z"
          />
        </defs>
      </svg>
      <span className="club-mists">
        <span className="club-mist club-far">
          <svg viewBox="0 0 125 409" fill="url(#club-haze)">
            <ellipse cx="40" cy="282" rx="74" ry="10" />
            <ellipse cx="89" cy="277" rx="45" ry="7" />
            <ellipse cx="-7" cy="288" rx="66" ry="6" />
            <ellipse cx="130" cy="286" rx="38" ry="3.8" />
          </svg>
        </span>
        <span className="club-mist club-near">
          <svg viewBox="0 0 125 409" fill="url(#club-haze)">
            <ellipse cx="88" cy="306" rx="85" ry="9" />
            <ellipse cx="62" cy="311" rx="46" ry="8" />
            <ellipse cx="5" cy="301" rx="39" ry="6" />
            <ellipse cx="-6" cy="316" rx="61" ry="5" />
          </svg>
        </span>
      </span>
      <span className="club-pagoda" />
      {LAMPS.map(([floor, delay]) => (
        <span
          key={delay}
          className="club-lamp"
          style={{ animationDelay: delay }}
        >
          <svg viewBox="0 0 125 409" fill="#fff1a6">
            <g transform={`translate(79 331) scale(.92) ${floor}`}>
              <use href="#club-windows" />
            </g>
          </svg>
        </span>
      ))}
    </span>
  );
}

export function Spark() {
  return (
    <svg className="club-flare" viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id="club-spark-shell" x1=".4" x2=".6" y2="1">
          <stop className="club-spark-rim" />
          <stop className="club-spark-body" offset=".49" />
          <stop className="club-spark-base" offset="1" />
        </linearGradient>
      </defs>
      <g transform="translate(24 24) scale(.86)">
        <path
          d="M-4-26C6-22 14-14 14-4Q18-7 18-13C32 10 16 25 0 25C-15 25-25 15-23 0Q-22-8-14-15Q-14-6-11-4C-5-10-2-17-4-26Z"
          fill="url(#club-spark-shell)"
          stroke="var(--spark-edge)"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        <path
          d="M-1 19Q-15 18-12 6L-9 1Q-8 5-5 6Q1 0 2-8C17 6 12 20-1 19Z"
          fill="var(--spark-core)"
        />
        <path
          d="M1-19Q10-12 10-5"
          fill="none"
          stroke="var(--spark-light)"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

export const leisureBack = new URL(
  '../assets/leisure-back.svg',
  import.meta.url,
).href;

export function Coins() {
  return (
    <span className="club-coins" aria-hidden="true">
      <img className="club-back" src={leisureBack} alt="" />
      <span className="club-front">
        <b>{zhMessages['piece.red.h']}</b>
      </span>
      <svg viewBox="0 0 68 45" fill="currentColor">
        <path d="M8 6C9 12 10 13 14 14C10 15 9 16 8 21C7 16 6 15 2 14C6 13 7 12 8 6ZM57 29Q58 34 62 34Q58 35 57 40Q56 35 52 34Q56 33 57 29Z" />
        <circle r="1.15" cx="16" cy="6" />
        <circle r="1.2" cx="64" cy="25" />
      </svg>
    </span>
  );
}
