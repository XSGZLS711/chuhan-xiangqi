import { useState } from 'react';
import { Bot, Users } from 'lucide-react';
import { zhMessages } from '@/lib/locales/zh';
import { useLocale } from '@/lib/use-locale';
import type { LeisureMode } from '@/lib/leisure';
import { leisureBack } from './lobby-art';

export default function LeisureOptions({
  onPlay,
  busy,
  connecting,
  initialAI = false,
}: {
  busy?: boolean;
  connecting?: boolean;
  initialAI?: boolean;
  onPlay: (mode: LeisureMode, ai: boolean) => void;
}) {
  const { t } = useLocale();
  const [ai, setAI] = useState(initialAI);
  return (
    <>
      <div className="leisure-pick">
        <button
          type="button"
          aria-pressed={!ai}
          disabled={busy}
          onClick={() => setAI(false)}
        >
          <Users size={18} />
          {t('leisure.friend')}
        </button>
        <button
          type="button"
          aria-pressed={ai}
          disabled={busy}
          onClick={() => setAI(true)}
        >
          <Bot size={18} />
          {t('leisure.ai')}
        </button>
      </div>
      <LeisureCards
        disabled={busy || (!ai && connecting)}
        onPlay={(mode) => onPlay(mode, ai)}
      />
    </>
  );
}

