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
        <g fill="#0d2b45"><g transform="rotate(-6 54 66)"><rect x="28" y="44" width="52" height="56" rx="10" fill="#d8b36a"/><rect x="28" y="38" width="52" height="56" rx="10" fill="#fff0c8"/><path fill="#0d2b45" d="M53.6 76.4Q54.4 76.4 55.3 76.2Q56.1 76 56.5 75.8V72.2L53.3 72.5Q52 72.6 51.3 73Q50.5 73.5 50.5 74.4Q50.5 75.3 51.2 75.8Q52 76.4 53.6 76.4ZM53.3 61.2Q57.3 61.2 59.6 62.8Q62 64.5 62 68V76.6Q62 77.5 61.5 78.1Q61 78.7 60.3 79.1Q59.1 79.8 57.4 80.2Q55.7 80.6 53.6 80.6Q49.7 80.6 47.4 79.1Q45.1 77.6 45.1 74.6Q45.1 72 46.7 70.6Q48.3 69.2 51.4 68.9L56.5 68.4V67.9Q56.5 66.6 55.5 66.1Q54.5 65.5 52.6 65.5Q51.2 65.5 49.8 65.8Q48.4 66.2 47.3 66.6Q46.8 66.3 46.5 65.7Q46.2 65.1 46.2 64.4Q46.2 62.8 47.9 62.1Q49 61.6 50.5 61.4Q52 61.2 53.3 61.2Z"/></g><rect x="84" y="36" width="52" height="56" rx="10" fill="#d8b36a"/><rect x="84" y="30" width="52" height="56" rx="10" fill="#fff0c8"/><path fill="#0d2b45" d="M110.8 53.2Q113.3 53.2 115.3 54.3Q117.3 55.4 118.5 57.5Q119.7 59.6 119.7 62.8Q119.7 66 118.5 68.2Q117.2 70.3 115 71.4Q112.7 72.6 109.7 72.6Q107.4 72.6 105.7 72Q104 71.4 102.9 70.7Q102.1 70.1 101.7 69.4Q101.3 68.7 101.3 67.8V47.3Q101.6 47.1 102.3 47Q103 46.9 103.8 46.9Q105.4 46.9 106.1 47.5Q106.9 48.1 106.9 49.6V54.1Q107.4 53.8 108 53.6Q109.3 53.2 110.8 53.2ZM106.8 58.5V67.4Q107.3 67.7 108 67.9Q108.7 68.1 109.7 68.1Q111.6 68.1 112.8 66.8Q113.9 65.5 113.9 62.8Q113.9 60.1 112.8 58.9Q111.7 57.6 109.8 57.6Q108.6 57.6 107.6 58.1Q107.2 58.3 106.8 58.5Z"/><g transform="rotate(7 166 66)"><rect x="140" y="44" width="52" height="56" rx="10" fill="#d8b36a"/><rect x="140" y="38" width="52" height="56" rx="10" fill="#fff0c8"/><path fill="#0d2b45" d="M168.8 63.7Q166.8 63.7 165.3 65Q163.8 66.4 163.8 69Q163.8 71.5 165.2 72.8Q166.6 74.1 168.8 74.1Q170 74.1 171 73.8Q171.9 73.4 172.6 73.1Q173.2 73.5 173.6 74.1Q173.9 74.6 173.9 75.4Q173.9 76.8 172.4 77.7Q170.9 78.6 168.2 78.6Q165.2 78.6 162.9 77.5Q160.6 76.4 159.3 74.2Q158.1 72.1 158.1 69Q158.1 65.7 159.5 63.5Q160.8 61.4 163.1 60.3Q165.4 59.2 168 59.2Q170.6 59.2 172.1 60.1Q173.6 61.1 173.6 62.5Q173.6 63.2 173.3 63.7Q173 64.3 172.6 64.7Q171.9 64.3 170.9 64Q170 63.7 168.8 63.7Z"/></g></g>
      </>
    ),
  },
  vocabulary: {
    background: "#a9cdfb",
    drawing: (
      <>
        <path d="M40 22h84a14 14 0 0114 14v32a14 14 0 01-14 14H74L54 100V82H40a14 14 0 01-14-14V36a14 14 0 0114-14z" fill="#ffffff"/><path d="M118 50h64a14 14 0 0114 14v24a14 14 0 01-14 14h-6v14l-18-14h-40a14 14 0 01-14-14V64a14 14 0 0114-14z" fill="#0e5a72"/><path fill="#e8604a" d="M54 60.9Q53.9 61.3 53.8 61.7Q53.6 62.5 53.3 63.3Q53.1 64 52.9 64.7Q52.7 65.4 52.5 66Q52.1 66.1 51.6 66.2Q51.1 66.4 50.3 66.4Q48.7 66.4 47.9 65.8Q47.1 65.2 47.1 64.1Q47.1 63.7 47.2 63.2Q47.3 62.7 47.5 62Q47.9 60.8 48.5 58.9Q49.1 57 49.9 54.8Q50.6 52.5 51.4 50.4Q52.2 48.2 52.8 46.4Q53.5 44.6 53.9 43.5Q54.4 43.2 55.6 42.9Q56.8 42.6 57.9 42.6Q59.5 42.6 60.8 43.1Q62.1 43.6 62.5 44.6Q63.2 46.6 64 49.3Q64.9 51.9 65.8 54.8Q66.6 57.7 67.4 60.4Q68.3 63.1 68.9 65.3Q68.5 65.7 67.7 66.1Q66.9 66.4 65.8 66.4Q64.2 66.4 63.6 65.8Q62.9 65.2 62.6 64.1L61.7 60.9ZM58.1 47.8H57.9Q57.5 49 57 50.5Q56.4 51.9 55.9 53.5Q55.5 55 55 56.4H60.6Q60.2 54.8 59.8 53.3Q59.3 51.7 58.8 50.3Q58.4 48.9 58.1 47.8ZM79.3 62.4Q80.2 62.4 81.1 62.2Q81.9 62 82.3 61.8V58.2L79.1 58.5Q77.8 58.6 77 59Q76.3 59.5 76.3 60.4Q76.3 61.3 77 61.8Q77.7 62.4 79.3 62.4ZM79.1 47.2Q83 47.2 85.4 48.8Q87.8 50.5 87.8 54V62.6Q87.8 63.5 87.3 64.1Q86.8 64.7 86 65.1Q84.9 65.8 83.2 66.2Q81.5 66.6 79.3 66.6Q75.4 66.6 73.1 65.1Q70.8 63.6 70.8 60.6Q70.8 58 72.4 56.6Q74 55.2 77.2 54.9L82.2 54.4V53.9Q82.2 52.6 81.2 52.1Q80.2 51.5 78.4 51.5Q76.9 51.5 75.5 51.8Q74.2 52.2 73.1 52.6Q72.6 52.3 72.3 51.7Q72 51.1 72 50.4Q72 48.8 73.7 48.1Q74.8 47.6 76.3 47.4Q77.7 47.2 79.1 47.2Z"/><path d="M124 68h52M124 84h34" stroke="#ffffff" strokeWidth="6" strokeLinecap="round"/>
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
