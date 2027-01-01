import { formatReportDate } from '../plpReportModel.js';
import { fill, reportText } from '../plpReportText.js';
import { escapeHtml, icon, LOGO, paperDocument, tag, typed } from './paper.js';

// Two A4 pages for a family: warm, short and simple. It draws the family model
// and knows nothing else.

export const FAMILY_PAGE_MARGIN = '0';

const FAMILY_CSS = `
.page{display:flex;flex-direction:column;gap:5mm;width:210mm;max-width:100%;min-height:296mm;margin:0 auto;padding:11mm 13mm 9mm;break-after:page;font-size:10.5pt}
.page:last-child{break-after:auto}
.top{display:flex;align-items:center;gap:10px;padding-bottom:4mm;border-bottom:4px solid #ffd25e}.top>div{flex:1;min-width:0}
.top h1{font-size:19pt}.top p{color:#47595f}.top .plan{color:#0e5a72;font-weight:700}
.about{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.about div{padding:7px 10px;border-radius:8px;background:#e9f2f5}
.about dt{color:#47595f;font-size:8.5pt}.about dd{font-weight:700}
.hello{font-size:16pt;color:#0e5a72;font-weight:700}
h2{display:flex;align-items:center;gap:7px;margin-bottom:2.5mm;font-size:13pt}
.strengths{display:grid;grid-template-columns:repeat(3,1fr);gap:9px}.strength{padding:11px 12px;border:1px solid var(--ink);border-radius:10px;color:var(--ink);background:var(--soft);break-inside:avoid}
.strength strong{display:block;font-size:13pt;line-height:1.25}
.saw{display:flex;flex-direction:column;gap:8px}.saw .card{border-inline-start:5px solid var(--ink)}.saw .card>p:first-child{margin-bottom:5px;font-size:11pt}
.awards{display:flex;flex-wrap:wrap;gap:8px}.award{display:flex;align-items:center;gap:8px;padding:7px 12px;border:1px solid #c99a1c;border-radius:10px;background:#fff6dc;break-inside:avoid}
.award .icon{width:1.8em;height:1.8em;color:#7a5600}.award span{display:block;font-size:8.5pt;color:#47595f}
.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(70mm,1fr));gap:9px;align-items:stretch}
.goal{border-top:6px solid var(--ink);break-inside:avoid}.goal h3{margin:6px 0;font-size:12pt;color:#1c2b33}.goal dt{margin-top:6px;color:#47595f;font-size:8.5pt;font-weight:700}
.goal h2{margin:0;color:var(--ink)}
.done{font-size:13pt;font-weight:700;color:#0e5a72}.words{border-color:#9b7cc8;background:#faf7fe}.message{border-color:#0e5a72;background:#f1f8fa}.help{border-color:#c99a1c;background:#fffaf0}
.card h2{font-size:11.5pt;margin-bottom:4px}
.sign{margin-top:auto;break-inside:avoid}.sign h2{font-size:11pt}.sign div{display:grid;grid-template-columns:repeat(3,1fr);gap:9mm}.sign p{margin-top:8mm;padding-top:4px;border-top:1.5px solid #47595f;color:#47595f;font-size:8.5pt}
footer{display:flex;justify-content:space-between;gap:10px;color:#47595f;font-size:8.5pt}.push{margin-top:auto}
.page.is-full{gap:3mm;padding-top:9mm;font-size:9pt}.is-full .top{padding-bottom:2.5mm}.is-full .top h1{font-size:16pt}.is-full .hello{font-size:13pt}
.is-full h2{margin-bottom:1.5mm;font-size:11pt}.is-full .card{padding:7px 10px}.is-full .card h2{font-size:10.5pt}.is-full .goal h3{margin:4px 0;font-size:10.5pt}.is-full .goal dt{margin-top:4px;font-size:8pt}
.is-full .saw .card>p:first-child{font-size:9.5pt}.is-full .strength strong,.is-full .done{font-size:11pt}.is-full .strength{padding:7px 10px}.is-full .sign p{margin-top:7mm}
@media screen and (max-width:700px){.page{width:auto;min-height:0;padding:16px}.about,.strengths{grid-template-columns:1fr 1fr}}
`;

// Long words get smaller letters, so the plan stays on two pages and no text
// is cut. The numbers are what fits at the normal size.
const FULL_PAGE_ONE = 700;
const FULL_PAGE_TWO = 800;
const lengthOf = (...parts) => parts.reduce((sum, part) => sum + String(part || '').length, 0);
const page = (isFull, content) => `<div class="page${isFull ? ' is-full' : ''}">${content}</div>`;

const head = (model, t, title) => `<div class="top">${LOGO}<div><p dir="auto">${escapeHtml(model.schoolName)}</p><h1 dir="auto">${escapeHtml(model.student.name)}</h1><p class="plan">${escapeHtml(t.plan)}</p></div></div>
    <p class="hello">${escapeHtml(title)}</p>`;

const foot = (model, t, number, extra = '') => `<footer${extra}><span dir="auto">${escapeHtml(model.student.name)}</span><span>${escapeHtml(`${t.page} ${number} ${t.of} 2`)}</span></footer>`;

const part = (title, mark, content, tone = '') => `<section class="${tone}"><h2>${icon(mark)}${escapeHtml(title)}</h2>${content}</section>`;

