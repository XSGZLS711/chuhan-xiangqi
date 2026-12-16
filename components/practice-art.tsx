import { zhMessages } from '@/lib/locales/zh';

export function MatesArt() {
  return (
    <svg className="lesson-symbol" viewBox="0 0 72 72" aria-hidden="true">
      <defs>
        <radialGradient id="tc-gold" cx=".32" cy=".22" r=".85">
          <stop stopColor="#fff5d8" />
          <stop offset=".68" stopColor="#efd199" />
          <stop offset="1" stopColor="#c09051" />
        </radialGradient>
        <linearGradient id="tc-dark" x2="1" y2=".95">
          <stop stopColor="#667967" />
          <stop offset=".6" stopColor="#263d36" />
          <stop offset="1" stopColor="#1c241e" />
        </linearGradient>
      </defs>
      <g transform="translate(23 25) rotate(-16)">
        <circle cy="3" r="19" fill="#684323" />
        <circle
          r="19"
          fill="url(#tc-dark)"
          stroke="#ddb67a"
          strokeWidth="1.4"
        />
        <circle r="16" fill="none" stroke="#deb979" strokeWidth="1.3" />
        <text
          y="8"
          fontFamily="Chuhan Pieces,serif"
          textAnchor="middle"
          fontSize="24"
          fill="#f7dba0"
        >
          {zhMessages['piece.red.h']}
        </text>
      </g>
      <g transform="translate(44 42) rotate(11)">
        <circle cy="4" r="22" fill="#915826" stroke="#bb864d" />
        <circle
          r="22"
          fill="url(#tc-gold)"
          stroke="#ffe2a3"
          strokeWidth="1.3"
        />
        <circle r="18.3" fill="none" stroke="#9b3422" strokeWidth="1.5" />
        <text
          y="9"
          fontFamily="Chuhan Pieces,serif"
          textAnchor="middle"
          fontSize="28"
          fill="#8f281c"
        >
          {zhMessages['piece.red.c']}
        </text>
      </g>
    </svg>
  );
}

export function MistakesArt() {
  return (
    <svg className="lesson-symbol" viewBox="0 0 72 72" aria-hidden="true">
      <defs>
        <linearGradient id="club-bk" x1=".15" y1="0" x2="1" y2="1">
          <stop stopColor="#ce7254" />
          <stop offset=".55" stopColor="#a84535" />
          <stop offset="1" stopColor="#75261c" />
        </linearGradient>
        <linearGradient id="club-page" x1="0" y1="0" x2="1" y2=".6">
          <stop stopColor="#b4864d" />
          <stop offset=".26" stopColor="#ecd19e" />
          <stop offset=".78" stopColor="#f5dca7" />
          <stop offset="1" stopColor="#b98954" />
        </linearGradient>
      </defs>
      <g transform="rotate(-9 34 34) translate(8 6)">
        <rect
          x="5"
          y="6"
          width="45"
          height="55"
          rx="3.4"
          fill="#5b2c1d"
          stroke="#aa6744"
        />
        <rect
          x="5"
          y="3"
          width="44"
          height="55"
          rx="3"
          fill="url(#club-page)"
        />
        <path
          d="M8 56h39M7 54.5h40"
          stroke="#a27642"
          opacity=".65"
          strokeWidth=".5"
        />
        <path
          d="M8 1Q3 1 3 5V56Q3 52 8 52H48V1Z"
          fill="url(#club-bk)"
          stroke="#df946c"
        />
        <path d="M11.5 1V52" stroke="#641f15" strokeWidth="1.1" />
        <path
          d="M5 5H11V48H5M4 16H11M4 37H11"
          fill="none"
          stroke="#ffdc9f"
          strokeWidth="1.2"
        />
        <path d="M3 6h6M3 17h5M3 38h6M3 49h6" stroke="#58261b" opacity=".7" />
        <path
          d="M16 6h27v40H16Z"
          fill="none"
          stroke="#ecb085"
          strokeWidth=".8"
          opacity=".66"
        />
        <rect x="28.5" y="9" width="11.5" height="27" rx=".7" fill="#f3d8a5" />
        <path
          d="M31 12h6.5v21H31Z"
          stroke="#9c562b"
          strokeWidth=".6"
          fill="none"
        />
        <path d="M34.5 14v7.5m0 2v5.5" stroke="#885638" strokeWidth="1.5" />
        <path d="M17 51V65L21 62L25 65V51Z" fill="#d49851" />
      </g>
      <g transform="rotate(36 56 41)">
        <path d="M53 18h6v34h-6Z" fill="#daa959" />
        <path d="M57.5 18h1.5v34h-1.5Z" fill="#77402a" />
        <rect x="53" y="48" width="6" height="5" rx="1" fill="#6a4227" />
        <path d="M53 53H59Q61 58 56 65Q52 61 53 53" fill="#f3d8a6" />
        <path d="M53 58Q56 60 59 57L56 65Z" fill="#3a271d" />
        <path d="M53 21H59M53 50H59" stroke="#f8ce77" strokeWidth="1.4" />
      </g>
    </svg>
  );
}

