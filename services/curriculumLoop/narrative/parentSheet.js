/**
 * D3: one printable A4 sheet per student for a parent meeting. The caller
 * supplies only engine-derived levels and the teacher's saved next step, so
 * staff notes, set-aside reasons and teacher-check notes never reach this
 * page. Every authored value is escaped before it is written.
 */

const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const LABELS = {
    en: {
        title: 'Parent meeting sheet',
        teacher: 'Teacher',
        unit: 'Unit',
        standards: 'Standards',
        goingWell: 'Going well',
        helpGiven: 'Help given',
        nextStep: 'Next step',
        recentAnswers: 'Recent answers',
        noAnswers: 'No recent answers yet.',
        generated: 'Prepared',
        levels: {
            met: 'Met',
            not_yet: 'Still working on',
            insufficient: 'Not enough answers yet',
            no_evidence: 'No answers yet'
        }
    },
    ar: {
        title: 'ورقة لقاء ولي الأمر',
        teacher: 'المعلم',
        unit: 'الوحدة',
        standards: 'المعايير',
        goingWell: 'نقاط القوة',
        helpGiven: 'الدعم المقدم',
        nextStep: 'الخطوة التالية',
        recentAnswers: 'أحدث الإجابات',
        noAnswers: 'لا توجد إجابات حديثة بعد.',
        generated: 'تاريخ الإعداد',
        levels: {
            met: 'أتقن',
            not_yet: 'ما زال يعمل عليه',
            insufficient: 'إجابات غير كافية بعد',
            no_evidence: 'لا توجد إجابات بعد'
        }
    }
};

const dateText = (value) => {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return '';
    return date.toISOString().slice(0, 10);
};

const levelLabel = (table, level) => table.levels[level] || table.levels.no_evidence;

/**
 * Builds the full printable document. `summary` is the student summary built
 * by buildStudentSummary; `recentAnswers` are the student's own evidence rows.
 */
export const buildParentSheetHtml = ({
    lang = 'en',
    school = {},
    teacherName = '',
    unitTitle = '',
    student = {},
    standards = [],
    summary = {},
    recentAnswers = [],
    generatedAt = null
} = {}) => {
    const rtl = lang === 'ar';
    const table = LABELS[rtl ? 'ar' : 'en'];
    const primary = String(school?.settings?.branding?.primaryColor || '#3b82f6');
    const schoolName = String(school?.name || '');

    const standardRows = (Array.isArray(standards) ? standards : []).map((standard) => `
        <tr>
            <td class="code">${escapeHtml(standard.code)}</td>
            <td>${escapeHtml(standard.name)}</td>
            <td class="level level-${escapeHtml(standard.level || 'no_evidence')}">${escapeHtml(levelLabel(table, standard.level))}</td>
        </tr>`).join('');

    const helpItems = (Array.isArray(summary?.workingOn?.help) ? summary.workingOn.help : [])
        .map((entry) => `<li>${escapeHtml(entry.text)}</li>`)
        .join('');

    const answerRows = (Array.isArray(recentAnswers) ? recentAnswers : []).map((entry) => `
        <tr>
            <td>${escapeHtml(dateText(entry.date))}</td>
            <td>${escapeHtml(entry.title)}</td>
            <td class="percent">${Number.isFinite(Number(entry.percent)) ? `${escapeHtml(entry.percent)}%` : ''}</td>
        </tr>`).join('');

    return `<!DOCTYPE html>
<html lang="${rtl ? 'ar' : 'en'}"${rtl ? ' dir="rtl"' : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(table.title)} - ${escapeHtml(student.name)}</title>
<style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: ${rtl ? '"Segoe UI", Tahoma, "Noto Naskh Arabic", sans-serif' : '"Segoe UI", Arial, sans-serif'}; color: #0f172a; font-size: 12.5px; }
    header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 3px solid ${escapeHtml(primary)}; padding-bottom: 10px; }
    .school { font-size: 18px; font-weight: 700; color: ${escapeHtml(primary)}; }
    .doc-title { font-size: 12px; color: #475569; }
    h1 { font-size: 22px; margin: 16px 0 2px; }
    .meta { color: #475569; font-size: 11.5px; }
    h2 { font-size: 13px; margin: 18px 0 6px; text-transform: uppercase; letter-spacing: .04em; color: ${escapeHtml(primary)}; }
    p { margin: 4px 0; line-height: 1.45; }
    ul { margin: 4px 0; padding-inline-start: 18px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: start; padding: 5px 6px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    th { font-size: 11px; color: #475569; font-weight: 600; }
    td.code { font-weight: 600; white-space: nowrap; }
    .level { white-space: nowrap; }
    .level-met { color: #047857; font-weight: 600; }
    .level-not_yet { color: #b45309; }
    .level-insufficient, .level-no_evidence { color: #64748b; }
    .percent { text-align: end; font-variant-numeric: tabular-nums; }
    .next-step { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; }
    footer { margin-top: 18px; padding-top: 8px; border-top: 1px solid #e2e8f0; color: #64748b; font-size: 10.5px; }
</style>
</head>
<body>
<header>
    <div>
        <div class="school">${escapeHtml(schoolName)}</div>
        <div class="doc-title">${escapeHtml(table.title)}</div>
    </div>
    <div class="doc-title">${escapeHtml(table.unit)}: ${escapeHtml(unitTitle)}</div>
</header>

<h1>${escapeHtml(student.name)}</h1>
<div class="meta">${escapeHtml(table.teacher)}: ${escapeHtml(teacherName)} · ${escapeHtml(dateText(generatedAt))}</div>

<h2>${escapeHtml(table.standards)}</h2>
<table>
    <tbody>${standardRows}</tbody>
</table>

<h2>${escapeHtml(table.goingWell)}</h2>
<p>${escapeHtml(summary?.strongIn?.text)}</p>
<p>${escapeHtml(summary?.workingOn?.text)}</p>
${summary?.workingOn?.waitingText ? `<p>${escapeHtml(summary.workingOn.waitingText)}</p>` : ''}

${helpItems ? `<h2>${escapeHtml(table.helpGiven)}</h2><ul>${helpItems}</ul>` : ''}

<h2>${escapeHtml(table.nextStep)}</h2>
<div class="next-step"><p>${escapeHtml(summary?.nextStep?.text)}</p></div>

<h2>${escapeHtml(table.recentAnswers)}</h2>
${answerRows
        ? `<table><tbody>${answerRows}</tbody></table>`
        : `<p>${escapeHtml(table.noAnswers)}</p>`}

<footer>${escapeHtml(table.generated)}: ${escapeHtml(dateText(generatedAt))}</footer>
</body>
</html>`;
};

export default buildParentSheetHtml;
