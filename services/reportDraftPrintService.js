// R17: printing shows the frozen approved email exactly as the family will
// receive it. Re-rendering here could drift from what was approved, so the
// snapshot is the source of truth; only paper sizing is added.
const PRINT_STYLES = `
  @page { size: A4; margin: 12mm; }
  @media print {
    html, body { background: #ffffff !important; }
    .em-shell { padding: 0 !important; background: #ffffff !important; }
    .em-header, .em-kpi-value { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    table { page-break-inside: auto; }
    tr, td, img { page-break-inside: avoid; }
  }
`;

export const renderDraftPrintHtml = (snapshot) => {
  const html = String(snapshot?.html || "").trim();
  if (!html) return "";

  const styleBlock = `<style>${PRINT_STYLES}</style>`;

  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `${styleBlock}</head>`);
  }
  return `${styleBlock}${html}`;
};