export function CollectionArt() {
  return (
    <svg className="lesson-symbol" viewBox="0 0 72 72" aria-hidden="true">
      <defs>
        <linearGradient id="club-diagram" x2=".78" y2="1">
          <stop stopColor="#f6d49a" />
          <stop offset="1" stopColor="#ad7740" />
        </linearGradient>
        <radialGradient id="club-man" cx=".38" cy=".24" r=".78">
          <stop stopColor="#fff4d1" />
          <stop offset=".8" stopColor="#f2cf94" />
          <stop offset="1" stopColor="#d8a467" />
        </radialGradient>
      </defs>
      <g transform="rotate(10 37 35)">
        <rect
          x="19"
          y="7"
          width="40"
          height="51"
          rx="3"
          fill="#4b5848"
          stroke="#8e8e68"
        />
        <path
          d="M24 12H54V53H24Z"
          stroke="#c8b88a"
          fill="none"
          strokeWidth=".7"
        />
      </g>
      <g transform="rotate(-10 33 36)">
        <rect
          x="10"
          y="10"
          width="43"
          height="52"
          rx="3"
          fill="#84552c"
          stroke="#c79753"
        />
        <rect
          x="10"
          y="8"
          width="43"
          height="51"
          rx="3"
          fill="url(#club-diagram)"
          stroke="#ffdc9b"
        />
        <path
          d="M14 13H49V54H14ZM21 13V54M28 13V54M35 13V54M42 13V54M14 20H49M14 27H49M14 34H49M14 41H49M14 48H49M21 13L35 27M35 13L21 27"
          fill="none"
          stroke="#6c492b"
          strokeWidth=".75"
          opacity=".78"
        />
        <circle cx="21" cy="34" r="3.6" fill="#a53424" stroke="#ffe3a6" />
        <circle cx="35" cy="20" r="3.6" fill="#2b3229" stroke="#ffe3a6" />
      </g>
      <circle cx="48" cy="49" r="17" fill="#78411e" />
      <circle cx="48" cy="46" r="17" fill="url(#club-man)" stroke="#ffe2a9" />
      <circle
        cx="48"
        cy="46"
        r="14"
        fill="none"
        stroke="#8c2218"
        strokeWidth="1.5"
      />
      <text
        x="48"
        y="54"
        fontSize="23"
        fill="#8c2218"
        textAnchor="middle"
        fontFamily="Chuhan Pieces,serif"
      >
        {zhMessages['piece.red.h']}
      </text>
    </svg>
  );
}

export function EditorArt() {
  return (
    <svg className="lesson-symbol" viewBox="0 0 72 72" aria-hidden="true">
      <defs>
        <linearGradient id="cq-ed" x1="0" y1="0" x2=".75" y2="1">
          <stop stopColor="#c1cf9f" />
          <stop offset="1" stopColor="#628975" />
        </linearGradient>
        <linearGradient id="cq-gem" x1=".1" x2=".9" y2=".95">
          <stop stopColor="#fff1cc" />
          <stop offset="1" stopColor="#d49c58" />
        </linearGradient>
      </defs>
      <g transform="rotate(-9 36 35)">
        <rect
          x="7"
          y="10"
          width="51"
          height="55"
          rx="4"
          fill="#24342c"
          stroke="#98784e"
        />
        <rect
          x="7"
          y="6"
          width="51"
          height="55"
          rx="4"
          fill="url(#cq-ed)"
          stroke="#d3c691"
        />
        <path
          d="M12 11H53V56H12ZM22 11V56M32 11V56M42 11V56M12 22H53M12 33H53M12 44H53M22 11L42 33M42 11L22 33"
          stroke="#193a2d"
          fill="none"
          strokeWidth=".85"
        />
        <circle cx="22" cy="22" r="5.5" fill="#1f352d" stroke="#f4dc99" />
        <path d="M32 38v12M26 44h12" stroke="#fff3c1" strokeWidth="2.2" />
      </g>
      <circle cx="51" cy="48" r="16.5" fill="#7c441f" />
      <circle cx="51" cy="45" r="16.5" fill="url(#cq-gem)" stroke="#ffe5ac" />
      <circle
        cx="51"
        cy="45"
        r="13"
        fill="none"
        stroke="#992e22"
        strokeWidth="1.4"
      />
      <text
        x="51"
        y="52"
        fontSize="21"
        fontFamily="Chuhan Pieces,serif"
        textAnchor="middle"
        fill="#92261d"
      >
        {zhMessages['piece.red.p']}
      </text>
    </svg>
  );
}
