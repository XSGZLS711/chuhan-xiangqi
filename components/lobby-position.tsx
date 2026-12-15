import { useId } from 'react';
import { CLASSICS } from '@/lib/classics';
import { label, moveBoard } from '@/lib/xiangqi';
import { useLocale } from '@/lib/use-locale';

const study = CLASSICS.find((c) => c.id === 'iron-bolt')!;
const finish = study.moves.reduce(
  (board, [from, to]) => moveBoard(board, from, to),
  study.board,
);
const last = study.moves[study.moves.length - 1];
const x = (n: number) => 149 + ((n % 9) - 4) * 42;
const y = (n: number) => 36 + Math.floor(n / 9) * 42;

/** A detail from the actual study, cropped to the black palace. Only the
 * chariot moves, from its penultimate square to the mating square. */
export default function LobbyPosition() {
  const id = useId();
  const { t, locale } = useLocale();
  const name = t('pattern.iron-bolt');
  return (
    <svg className="lobby-position" viewBox="0 0 320 242" aria-hidden="true">
      <defs>
        <linearGradient id={id + 'paper'} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#fff4d9" />
          <stop offset=".55" stopColor="#f6e6c2" />
          <stop offset="1" stopColor="#dec18a" />
        </linearGradient>
        <linearGradient id={id + 'grid'}>
          <stop stopColor="#784b2a" stopOpacity="0" />
          <stop offset=".32" stopColor="#794d2d" stopOpacity=".63" />
          <stop offset=".64" stopColor="#794d2d" stopOpacity=".66" />
          <stop offset="1" stopColor="#794d2d" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={id + 'wood'} cx=".3" cy=".2" r=".85">
          <stop stopColor="var(--piece-start)" />
          <stop offset=".66" stopColor="var(--piece-center)" />
          <stop offset="1" stopColor="var(--piece-end)" />
        </radialGradient>
        <clipPath id={id + 'frame'}>
          <rect x="9" y="7" width="302" height="222" rx="11" />
        </clipPath>
      </defs>
      <rect x="7" y="9" width="306" height="226" rx="13" fill="#75482c" />
      <rect
        x="7"
        y="5"
        width="306"
        height="226"
        rx="13"
        fill={`url(#${id}paper)`}
        stroke="#97663c"
        strokeWidth="2"
      />
      <g clipPath={`url(#${id}frame)`}>
        <circle cx="55" cy="68" r="23" fill="#b94429" opacity=".75" />
        <path
          d="M-4 134 Q28 70 42 89 T69 102 L92 77 L115 128 L175 157 L236 119 L262 144 L289 95 L322 136V242H0Z"
          fill="#9d9365"
          opacity=".19"
        />
        <path
          d="M-5 152L30 99L42 109L56 105Q81 162 115 171L191 206Q224 155 240 165L268 132L284 152L314 123V250H-5Z"
          fill="#546a5c"
          opacity=".18"
        />
        <path
          d="M-4 184Q25 125 44 142T95 181Q153 219 193 209T282 174L317 146V246H-4Z"
          fill="#304d42"
          opacity=".2"
        />
        <path
          d="M0 207q36-29 88-9t134 15l90-35v60H0Z"
          fill="#213e37"
          opacity=".25"
        />
        <path
          d="M18 90h28m-13 5h39m150 46h28m-8 6h41"
          stroke="#ffefd0"
          opacity=".85"
          strokeLinecap="round"
          strokeWidth="2"
        />
        <g fill="none" stroke={`url(#${id}grid)`} strokeWidth="1.2">
          <path d="M9 36H291M9 78H291M9 120H291M9 162H291M9 204H291M23 36V204M65 36V204M107 36V204M149 36V204M191 36V204M233 36V204M275 36V204" />
          <path d="M107 36L191 120M191 36L107 120" />
        </g>
        <path
          className="lobby-check-line"
          d="M107 147V52"
          fill="none"
          stroke="#a52c22"
          strokeWidth="2.6"
          strokeDasharray="4 5"
        />
        <rect
          x="14"
          y="12"
          width="292"
          height="212"
          rx="7"
          stroke="#8d6337"
          fill="none"
          opacity=".63"
        />
        <g transform="translate(271 32) rotate(3)">
          <rect
            x="-13"
            y="-4"
            width="26"
            height={locale === 'zh' ? 72 : 103}
            rx="4"
            fill="#993929"
          />
          <rect
            x="-10"
            y="-1"
            width="20"
            height={locale === 'zh' ? 66 : 97}
            rx="2"
            fill="none"
            stroke="#f6d79d"
            strokeWidth=".7"
          />
          {locale === 'zh' ? (
            Array.from(name).map((ch, i) => (
              <text
                key={i}
                y={15 + i * 20}
                fill="#fff4da"
                textAnchor="middle"
                fontSize="15"
                fontWeight="600"
                fontFamily="Songti SC,serif"
              >
                {ch}
              </text>
            ))
          ) : (
            <text
              transform="rotate(90)"
              x="48"
              y="4"
              fill="#fff4da"
              textAnchor="middle"
              fontSize={name.length > 10 ? 11 : 14}
              fontFamily="Georgia,serif"
            >
              {name}
            </text>
          )}
        </g>
        {finish.map(
          (piece, n) =>
            piece &&
            n < 45 &&
            n % 9 > 0 &&
            n % 9 < 8 && (
              <g key={piece.id} transform={`translate(${x(n)} ${y(n)})`}>
                <g
                  className={n === last[1] ? 'lobby-chariot' : undefined}
                  color={`var(--piece-${piece.side})`}
                >
                  <ellipse
                    rx="20.5"
                    ry="18.5"
                    cx="2"
                    cy="5"
                    fill="#6b381b"
                    opacity=".19"
                  />
                  <circle cy="2.7" r="18.8" fill="#7d4f29" />
                  <circle
                    r="18.8"
                    fill={`url(#${id}wood)`}
                    stroke="#ae7840"
                    strokeWidth="1.2"
                  />
                  <circle r="17.3" fill="none" stroke="#fff9d9" opacity=".7" />
                  <circle
                    r="15.2"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.15"
                  />
                  <text
                    y="7.6"
                    textAnchor="middle"
                    fontSize="23"
                    fontFamily="Chuhan Pieces,serif"
                    fill="currentColor"
                  >
                    {label(piece)}
                  </text>
                </g>
              </g>
            ),
        )}
      </g>
    </svg>
  );
}
