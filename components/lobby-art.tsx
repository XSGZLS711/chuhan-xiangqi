import { useId, type CSSProperties } from 'react';
import { zhMessages } from '@/lib/locales/zh';

// Each moving layer shares the coordinates of the painting beneath it.
export function Fan() {
  return (
    <span className="lobby-art" aria-hidden="true">
      <span className="club-fold">
        <svg viewBox="0 0 340 199" fill="#352a21">
          <g className="club-flock">
            <g transform="translate(21 -6) rotate(-8) scale(.86)">
              <path
                className="club-wing-l"
                d="M.7 1Q-2-5-8-3Q-3-2-1 1.8L0 2Z"
              />
              <path className="club-wing-r" d="M-.6 1Q2-4 8-4Q3-2 1 1.8L0 2Z" />
              <path d="M-1.3.8Q3-2 2.6.2L-.4 2.4L-2 3Z" />
            </g>
            <g
              transform="translate(6 -1) rotate(12) scale(.64)"
              style={{ '--wing-phase': '-.31s' } as CSSProperties}
            >
              <path
                className="club-wing-l"
                d="M.7 1Q-2-5-8-3Q-3-2-1 1.8L0 2Z"
              />
              <path className="club-wing-r" d="M-.6 1Q2-4 8-4Q3-2 1 1.8L0 2Z" />
              <path d="M-1 1Q3-2 2.6.2L-1 3Z" />
            </g>
            <g
              transform="translate(-8 8) rotate(6) scale(.52)"
              style={{ '--wing-phase': '-.52s' } as CSSProperties}
            >
              <path
                className="club-wing-l"
                d="M.7 1Q-2-5-8-3Q-3-2-1 1.8L0 2Z"
              />
              <path className="club-wing-r" d="M-.6 1Q2-4 8-4Q3-2 1 1.8L0 2Z" />
            </g>
            <g
              transform="translate(-10 -6) rotate(-4) scale(.38)"
              style={{ '--wing-phase': '-.79s' } as CSSProperties}
            >
              <path
                className="club-wing-l"
                d="M.7 1Q-2-5-8-3Q-3-2-1 1.8L0 2Z"
              />
              <path className="club-wing-r" d="M-.6 1Q2-4 8-4Q3-2 1 1.8L0 2Z" />
            </g>
          </g>
        </svg>
      </span>
    </span>
  );
}

export function Chip() {
  const core = useId();
  return (
    <span className="lobby-art" aria-hidden="true">
      <svg
        className="club-current"
        viewBox="0 0 257 199"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <defs>
          <radialGradient id={core}>
            <stop stopColor="#8fddff" stopOpacity=".03" />
            <stop offset=".72" stopColor="#67e3ff" stopOpacity=".28" />
            <stop offset=".82" stopColor="#c2fcff" stopOpacity=".62" />
            <stop offset="1" stopColor="#4fdaff" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g transform="translate(206 129) rotate(13.751) scale(.94)">
          <g transform="rotate(-90)">
            <path
              className="club-run"
              pathLength="100"
              d="M0-91L11-79V-57"
              style={{ animationDelay: '4.15s' }}
            />
            <path
              className="club-run"
              pathLength="100"
              d="M-33-98L-22-86V-57"
              style={{ animationDelay: '4.46s' }}
            />
            <path
              className="club-run"
              pathLength="100"
              d="M11-98L22-86V-57"
              style={{ animationDelay: '4.73s' }}
            />
            <path
              className="club-run"
              pathLength="100"
              d="M-22-57V-86L-33-98"
              style={{ animationDelay: '10.85s' }}
            />
          </g>
          <circle className="club-glow" r="50" fill={`url(#${core})`} />
          <circle
            className="club-ring"
            r="41"
            stroke="#a7f6ff"
            strokeWidth="1.9"
          />
          <path
            className="club-run"
            pathLength="100"
            d="M-22-57V-86L-33-98"
            style={{ animationDelay: '5.51s' }}
          />
          <path
            className="club-run"
            pathLength="100"
            d="M11-57V-79L0-91"
            style={{ animationDelay: '5.82s' }}
          />
          <path
            className="club-run"
            pathLength="100"
            d="M-22-91L-11-79V-57"
            style={{ animationDelay: '9.88s' }}
          />
        </g>
      </svg>
    </span>
  );
}

export function Mountains() {
  return (
    <span className="lobby-art" aria-hidden="true">
      <svg viewBox="0 0 125 409" fill="url(#club-haze)">
        <defs>
          <radialGradient id="club-haze">
            <stop stopColor="#fff6d6" />
            <stop offset=".54" stopColor="#ffebc2" stopOpacity=".61" />
            <stop offset="1" stopColor="#ffebc2" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g className="club-mist club-far">
          <ellipse cx="40" cy="282" rx="74" ry="10" />
          <ellipse cx="89" cy="277" rx="45" ry="7" />
          <ellipse cx="-7" cy="288" rx="66" ry="6" />
          <ellipse cx="130" cy="286" rx="38" ry="3.8" />
        </g>
        <g className="club-mist club-near">
          <ellipse cx="88" cy="306" rx="85" ry="9" />
          <ellipse cx="62" cy="311" rx="46" ry="8" />
          <ellipse cx="5" cy="301" rx="39" ry="6" />
          <ellipse cx="-6" cy="316" rx="61" ry="5" />
        </g>
      </svg>
      <span className="club-pagoda" />
      <svg viewBox="0 0 125 409" fill="#fff1a6">
        <defs>
          <g id="club-windows">
            <path d="M-10.8-15.8h1.4v1.95h-1.4zM-10.8-12.1h1.4v5.1h-1.4zM-6.8-15.8h2.7v1.95h-2.7zM-6.8-12.1h2.7v5.1h-2.7zM-1.9-16h3.4v2.2h-3.4zM-1.9-12h3.4v5h-3.4zM3.7-16h2.9v2h-2.9zM3.7-12h2.9v5h-2.9zM9.2-15.8h2v1.95h-2zM9.2-12h2v5h-2z" />
          </g>
        </defs>
        <g transform="translate(79 331) scale(.92)">
          <g transform="translate(0 -44) scale(.78)">
            <use
              href="#club-windows"
              className="club-lamp"
              style={{ animationDelay: '7.25s' }}
            />
          </g>
          <g transform="translate(0 -25) scale(.89)">
            <use
              href="#club-windows"
              className="club-lamp"
              style={{ animationDelay: '7.7s' }}
            />
          </g>
          <g transform="translate(0 -6)">
            <use
              href="#club-windows"
              className="club-lamp"
              style={{ animationDelay: '8.15s' }}
            />
          </g>
        </g>
      </svg>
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
