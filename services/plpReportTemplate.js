import { cssString, escapeHtml, icon, LOGO, paperDocument, tag, typed } from './plpPdf/paper.js';
import { formatReportDate } from './plpReportModel.js';
import { fill, reportText } from './plpReportText.js';

// The staff report: every note, score, goal and task, for school staff only.

const MAX_OBSERVATION_ROWS = 40;

// The bottom margin holds the student's name and the page number.
export const STAFF_PAGE_MARGIN = '10mm 12mm 15mm';

const chip = (words) => `<span class="tag is-plain">${escapeHtml(words)}</span>`;

const bar = (name, value, max, words = value) => `<div class="bar-row"><span class="bar-label" dir="auto">${escapeHtml(name)}</span>
      <span class="bar-track"><span class="bar-fill" style="width:${max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0}%"></span></span>
      <strong>${escapeHtml(words)}</strong></div>`;

const section = (title, content) => `<section><h2>${escapeHtml(title)}</h2>${content}</section>`;
const empty = (words) => `<p class="empty">${escapeHtml(words)}</p>`;
const fact = (name, value) => (value ? `<p class="fact"><strong>${escapeHtml(name)}:</strong> <span dir="auto">${escapeHtml(value).replace(/\n/g, '<br>')}</span></p>` : '');

const renderHeader = (model, t, periodName) => {
    const { student, period } = model;
    const line = [student.studentId, student.classLabel, `${t.report.teacher}: ${student.teacher}`].filter(Boolean);
    return `<header>${LOGO}<div>
      <p class="eyebrow" dir="auto">${escapeHtml(model.schoolName)} · ${escapeHtml(model.reportTitle)}</p>
      <h1 dir="auto">${escapeHtml(student.name)}</h1>
      <p class="small" dir="auto">${escapeHtml(line.join(' · '))}</p>
      <p class="small">${escapeHtml([periodName, `${t.report.year} ${period.academicYear}`, `${t.report.made} ${formatReportDate(model.generatedAt, t.locale)}`].filter(Boolean).join(' · '))}</p>
    </div></header>`;
};

const renderRoundHead = (model, t) => {
    const { period } = model;
    return `<div class="round"><h2 dir="auto">${escapeHtml(period.round)}</h2>
      <div class="chips">${chip(period.status)}${chip(period.level)}${chip(`${t.report.themeIs}: ${period.theme}`)}${period.awardDecision === 'selected' ? `<span class="tag is-almost">${icon('award')}${escapeHtml(period.award)}</span>` : chip(period.award)}</div>
      ${fact(t.report.awardNote, period.awardReason)}</div>`;
};

const renderMetrics = (model, t) => section(t.report.glance, `<div class="metrics">
    ${model.metrics.map((metric) => `<div class="metric"><span>${escapeHtml(metric.label)}</span><strong>${escapeHtml(metric.value)}</strong></div>`).join('')}
  </div>${model.counters.overdueTasks ? `<p class="late">${icon('problem')} ${escapeHtml(fill(t.report.late, { count: model.counters.overdueTasks }))}</p>` : ''}`);

const renderTraits = (model, t) => section(t.report.strengths, model.traitTally.length
    ? `<p class="small">${escapeHtml(t.report.strengthsHelp)}</p>${model.traitTally.map((row) => bar(row.trait, row.count, model.traitTally[0].count)).join('')}`
    : empty(t.report.strengthsNone));

const renderScores = (model, t) => section(t.report.scores, model.scores.length
    ? `<p class="small">${escapeHtml(t.report.scoresHelp)}</p>${model.scores.map((row) => bar(row.trait, row.score, 5, `${row.score} / 5`)).join('')}`
    : empty(t.report.scoresNone));

const renderTasks = (tasks, t) => {
    if (!tasks.length) return `<p class="small">${escapeHtml(t.report.noTasks)}</p>`;
    const head = ['taskName', 'status', 'dueDate', 'feedback'].map((key) => `<th>${escapeHtml(t.report[key])}</th>`).join('');
    return `<table class="grid"><thead><tr>${head}</tr></thead><tbody>
      ${tasks.map((task) => `<tr><td>${typed(task.title)}${task.instructions ? `<div class="small">${typed(task.instructions)}</div>` : ''}${task.studentNote ? `<div class="small"><strong>${escapeHtml(t.report.wrote)}:</strong> ${typed(task.studentNote, 'span')}</div>` : ''}</td>
        <td>${escapeHtml(task.status)}${task.isOverdue ? `<div>${tag('problem', t.report.pastDue)}</div>` : ''}</td>
        <td>${escapeHtml(task.dueDate || t.report.noDue)}</td>
        <td>${task.feedback ? typed(task.feedback) : `<span class="small">${escapeHtml(t.report.noFeedback)}</span>`}</td></tr>`).join('')}
    </tbody></table>`;
};