function LeisureCards({
  disabled,
  onPlay,
}: {
  disabled?: boolean;
  onPlay: (mode: LeisureMode) => void;
}) {
  const { t } = useLocale();
  return (
    <div className="leisure-options">
      <button type="button" disabled={disabled} onClick={() => onPlay('flip')}>
        <svg className="leisure-art" viewBox="0 0 164 112" aria-hidden="true">
          <defs>
            <linearGradient id="leisure-edge">
              <stop stopColor="#7a431b" />
              <stop offset=".19" stopColor="#d38b46" />
              <stop offset=".4" stopColor="#f4bc6c" />
              <stop offset=".73" stopColor="#bb7332" />
              <stop offset="1" stopColor="#723411" />
            </linearGradient>
            <radialGradient id="leisure-wood" cx=".35" cy=".2" r=".86">
              <stop stopColor="#fff1c4" />
              <stop offset=".79" stopColor="#ebbf7c" />
              <stop offset=".9" stopColor="#f7d794" />
              <stop offset=".96" stopColor="#ffebba" />
              <stop offset="1" stopColor="#b67739" />
            </radialGradient>
            <g id="leisure-rim">
              <ellipse
                cy="6.5"
                rx="27.5"
                ry="24"
                fill="#160b06"
                opacity=".45"
              />
              <path
                d="M-27-1v6a27 23.5 0 0 0 54 0v-6Z"
                fill="url(#leisure-edge)"
                stroke="#864720"
                strokeWidth=".65"
              />
            </g>
            <g id="leisure-face">
              <use href="#leisure-rim" />
              <ellipse
                rx="27"
                ry="23.5"
                fill="url(#leisure-wood)"
                stroke="#f8d998"
                strokeWidth=".85"
              />
              <ellipse
                cy=".65"
                rx="22.1"
                ry="19.2"
                fill="none"
                stroke="#fff2c4"
                strokeWidth="1.6"
              />
              <ellipse
                rx="22.1"
                ry="19.2"
                fill="none"
                stroke="#a52b1b"
                strokeWidth="1.4"
              />
            </g>
            <path
              id="leisure-spark"
              d="M0-7Q.75-.7 5 0 1 .7 0 7-.75.7-5 0-.8-.7 0-7Z"
              fill="#ffdf96"
            />
            <linearGradient id="leisure-plank" x1="0" y1="0" x2=".73" y2="1">
              <stop stopColor="#ffc782" />
              <stop offset=".38" stopColor="#dd9b56" />
              <stop offset=".85" stopColor="#a56535" />
              <stop offset="1" stopColor="#864324" />
            </linearGradient>
            <linearGradient id="leisure-jplate" x1="0" y1=".17" x2=".5" y2="1">
              <stop stopColor="#eed69e" />
              <stop offset=".46" stopColor="#cea26d" />
              <stop offset="1" stopColor="#9a643e" />
            </linearGradient>
            <g id="leisure-horse">
              <use href="#leisure-face" />
              <text
                textAnchor="middle"
                fill="#9d2719"
                y="10"
                fontFamily="Chuhan Pieces,serif"
                fontSize="32"
              >
                {zhMessages['piece.red.h']}
              </text>
            </g>
            <g id="leisure-general">
              <use href="#leisure-face" />
              <text
                textAnchor="middle"
                fill="#9d2719"
                y="10"
                fontFamily="Chuhan Pieces,serif"
                fontSize="32"
              >
                {zhMessages['piece.red.k']}
              </text>
            </g>
          </defs>

          <ellipse
            cx="80"
            cy="91"
            rx="61"
            ry="12"
            fill="#140706"
            opacity=".37"
          />
          <g transform="matrix(.946 .181 -.32 .72 38 20)">
            <rect
              width="119"
              height="86"
              y="6"
              rx="4"
              fill="#703617"
              stroke="#421f0c"
            />
            <rect
              width="119"
              height="86"
              rx="4"
              fill="url(#leisure-plank)"
              stroke="#e7b675"
              strokeWidth="1.4"
            />
            <path
              d="M5 5H114V81H5ZM41 5V81M78 5V81M5 43H114"
              fill="none"
              stroke="#78441e"
              strokeWidth="1.25"
            />
            <path
              d="M5 6H114M5 44H114M5 82H114M6 6V81M42 6V81M79 6V81"
              fill="none"
              stroke="#ffe1a6"
              opacity=".35"
            />
            <path
              d="M2 17Q55 11 115 17M2 24Q47 20 116 26M2 37Q33 36 58 37T116 39M3 62C14 65 77 59 116 63M3 72Q40 69 113 73"
              stroke="#885024"
              opacity=".32"
              strokeWidth=".8"
              fill="none"
            />
            <path
              d="M4 11Q55 6 114 13M1 23Q45 19 114 24M6 51Q54 50 117 54M5 65Q65 61 113 66"
              stroke="#ffdf9d"
              opacity=".33"
              strokeWidth="1.3"
              fill="none"
            />
          </g>
          <image
            href={leisureBack}
            x="-30"
            y="-30"
            width="60"
            height="63"
            transform="translate(52 35) scale(.593 .48)"
          />
          <image
            href={leisureBack}
            x="-30"
            y="-30"
            width="60"
            height="63"
            transform="translate(39 62) scale(.62 .49)"
          />
          <image
            href={leisureBack}
            x="-30"
            y="-30"
            width="60"
            height="63"
            transform="translate(73 69) scale(.62 .49)"
          />
          <image
            href={leisureBack}
            x="-30"
            y="-30"
            width="60"
            height="63"
            transform="translate(108 76) scale(.62 .49)"
          />
          <path
            d="M60 23Q71 6 94 8M68 25Q79 12 93 14"
            stroke="#edc385"
            strokeWidth="1.25"
            fill="none"
            opacity=".78"
            strokeLinecap="round"
          />
          <g transform="translate(108 34) rotate(14) scale(1.07)">
            <g className="leisure-toss">
              <use href="#leisure-horse" />
            </g>
          </g>
          <use href="#leisure-spark" x="26" y="31" />
          <use href="#leisure-spark" transform="translate(143 43) scale(.8)" />
        </svg>
        <strong>{t('lobby.flip')}</strong>
        <small>{t('leisure.firstFlip')}</small>
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onPlay('hidden')}
      >
        <svg className="leisure-art" viewBox="0 0 164 112" aria-hidden="true">
          <ellipse
            cx="82"
            cy="91"
            rx="65"
            ry="9"
            fill="#0c1914"
            opacity=".42"
          />
          <path
            d="M32 33H132L151 87V92H13V87Z"
            fill="#80482b"
            stroke="#58361e"
            strokeWidth="1.65"
          />
          <path
            d="M32 30H132L151 86H13Z"
            fill="url(#leisure-jplate)"
            stroke="#f3d299"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <path
            d="M33 38H130M28 50H136M23 59H139M21 72H145M16 81H146"
            fill="none"
            stroke="#835423"
            opacity=".31"
          />
          <path
            d="M33 40H130M28 51H136M23 60H139M21 74H145"
            fill="none"
            stroke="#ffefb9"
            opacity=".36"
          />
          <path
            d="M35 34H129L144 81H20ZM52 34L43 81M82 34V81M112 34L121 81M52 34L121 81M112 34L43 81M28 54H136"
            stroke="#6b4426"
            fill="none"
            strokeWidth="1.1"
          />
          <image
            href={leisureBack}
            x="-30"
            y="-30"
            width="60"
            height="63"
            transform="translate(48 35) scale(.59 .45)"
          />
          <image
            href={leisureBack}
            x="-30"
            y="-30"
            width="60"
            height="63"
            transform="translate(116 35) scale(.59 .45)"
          />
          <image
            href={leisureBack}
            x="-30"
            y="-30"
            width="60"
            height="63"
            transform="translate(39 67) scale(.74 .57)"
          />
          <image
            href={leisureBack}
            x="-30"
            y="-30"
            width="60"
            height="63"
            transform="translate(125 67) scale(.74 .57)"
          />
          <g transform="translate(82 53) scale(1.224)">
            <g className="leisure-lift">
              <use href="#leisure-general" />
            </g>
          </g>
          <use href="#leisure-spark" x="81" y="11" />
          <use href="#leisure-spark" transform="translate(142 31) scale(.68)" />
        </svg>
        <strong>{t('lobby.hidden')}</strong>
        <small>{t('leisure.firstMove')}</small>
      </button>
    </div>
  );
}
