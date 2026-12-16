import { zhMessages } from '@/lib/locales/zh';
import { useLocale } from '@/lib/use-locale';

export default function LeisureOptions() {
  const { t } = useLocale();
  return (
    <div className="leisure-options">
      <button type="button" disabled>
        <svg viewBox="0 0 164 112" aria-hidden="true">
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
            <linearGradient id="leisure-lacquer" x2=".3" y2="1">
              <stop stopColor="#d87957" />
              <stop offset=".56" stopColor="#ab432d" />
              <stop offset="1" stopColor="#75271e" />
            </linearGradient>
            <linearGradient id="leisure-jade" x2=".3" y2="1">
              <stop stopColor="#7fb69d" />
              <stop offset=".42" stopColor="#396c5a" />
              <stop offset="1" stopColor="#183e37" />
            </linearGradient>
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
            <g id="leisure-seal">
              <ellipse
                rx="22.8"
                ry="19.7"
                fill="none"
                stroke="#ecc88c"
                strokeWidth="1.1"
              />
              <path
                d="M0-14L15.4 0 0 14-15.4 0Z"
                fill="none"
                stroke="#f1be779c"
                strokeWidth=".9"
              />
              <text
                fill="#f7d598"
                textAnchor="middle"
                y="5.5"
                fontSize="15"
                fontFamily="Songti SC,STSong,serif"
                fontWeight="600"
              >
                {zhMessages['brand.name'][0]}
              </text>
            </g>
            <g id="leisure-red-back">
              <use href="#leisure-rim" />
              <ellipse
                rx="27"
                ry="23.5"
                fill="url(#leisure-lacquer)"
                stroke="#f1ae6f"
                strokeWidth="1.3"
              />
              <use href="#leisure-seal" />
            </g>
            <g id="leisure-green-back">
              <use href="#leisure-rim" />
              <ellipse
                rx="27"
                ry="23.5"
                fill="url(#leisure-jade)"
                stroke="#c7cf97"
                strokeWidth="1.3"
              />
              <use href="#leisure-seal" />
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
          </defs>
          <g
            stroke="#e7b466"
            fill="none"
            opacity=".24"
            strokeWidth=".8"
            transform="rotate(-13 82 70)"
          >
            <path d="M-8 45H175M-8 74H175M-8 103H175M7 20V117M44 20V117M81 20V117M118 20V117M155 20V117" />
          </g>
          <ellipse
            cx="79"
            cy="91"
            rx="51"
            ry="12"
            fill="#1a0b07"
            opacity=".24"
          />
          <g className="leisure-stones">
            <use
              href="#leisure-red-back"
              transform="translate(71 43) rotate(-8) scale(.74)"
            />
            <use
              href="#leisure-red-back"
              transform="translate(45 72) rotate(-12) scale(.93)"
            />
            <use
              href="#leisure-red-back"
              transform="translate(100 79) rotate(8) scale(.9)"
            />
            <path
              d="M38 44Q60 9 95 14M49 45Q68 24 95 20"
              fill="none"
              stroke="#edc385"
              strokeWidth="1.35"
              strokeLinecap="round"
              strokeDasharray="23 4 2 6"
              opacity=".76"
            />
            <g transform="translate(110 39) rotate(15) scale(1.07)">
              <g className="leisure-toss">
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
            </g>
          </g>
          <use href="#leisure-spark" x="38" y="30" />
          <use href="#leisure-spark" x="138" y="64" />
        </svg>
        <strong>{t('lobby.flip')}</strong>
        <small>{t('lobby.soon')}</small>
      </button>
      <button type="button" disabled>
        <svg viewBox="0 0 164 112" aria-hidden="true">
          <path
            d="M-4 25H168M-4 60H168M-4 95H168M-4 25L-22 95M42 25L28 95M82 25V95M122 25L136 95M168 25L186 95M42 25L136 95M122 25L28 95"
            fill="none"
            stroke="#ecd89e"
            strokeWidth="1"
            opacity=".36"
          />
          <path
            d="M-3 99H168M-3 21H168"
            fill="none"
            stroke="#f0cc86"
            strokeWidth="1.3"
            opacity=".3"
          />
          <ellipse
            cx="82"
            cy="87"
            rx="57"
            ry="11"
            fill="#0c1914"
            opacity=".4"
          />
          <g className="leisure-stones">
            <use
              href="#leisure-green-back"
              transform="translate(47 34) rotate(-8) scale(.65)"
            />
            <use
              href="#leisure-green-back"
              transform="translate(117 34) rotate(8) scale(.65)"
            />
            <use
              href="#leisure-green-back"
              transform="translate(35 70) rotate(-7) scale(.78)"
            />
            <use
              href="#leisure-green-back"
              transform="translate(129 70) rotate(8) scale(.78)"
            />
            <g transform="translate(82 60) scale(1.2)">
              <g className="leisure-lift">
                <use href="#leisure-face" />
                <text
                  textAnchor="middle"
                  fill="#9d2719"
                  y="10.5"
                  fontFamily="Chuhan Pieces,serif"
                  fontSize="32"
                >
                  {zhMessages['piece.red.k']}
                </text>
              </g>
            </g>
          </g>
          <use href="#leisure-spark" x="82" y="17" />
          <use href="#leisure-spark" x="139" y="43" />
        </svg>
        <strong>{t('lobby.hidden')}</strong>
        <small>{t('lobby.soon')}</small>
      </button>
    </div>
  );
}