const pageOne = (model, t) => {
    const words = t.family;
    const date = (value) => formatReportDate(value, t.locale);
    const about = [
        [words.class, model.className], [words.teacher, model.teacherName], [words.time, model.roundName || t.period[model.period]], [words.date, date(model.madeAt)]
    ].filter(([, value]) => value);
    const sections = [
        model.strengths.length && part(words.strengths, 'character', `<div class="strengths">${model.strengths.map((row) => `<div class="strength is-positive"><strong dir="auto">${escapeHtml(row.trait)}</strong>${escapeHtml(row.count === 1 ? words.noteCountOne : fill(words.noteCount, { count: row.count }))}</div>`).join('')}</div>`),
        model.saw.length && part(words.saw, 'observation', `<div class="saw">${model.saw.map((row) => `<div class="card is-${row.kind}">${typed(row.text)}<p class="small" dir="auto">${tag(row.kind, words.kinds[row.kind])} ${escapeHtml([row.trait, date(row.at)].filter(Boolean).join(' · '))}</p></div>`).join('')}</div>`),
        model.awards.shown.length && part(words.awards, 'award', `<div class="awards">${model.awards.shown.map((row) => `<div class="award">${icon('award')}<div><strong dir="auto">${escapeHtml(row.trait)}</strong><span>${escapeHtml(date(row.at))}</span></div></div>`).join('')}</div>${model.awards.more ? `<p class="small">${escapeHtml(fill(words.moreAwards, { count: model.awards.more }))}</p>` : ''}`)
    ].filter(Boolean);
    const isFull = lengthOf(...model.saw.map((row) => row.text)) + model.awards.shown.length * 60 > FULL_PAGE_ONE;
    return page(isFull, `${head(model, t, words.page1)}
    <dl class="about">${about.map(([name, value]) => `<div><dt>${escapeHtml(name)}</dt><dd dir="auto">${escapeHtml(value)}</dd></div>`).join('')}</dl>
    ${sections.join('') || `<p class="card">${escapeHtml(words.empty)}</p>`}
    ${foot(model, t, 1, ' class="push"')}`);
};

const nowWords = (goal, words) => {
    if (goal.isMet) return words.goalMet;
    if (goal.steps.total) return fill(words.nowSteps, goal.steps);
    if (goal.tasks.total) return fill(words.nowTasks, goal.tasks);
    return words.working;
};

const goalCard = (goal, kind, t) => {
    if (!goal) return '';
    const words = t.family;
    const level = goal.level ? tag(goal.level, words.levels[goal.level]) : '';
    const facts = [
        [words.start, goal.start && typed(goal.start)],
        [words.now, level || `<p>${goal.isMet ? tag('met', words.goalMet) : escapeHtml(nowWords(goal, words))}</p>`],
        [words.next, goal.next && typed(goal.next)]
    ].filter(([, value]) => value);
    return `<div class="card goal is-${kind}"><h2>${icon(kind)}${escapeHtml(kind === 'character' ? words.characterGoal : words.learningGoal)}</h2>
      <h3 dir="auto">${escapeHtml(goal.title)}</h3>${goal.skill && goal.skill !== goal.title ? `<p class="small" dir="auto">${escapeHtml(goal.skill)}</p>` : ''}
      <dl>${facts.map(([name, value]) => `<dt>${escapeHtml(name)}</dt><dd>${value}</dd>`).join('')}</dl></div>`;
};

const pageTwo = (model, t) => {
    const words = t.family;
    const goals = goalCard(model.character, 'character', t) + goalCard(model.learning, 'academic', t);
    const middle = [
        model.tasks.total && part(words.tasks, 'task', `<p class="done">${escapeHtml(fill(words.tasksDone, model.tasks))}</p>${model.tasks.next ? typed(fill(words.nextTask, { title: model.tasks.next })) : ''}`, 'card'),
        model.inMyWords && part(words.words, 'words', typed(model.inMyWords), 'card words')
    ].filter(Boolean);
    const last = [
        model.message && part(words.message, 'positive', typed(model.message), 'card message'),
        model.homeHelp && part(words.home, 'home', typed(model.homeHelp), 'card help')
    ].filter(Boolean);
    const row = (content) => (content.length ? `<div class="two">${content}</div>` : '');
    const goalLength = (goal) => (goal ? lengthOf(goal.title, goal.skill, goal.start, goal.next) : 0);
    const isFull = goalLength(model.character) + goalLength(model.learning)
        + lengthOf(model.tasks.next, model.inMyWords, model.message, model.homeHelp) > FULL_PAGE_TWO;
    return page(isFull, `${head(model, t, words.page2)}
    ${row(goals)}${row(middle.join(''))}${row(last.join(''))}
    ${goals || middle.length || last.length ? '' : `<p class="card">${escapeHtml(words.empty)}</p>`}
    <section class="sign"><h2>${escapeHtml(words.sign)}</h2><div>${[words.signStudent, words.signParent, words.signTeacher].map((name) => `<p>${escapeHtml(name)}</p>`).join('')}</div></section>
    ${foot(model, t, 2)}`);
};

/** One file; every student starts on a new page. */
export const buildFamilyHtml = (models, { language = 'en' } = {}) => {
    const t = reportText(language);
    return paperDocument({
        text: t,
        title: `${t.plan}${models.length === 1 ? `: ${models[0].student.name}` : ''}`,
        css: FAMILY_CSS,
        body: models.map((model) => pageOne(model, t) + pageTwo(model, t)).join('')
    });
};