const renderGoal = (goal, t) => {
    const words = t.report;
    const steps = goal.milestones.map((step) => `<li><span dir="auto">${escapeHtml(step.title)}</span> ${chip(step.status)}${step.targetDate ? ` <span class="small">${escapeHtml(fill(words.due, { date: step.targetDate }))}</span>` : ''}</li>`);
    const practice = goal.practice.map((item) => `<li><span dir="auto">${escapeHtml(item.label)}${item.detail ? ` · ${escapeHtml(item.detail)}` : ''}</span> ${chip(item.kind)}</li>`);
    return `<article class="goal is-${goal.kind}">
      <div class="goal-head"><h3 dir="auto">${escapeHtml(goal.title)}</h3><div class="chips">${tag(goal.kind, goal.type)}${goal.isMet ? tag('met', goal.status) : chip(goal.status)}</div></div>
      ${goal.description ? typed(goal.description) : ''}
      ${fact(words.start, goal.baseline)}${fact(words.success, goal.successCriteria)}
      <p class="fact"><strong>${escapeHtml(words.target)}:</strong> ${escapeHtml(goal.targetDate || t.notSet)} · <strong>${escapeHtml(words.check)}:</strong> ${escapeHtml(goal.checkInDate || t.notSet)}</p>
      ${steps.length ? `<ul class="list">${steps.join('')}</ul>` : ''}
      ${fact(words.progress, goal.teacherNote)}
      ${fact(words.lastReview, [goal.review, goal.reviewNote].filter(Boolean).join(': '))}
      ${practice.length ? `<p class="fact"><strong>${escapeHtml(words.linked)}</strong></p><ul class="list">${practice.join('')}</ul>` : ''}
    </article>${renderTasks(goal.tasks, t)}`;
};

const renderGoals = (model, t) => {
    if (!model.goals.length && !model.unassignedTasks.length) return section(t.report.goalsTitle, empty(t.report.goalsNone));
    const loose = model.unassignedTasks.length ? `<h3>${escapeHtml(t.report.noGoalTasks)}</h3>${renderTasks(model.unassignedTasks, t)}` : '';
    return section(t.report.goalsTitle, model.goals.map((goal) => renderGoal(goal, t)).join('') + loose);
};

const renderNotes = (model, t, allNotes) => {
    if (!model.observations.length) return section(t.report.log, empty(t.report.logNone));
    const shown = allNotes ? model.observations : model.observations.slice(0, MAX_OBSERVATION_ROWS);
    const omitted = model.observations.length - shown.length;
    return section(t.report.log, `${shown.map((row) => `<article class="note is-${row.kind}">
        <div class="chips">${tag(row.kind, row.type)}<strong dir="auto">${escapeHtml(row.trait)}</strong><span class="small">${escapeHtml(row.date)}</span>${row.needsReview ? chip(t.report.needsCheck) : ''}</div>
        ${typed(row.note)}
        <p class="small" dir="auto">${escapeHtml(t.report.readers)}: ${escapeHtml(row.readers)} · ${escapeHtml(t.report.writer)}: ${escapeHtml(row.teacher)}</p>
      </article>`).join('')}
    ${omitted > 0 ? `<p class="small">${escapeHtml(fill(t.report.omitted, { count: omitted }))}</p>` : ''}`);
};

/** Problems with their next step and the contact with the family. */
const renderProblems = (problems, t) => {
    if (!problems) return '';
    const words = t.report;
    if (!problems.length) return section(words.problems, empty(words.problemsNone));
    return section(words.problems, problems.map((row) => `<article class="note is-problem">
        <div class="chips">${tag('problem', row.category)}${chip(row.severity)}<span class="small">${escapeHtml([row.date, row.place].filter(Boolean).join(' · '))}</span></div>
        ${typed(row.text || words.noNote)}
        ${fact(words.next, row.next || words.noStep)}${fact(words.family, row.contact)}
      </article>`).join(''));
};

