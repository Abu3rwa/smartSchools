/** Pictures for the pages without a question. Decoration only. */
export const IslandScene = ({ flag = '#d9503a' }) => (
  <svg viewBox="0 0 390 270" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
    <circle cx="306" cy="74" r="50" fill="#fff6d6" /><circle cx="306" cy="74" r="32" fill="#ffd25e" />
    <rect x="-800" y="176" width="2000" height="94" fill="#1787a3" />
    <g stroke="#a8e3e8" strokeWidth="4" strokeLinecap="round"><path d="M24 210h40M306 204h44M330 240h36M44 248h30" /></g>
    <ellipse cx="195" cy="216" rx="120" ry="28" fill="#f8d98c" /><path d="M100 212c14-74 176-80 190 0z" fill="#57ad74" />
    <path d="M198 158V44" stroke="#5c3a21" strokeWidth="7" strokeLinecap="round" /><path d="M202 44l82 28-82 30z" fill={flag} />
  </svg>
);

export const RaftScene = () => (
  <svg viewBox="0 0 390 230" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
    <circle cx="84" cy="66" r="28" fill="#ffd25e" />
    <rect x="-800" y="150" width="2000" height="80" fill="#1787a3" />
    <g stroke="#8a5a33" strokeWidth="13" strokeLinecap="round"><path d="M134 154h124M126 168h140" /></g>
    <path d="M196 148V56" stroke="#5c3a21" strokeWidth="6" strokeLinecap="round" /><path d="M202 60c34 18 46 44 44 72h-44z" fill="#ffffff" />
    <g stroke="#a8e3e8" strokeWidth="4" strokeLinecap="round"><path d="M40 184h44M296 178h50M170 200h56M60 212h30" /></g>
  </svg>
);

export const SailScene = () => (
  <svg viewBox="0 0 1200 380" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
    <circle cx="1078" cy="84" r="54" fill="#fff6d6" /><circle cx="1078" cy="84" r="34" fill="#ffd25e" />
    <path d="M480 270c90-46 190-50 270-22 110-44 280-44 450 0v32H480z" fill="#8cc6cf" />
    <rect x="-1200" y="268" width="2400" height="112" fill="#1787a3" />
    <g stroke="#a8e3e8" strokeWidth="4" strokeLinecap="round"><path d="M760 326h40M1010 300h44M800 360h50M1000 350h38M1110 330h40" /></g>
    <g transform="translate(150 0)">
      <path d="M690 304h132l-20 34h-92z" fill="#f59e0b" /><path d="M752 302V142" stroke="#5c3a21" strokeWidth="7" strokeLinecap="round" />
      <path d="M760 150c44 34 60 86 56 138h-56z" fill="#ffffff" /><path d="M744 172c-32 34-46 74-48 116h48z" fill="#fde68a" />
    </g>
  </svg>
);
