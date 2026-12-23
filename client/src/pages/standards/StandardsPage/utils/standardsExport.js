import { toCsv } from '../../../../utils/csvCells.js';

/** Column names the Standards import reads, so an exported file can be imported again. */
export const STANDARDS_EXPORT_HEADERS = [
    'code',
    'name',
    'description',
    'grade',
    'category',
    'masteryThreshold',
    'masteryMinQuestions',
    'subject',
    'isActive'
];

/* The import reads one standard per line and treats tabs as separators. */
const singleLine = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

export const buildStandardsCsv = (standards) => toCsv([
    STANDARDS_EXPORT_HEADERS,
    ...standards.map((standard) => [
        singleLine(standard.code),
        singleLine(standard.name),
        singleLine(standard.description),
        standard.gradeLevel ?? '',
        singleLine(standard.category),
        standard.masteryThreshold ?? '',
        standard.masteryMinQuestions ?? '',
        singleLine(standard.subject?.name),
        standard.isActive === false ? 'false' : 'true'
    ])
]);

export const buildStandardsExportFileName = (date = new Date()) => {
    const pad = (value) => String(value).padStart(2, '0');
    return `standards-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.csv`;
};

const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** `columns` is a list of { label, value(standard) } so the caller owns the wording. */
export const buildStandardsPrintHtml = ({ standards, title, summary, columns, language = 'en', direction = 'ltr' }) => `<!DOCTYPE html>
<html lang="${escapeHtml(language)}" dir="${escapeHtml(direction)}">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>
@page { size: A4; margin: 14mm; }
body { margin: 0; color: #101828; font: 10pt/1.4 "Segoe UI", Tahoma, Arial, sans-serif; }
h1 { margin: 0 0 4px; font-size: 16pt; }
p { margin: 0 0 12px; color: #475467; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { padding: 6px 8px; border: 1px solid #d0d5dd; text-align: start; vertical-align: top; }
th { background: #f2f4f7; font-size: 9pt; }
td:first-child { white-space: nowrap; font-weight: 600; }
</style>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(summary)}</p>
<table>
<thead><tr>${columns.map((column) => `<th>${escapeHtml(column.label)}</th>`).join('')}</tr></thead>
<tbody>${standards.map((standard) => `<tr>${columns.map((column) => `<td>${escapeHtml(column.value(standard))}</td>`).join('')}</tr>`).join('')}</tbody>
</table>
</body>
</html>`;
