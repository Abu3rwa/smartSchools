/** The picture of each part of the portal, by its label key. Decoration only. */
const PICTURES = {
  reading: {
    background: "#ffd25e",
    drawing: (
      <>
        <ellipse cx="110" cy="104" rx="82" ry="7" fill="#e0ab2c"/><path d="M30 32c30-10 60-6 80 10v60c-20-14-50-18-80-8z" fill="#ffffff"/><path d="M190 32c-30-10-60-6-80 10v60c20-14 50-18 80-8z" fill="#dcebee"/><path d="M44 48c18-4 36-2 52 6M44 62c18-4 36-2 52 6M44 76c18-4 36-2 52 6M124 54c16-8 34-10 52-6M124 68c16-8 34-10 52-6" stroke="#1787a3" strokeWidth="4" fill="none" strokeLinecap="round"/><path d="M150 26h16v42l-8-8-8 8z" fill="#e8604a"/>
      </>
    ),
  },
  myWriting: {
    background: "#ff9b7a",
    drawing: (
      <>
        <path d="M54 20h86l22 22v78H54z" fill="#ffffff"/><path d="M140 20v22h22z" fill="#dcebee"/><path d="M70 50h50M70 66h74M70 82h60M70 98h30" stroke="#b9ccd4" strokeWidth="5" strokeLinecap="round"/><path d="M118 92l54-62 18 16-54 62-24 8z" fill="#f59e0b"/><path d="M181 38l9 8-54 62-10 3z" fill="#c97a00"/><path d="M118 92l18 16-24 8z" fill="#ffe3b8"/><path d="M172 30l8-9c6-5 22 8 18 16l-8 9z" fill="#c4452f"/>
      </>
    ),
  },
  spelling: {
    background: "#9edfc8",
    drawing: (
      <>
        <g fontFamily="Baloo 2, sans-serif" fontWeight="700" fontSize="38" textAnchor="middle" fill="#0d2b45"><g transform="rotate(-6 54 66)"><rect x="28" y="44" width="52" height="56" rx="10" fill="#d8b36a"/><rect x="28" y="38" width="52" height="56" rx="10" fill="#fff0c8"/><text x="54" y="80">a</text></g><rect x="84" y="36" width="52" height="56" rx="10" fill="#d8b36a"/><rect x="84" y="30" width="52" height="56" rx="10" fill="#fff0c8"/><text x="110" y="72">b</text><g transform="rotate(7 166 66)"><rect x="140" y="44" width="52" height="56" rx="10" fill="#d8b36a"/><rect x="140" y="38" width="52" height="56" rx="10" fill="#fff0c8"/><text x="166" y="78">c</text></g></g>
      </>
    ),
  },
  vocabulary: {
    background: "#a9cdfb",
    drawing: (
      <>
        <path d="M40 22h84a14 14 0 0114 14v32a14 14 0 01-14 14H74L54 100V82H40a14 14 0 01-14-14V36a14 14 0 0114-14z" fill="#ffffff"/><path d="M118 50h64a14 14 0 0114 14v24a14 14 0 01-14 14h-6v14l-18-14h-40a14 14 0 01-14-14V64a14 14 0 0114-14z" fill="#0e5a72"/><text x="68" y="66" fontFamily="Baloo 2, sans-serif" fontWeight="700" fontSize="38" textAnchor="middle" fill="#e8604a">Aa</text><path d="M124 68h52M124 84h34" stroke="#ffffff" strokeWidth="6" strokeLinecap="round"/>
      </>
    ),
  },
  myGrades: {
    background: "#f3b765",
    drawing: (
      <>
        <rect x="58" y="20" width="92" height="100" rx="10" fill="#0e5a72"/><path d="M68 32h72v88H68z" fill="#ffffff"/><path d="M118 32h22v88h-22z" fill="#dcebee"/><rect x="86" y="10" width="36" height="20" rx="7" fill="#ffd25e"/><path d="M78 52l5 5 9-10M78 74l5 5 9-10M78 96l5 5 9-10" stroke="#2f7d50" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round"/><path d="M101 53h28M101 75h28M101 97h20" stroke="#b9ccd4" strokeWidth="5" strokeLinecap="round"/><path d="M152 118l-6-24 16 6 16-6-6 24-10-7z" fill="#c4452f"/><circle cx="162" cy="78" r="25" fill="#e8604a"/><path d="M162 62l5 10 11 1-8 8 2 11-10-5-10 5 2-11-8-8 11-1z" fill="#ffffff"/>
      </>
    ),
  },
  mapTestPrep: {
    background: "#bfe39a",
    drawing: (
      <>
        <path d="M10 120l62-72 40 44 38-60 62 88z" fill="#4f9a5f"/><path d="M150 32l62 88h-44l-26-40z" fill="#3a7d4b"/><path d="M150 32l-16 25 10 6 8-8 10 6 6-4z" fill="#ffffff"/><path d="M150 32V8" stroke="#5c3a21" strokeWidth="4"/><path d="M152 8l28 8-28 9z" fill="#e8604a"/>
      </>
    ),
  },
  skillpath: {
    background: "#ffb4c4",
    drawing: (
      <>
        <path d="M24 96h44v24H24z" fill="#ffffff"/><path d="M68 76h44v44H68z" fill="#dcebee"/><path d="M112 56h44v64h-44z" fill="#ffffff"/><path d="M156 36h44v84h-44z" fill="#dcebee"/><path d="M178 2l8 16 18 2-13 12 4 17-17-9-16 9 3-17-13-12 18-2z" fill="#f59e0b"/><circle cx="46" cy="82" r="12" fill="#0e5a72"/><circle cx="90" cy="62" r="12" fill="#0e5a72"/><circle cx="134" cy="42" r="12" fill="#0e5a72" opacity=".35"/>
      </>
    ),
  },
  games: {
    background: "#8fd3e8",
    drawing: (
      <>
        <path d="M0 98c60-16 150-16 220 0v22H0z" fill="#e2b35a"/><path d="M52 66c-6-30 8-46 26-46h62c18 0 32 16 26 46z" fill="#ffffff"/><path d="M118 20h22c18 0 32 16 26 46h-38c4-18 0-36-10-46z" fill="#dcebee"/><path d="M84 20c-8 14-10 30-8 46M110 20c6 14 8 30 6 46" stroke="#b9ccd4" strokeWidth="3" fill="none"/><path d="M46 66h126l-8 20H56z" fill="#a8652f"/><g fill="none" stroke="#5c3a21" strokeWidth="5"><circle cx="74" cy="92" r="16"/><circle cx="146" cy="92" r="16"/><path d="M74 76v32M58 92h32M146 76v32M130 92h32" strokeWidth="3"/></g>
      </>
    ),
  },
  aiTutor: {
    background: "#cfc2fa",
    drawing: (
      <>
        <path d="M110 24V10" stroke="#0d2b45" strokeWidth="5"/><circle cx="110" cy="9" r="7" fill="#f59e0b"/><rect x="66" y="24" width="88" height="66" rx="22" fill="#ffffff"/><path d="M130 24h2a22 22 0 0122 22v22a22 22 0 01-22 22h-2z" fill="#dcebee"/><rect x="78" y="38" width="64" height="36" rx="16" fill="#0d2b45"/><circle cx="96" cy="54" r="6" fill="#58c3cf"/><circle cx="124" cy="54" r="6" fill="#58c3cf"/><path d="M102 64c5 4 11 4 16 0" stroke="#58c3cf" strokeWidth="3" fill="none" strokeLinecap="round"/><path d="M72 120c0-18 16-24 38-24s38 6 38 24z" fill="#0e5a72"/><rect x="54" y="46" width="12" height="24" rx="6" fill="#f59e0b"/><rect x="154" y="46" width="12" height="24" rx="6" fill="#f59e0b"/>
      </>
    ),
  },
  plp: {
    background: "#ffe39a",
    drawing: (
      <>
        <path d="M110 84C110 60 112 44 110 26" stroke="#2f7d50" strokeWidth="6" fill="none"/><path d="M110 62c-34 4-50-14-50-34 30-2 50 10 50 34z" fill="#57ad74"/><path d="M110 50c4-28 26-40 52-34 0 24-22 38-52 34z" fill="#3f9461"/><path d="M76 82h68l-8 38H84z" fill="#e8604a"/><path d="M118 82h26l-8 38h-20z" fill="#c4452f"/><rect x="70" y="76" width="80" height="12" rx="4" fill="#f27f69"/>
      </>
    ),
  },
};

const SectionPicture = ({ name, icon: Icon }) => {
  const picture = PICTURES[name];
  if (!picture) {
    return <span className="student-card-icon" aria-hidden="true"><Icon size={56} /></span>;
  }
  return (
    <svg viewBox="0 0 220 120" aria-hidden="true" style={{ background: picture.background }}>
      {picture.drawing}
    </svg>
  );
};

export default SectionPicture;