const STAFF_CSS = `
.sheet{width:100%;border-collapse:collapse}.sheet>thead{display:table-header-group}
.sheet>thead>tr>td{padding:0 0 8px}.sheet>tbody>tr>td{padding:0}
.sheet+.sheet{break-before:page}
.staff-only{display:flex;align-items:center;justify-content:center;gap:6px;padding:4px 10px;border:1.5px solid #a11d14;border-radius:6px;color:#a11d14;background:#fdeae8;font-weight:700}
header{display:flex;align-items:center;gap:12px;padding-bottom:10px;border-bottom:4px solid #ffd25e}
.eyebrow{color:#0e5a72;font-size:9pt;font-weight:700}h1{font-size:20pt}h2{font-size:13pt;margin-bottom:6px}h3{font-size:11pt}
section{margin-top:16px}.round{margin-top:16px;padding:8px 12px;border-radius:8px;background:#e9f2f5;break-after:avoid}
.chips{display:flex;flex-wrap:wrap;align-items:center;gap:5px 7px}
.metrics{display:grid;grid-template-columns:repeat(5,1fr);gap:8px}.metric{padding:8px;border:1px solid #cfdde2;border-radius:8px;break-inside:avoid}
.metric span{display:block;color:#47595f;font-size:8pt}.metric strong{color:#0e5a72;font-size:11pt}
.late{margin-top:8px;color:#a11d14;font-weight:700}
.bar-row{display:flex;align-items:center;gap:10px;margin-top:5px;break-inside:avoid}.bar-label{flex:0 0 32%}.bar-track{flex:1;height:11px;border:1px solid #9fb6bf;border-radius:6px;overflow:hidden}
.bar-fill{display:block;height:100%;background:#0e5a72}.bar-row strong{flex:0 0 46px}
.goal{margin-top:10px;padding:10px 12px;border:1px solid #cfdde2;border-inline-start:5px solid var(--ink);border-radius:8px;break-inside:avoid}
.goal-head{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px 10px;margin-bottom:4px}
.fact{margin-top:4px}.list{margin:5px 0 0;padding-inline-start:20px}.list li{margin-top:3px}
.note{margin-top:8px;padding:8px 12px;border:1px solid #cfdde2;border-inline-start:5px solid var(--ink);border-radius:8px;break-inside:avoid}.note>p{margin-top:4px}
.grid{width:100%;margin-top:6px;border-collapse:collapse;table-layout:fixed}.grid th,.grid td{padding:5px 7px;border:1px solid #cfdde2;text-align:start;vertical-align:top;font-size:9pt}
.grid th{color:#0e5a72;background:#e9f2f5}.grid tr{break-inside:avoid}.grid th:nth-child(1){width:38%}.grid th:nth-child(2){width:19%}.grid th:nth-child(3){width:15%}
.empty{padding:8px 10px;border-radius:6px;background:#eef3f5}
`;

/**
 * One file for one or more students. Each student is `{ models, problems, periodName }`
 * with one model for each round. "Staff only" is in the table head, which the
 * browser prints again on every page; the name and page number use page
 * margins, which newer browsers print.
 */
export const buildStaffReportHtml = (students, { language = 'en', allNotes = true } = {}) => {
    const t = reportText(language);
    const sheets = students.map(({ models, problems, periodName = '' }, index) => {
        const [first] = models;
        return `<table class="sheet" style="page:student${index}"><thead><tr><td><div class="staff-only">${icon('lock')}${escapeHtml(t.staffOnlyLong)}<span dir="auto">· ${escapeHtml(first.student.name)}</span></div></td></tr></thead><tbody><tr><td>
      ${renderHeader(first, t, periodName)}
      ${models.map((model) => renderRoundHead(model, t) + renderMetrics(model, t) + renderTraits(model, t) + renderScores(model, t) + renderGoals(model, t) + renderNotes(model, t, allNotes)).join('')}
      ${renderProblems(problems, t)}
    </td></tr></tbody></table>`;
    });
    const pages = students.map(({ models: [{ student }] }, index) => `@page student${index}{@bottom-left{content:${cssString(student.name)};font:8pt sans-serif}`
        + `@bottom-right{content:${cssString(`${t.page} `)} counter(page);font:8pt sans-serif}}`).join('');
    return paperDocument({
        text: t, title: `${t.plan}: ${students.length === 1 ? students[0].models[0].student.name : t.staffOnly}`, css: STAFF_CSS + pages, body: sheets.join('')
    });
};

/** The report of one round. */
export const buildPlpReportHtml = (model, { allNotes = false } = {}) => (
    buildStaffReportHtml([{ models: [model] }], { language: model.language, allNotes })
);
