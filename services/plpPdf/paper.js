// The look that the Family PDF and the Staff PDF share: one colour, one icon
// and one word for each kind of thing, so it also reads in black and white.

export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character]));

/** What someone typed: escaped, with its own reading direction and its line breaks. */
export const typed = (value, tag = 'p') => `<${tag} dir="auto">${escapeHtml(value).replace(/\n/g, '<br>')}</${tag}>`;

/** Any text as one CSS string, with every other character written as a code. */
export const cssString = (value) => `"${[...String(value ?? '')]
    .map((character) => (/[A-Za-z0-9 ]/.test(character) ? character : `\\${character.codePointAt(0).toString(16)} `)).join('')}"`;

const ICONS = {
    positive: '<circle cx="12" cy="12" r="9"/><path d="M8 14c1 2 2.3 3 4 3s3-1 4-3M9 9.5v.01M15 9.5v.01"/>',
    observation: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    reflection: '<path d="M9 18h6M10 21h4M8 14.5A6 6 0 1 1 16 14.5c-.8.8-1 1.5-1 2.5H9c0-1-.2-1.7-1-2.5z"/>',
    problem: '<path d="M12 3.5 22 20.5H2zM12 10v5M12 17.8v.01"/>',
    character: '<path d="m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z"/>',
    academic: '<path d="M12 4 2 9l10 5 10-5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5"/>',
    not_yet: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
    almost: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    met: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.7 2.7L16 9.5"/>',
    award: '<circle cx="12" cy="9" r="5.5"/><path d="M8.5 13.5 7 21l5-2.5L17 21l-1.5-7.5"/>',
    task: '<rect x="4" y="4" width="16" height="17" rx="2"/><path d="m8 12 2.5 2.5L16 9"/>',
    words: '<path d="M4 5h16v11H10l-4 4v-4H4z"/>',
    home: '<path d="M3 11 12 4l9 7M6 9.5V20h12V9.5"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'
};

export const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS.observation}</svg>`;

/** A colour, an icon and a word. */
export const tag = (tone, word) => `<span class="tag is-${tone}">${icon(tone)}${escapeHtml(word)}</span>`;

// client/public/logo.svg, inside the page so the PDF never waits for a file.
export const LOGO = '<svg class="logo" viewBox="0 0 100 100" role="img" aria-label="ClassHope"><rect width="100" height="100" rx="24" fill="#0e5a72"/>'
    + '<g transform="translate(50 50) scale(.94) translate(-50 -51.6)"><g fill="#4fb4cc" transform="translate(0 3)">'
    + ['', ' transform="translate(100 0) scale(-1 1)"'].map((turn) => `<path${turn} d="M18.5 31Q18.5 27.5 22 27.5H24.6Q28 27.5 28.6 31C30.5 43 37.5 52 50 54V68C39.5 69.2 33 74.5 31 82Q30 85.5 26.6 85.5H22Q18.5 85.5 18.5 82Z"/>`).join('')
    + '</g>'
    + [['#dce6ea', ''], ['#fff', ' transform="translate(100 0) scale(-1 1)"']].map(([fill, turn]) => `<path fill="${fill}"${turn} d="M18.5 31Q18.5 27.5 22 27.5H24.6Q28 27.5 28.6 31C30.5 43 37.5 52 50 54V68C39.5 69.2 33 74.5 31 82Q30 85.5 26.6 85.5H22Q18.5 85.5 18.5 82Z"/>`).join('')
    + '<path d="M59.62 20.84A11.6 11.6 0 1 0 59.62 36.36" fill="none" stroke="#ffd25e" stroke-width="8.4" stroke-linecap="round"/></g></svg>';

export const PAPER_CSS = `
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html{background:#fff}
body{margin:0;color:#1c2b33;background:#fff;font:10pt/1.45 "Segoe UI","Noto Sans","Noto Sans Arabic",Tahoma,Arial,sans-serif}
h1,h2,h3,p,ul,ol,dl,dd{margin:0;padding:0}
h1,h2,h3{color:#0e5a72;line-height:1.25;break-after:avoid}
p,li,td,dd,h1,h2,h3{overflow-wrap:anywhere}
.icon{flex:none;width:1.25em;height:1.25em;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;vertical-align:-.25em}
.logo{flex:none;width:11mm;height:11mm}
.tag{display:inline-flex;align-items:center;gap:4px;padding:2px 9px;border:1px solid var(--ink);border-radius:99px;color:var(--ink);background:var(--soft);font-size:8.5pt;font-weight:700;white-space:nowrap}
.is-positive,.is-met{--ink:#0b5d3b;--soft:#e3f5ea}
.is-observation,.is-academic{--ink:#1a4f9c;--soft:#e6effb}
.is-reflection,.is-character{--ink:#5b2f97;--soft:#f0e9fa}
.is-problem,.is-not_yet{--ink:#a11d14;--soft:#fdeae8}
.is-almost{--ink:#6b4a00;--soft:#fff3cf}
.is-lock{--ink:#a11d14;--soft:#fff}
.is-plain{--ink:#33474f;--soft:#eef3f5}
.card{padding:10px 12px;border:1px solid #cfdde2;border-radius:8px;break-inside:avoid}
.small{color:#47595f;font-size:8.5pt}
`;

export const paperDocument = ({ text, title, css, body }) => `<!doctype html><html lang="${text.language}" dir="${text.dir}"><head><meta charset="utf-8">`
    + `<title>${escapeHtml(title)}</title><style>${PAPER_CSS}${css}</style></head><body>${body}</body></html>`;
