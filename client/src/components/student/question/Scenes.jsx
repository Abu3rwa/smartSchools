/** Pictures for the pages without a question. Decoration only. */
export const IslandScene = () => (
  <svg viewBox="0 0 390 270" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
    <circle cx="306" cy="74" r="50" fill="#fff6d6" /><circle cx="306" cy="74" r="32" fill="#ffd25e" />
    <rect x="-800" y="176" width="2000" height="94" fill="#1787a3" />
    <g stroke="#a8e3e8" strokeWidth="4" strokeLinecap="round"><path d="M24 210h40M306 204h44M330 240h36M44 248h30" /></g>
    <ellipse cx="195" cy="216" rx="120" ry="28" fill="#f8d98c" /><path d="M100 212c14-74 176-80 190 0z" fill="#57ad74" />
    <path d="M198 158V44" stroke="#5c3a21" strokeWidth="7" strokeLinecap="round" /><path d="M202 44l82 28-82 30z" fill="#d9503a" />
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

const Cloud = ({ x, y, size = 1 }) => (
  <path transform={`translate(${x} ${y}) scale(${size})`} d="M14 40a16 16 0 0 1 3-31 24 24 0 0 1 45-5 18 18 0 0 1 27 14 11 11 0 0 1-1 22z" fill="#ffffff" />
);

const Palm = ({ x, y, size = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${size})`}>
    <path d="M0 0c-4-30 2-54 14-76" fill="none" stroke="#8a5a33" strokeWidth="9" strokeLinecap="round" />
    <path d="M14-78c-18-20-42-16-54 6 20-8 38-6 54-6zM14-78c-8-26 4-40 28-42-6 16-14 30-28 42zM14-78c20-16 44-8 50 16-16-12-32-16-50-16zM14-78c-20-2-34 16-32 38 8-18 18-28 32-38zM14-78c16 2 26 20 20 40-4-16-10-28-20-40z" fill="#3f8f5f" />
  </g>
);

/*
 * The wide picture behind a white card at its start side. It stays at the end
 * side and grows with the card, so what matters is drawn from 740 to 1180.
 */
const SeaView = ({ children }) => (
  <svg viewBox="0 0 1200 360" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
    <circle cx="1098" cy="92" r="56" fill="#fef3c7" /><circle cx="1098" cy="92" r="36" fill="#ffd25e" />
    <Cloud x={762} y={52} /><Cloud x={640} y={112} size={0.8} /><Cloud x={1086} y={128} size={0.75} />
    <path d="M430 246c80-50 170-52 250-20 90-46 190-48 280-6 70-34 160-32 240 6v28H430z" fill="#8cc6cf" />
    <rect x="-1200" y="246" width="2400" height="114" fill="#1787a3" />
    <g stroke="#a8e3e8" strokeWidth="4" strokeLinecap="round"><path d="M640 282h40M712 332h50M768 296h34M1112 288h46M1086 338h56M890 344h44M610 340h30" /></g>
    {children}
  </svg>
);

export const IslandView = () => (
  <SeaView>
    <path d="M668 262h56l-9 15h-38z" fill="#f59e0b" /><path d="M694 260v-52" stroke="#5c3a21" strokeWidth="4" strokeLinecap="round" /><path d="M699 212c18 12 24 28 22 44h-22z" fill="#ffffff" />
    <ellipse cx="944" cy="292" rx="172" ry="34" fill="#f8d98c" />
    <Palm x={1040} y={274} size={1.15} />
    <path d="M806 286c22-100 226-108 250 0z" fill="#57ad74" />
    <path d="M922 214V70" stroke="#5c3a21" strokeWidth="8" strokeLinecap="round" /><path d="M926 72l104 34-104 36z" fill="#f59e0b" />
    <Palm x={840} y={284} size={0.8} />
  </SeaView>
);

export const SailView = () => (
  <SeaView>
    <ellipse cx="1118" cy="262" rx="66" ry="13" fill="#f8d98c" /><path d="M1072 260c10-36 84-38 94 0z" fill="#57ad74" /><Palm x={1112} y={236} size={0.7} />
    <path d="M826 288h192l-30 46H858z" fill="#f59e0b" /><path d="M918 286V66" stroke="#5c3a21" strokeWidth="8" strokeLinecap="round" />
    <path d="M928 74c62 46 84 118 78 196h-78z" fill="#ffffff" /><path d="M908 104c-44 46-64 102-66 166h66z" fill="#fde68a" />
    <path d="M922 66l34-12-34-12z" fill="#d9503a" />
  </SeaView>
);
