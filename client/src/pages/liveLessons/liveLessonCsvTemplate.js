const csvRow = (values) => values.map((value) => {
  const cell = String(value ?? "");
  return /[",\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
}).join(",");

// The format the app's own Export button writes (services/liveLessonCsvService.js, format_version 3).
// Every teaching slide is a designed HTML slide and every question kind appears once, so it is the
// contract "Copy AI prompt" asks an external assistant to reproduce. Teachers who hand-author a lesson
// in a spreadsheet use LIVE_LESSON_SAMPLE_CSV below instead, which has no HTML column.
export const AI_REFERENCE_HEADERS = [
  "format_version", "lesson_id", "lesson_title", "lesson_description", "subject", "grade", "language",
  "assigned_class", "assigned_subject", "is_done", "slide_order", "slide_type", "title", "body", "html",
  "examples_json", "image_url", "question_kind", "question_prompt", "question_options_json",
  "question_pairs_json", "question_items_json", "question_blanks_json", "question_numeric_json",
  "question_guidance", "question_criteria", "question_min_words", "question_max_words",
  "correct_answer", "explanation", "speaker_notes", "levels_json", "question_standard",
];

const AI_REFERENCE_METADATA = {
  format_version: "3",
  lesson_id: "REF-FIGURATIVE-LANGUAGE",
  lesson_title: "Figurative Language",
  lesson_description: "Similes, metaphors and personification.",
  subject: "English (ELA)",
  grade: "Grade 7",
  language: "en",
  assigned_class: "",
  assigned_subject: "",
  is_done: "false",
};

const AI_REFERENCE_HTML = "<style>*{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;overflow:hidden}body{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#f8fafc;background:radial-gradient(ellipse at 85% 15%,#285c75 0,transparent 42%),linear-gradient(135deg,#101a32,#172c48)}@keyframes rise{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}main{width:100%;height:100%;padding:clamp(1.25rem,5vw,4.5rem);display:flex;flex-direction:column;justify-content:center;gap:clamp(1rem,3vh,2rem);overflow:hidden}.eyebrow{margin:0;color:#8ee3d0;font-size:clamp(.72rem,1.4vw,.95rem);font-weight:750;letter-spacing:.16em;text-transform:uppercase}h1{max-width:14ch;margin:.55rem 0 0;font-size:clamp(2.25rem,6.5vw,5.5rem);line-height:.98;letter-spacing:-.045em;animation:rise .7s ease-out both}.intro{max-width:58ch;margin:.8rem 0 0;color:#c5d4e3;font-size:clamp(.95rem,1.8vw,1.25rem);line-height:1.5;animation:rise .7s .1s ease-out both}.cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(.55rem,1.8vw,1.25rem);animation:rise .7s .2s ease-out both}.card{min-width:0;padding:clamp(.8rem,2.2vw,1.5rem);border:1px solid #ffffff24;border-radius:1rem;background:#ffffff0d}.card span{display:block;margin-bottom:.65rem;color:#8ee3d0;font-size:clamp(.65rem,1.1vw,.78rem);font-weight:750;letter-spacing:.12em;text-transform:uppercase}.card h2{margin:0 0 .55rem;font-size:clamp(1rem,2.4vw,1.7rem);line-height:1.1}.card p{margin:0;color:#c5d4e3;font-size:clamp(1.125rem,1.4vw,1.2rem);line-height:1.4}.card strong{color:#fff}@media(max-width:720px){.cards{grid-template-columns:1fr;gap:.5rem}.card{padding:.7rem .9rem}.card span{margin-bottom:.25rem}.card p{font-size:1.125rem;line-height:1.3}}@media(max-height:560px){main{padding:1rem 4vw;gap:.7rem}.intro{margin-top:.4rem}.card{padding:.65rem}.card span{margin-bottom:.35rem}}@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}</style><main><header><p class='eyebrow'>English · Grade 7</p><h1>Three ways to compare</h1><p class='intro'>A phrase can name a thing, picture it, or give it a human voice.</p></header><section class='cards'><article class='card'><span>01 · Uses like or as</span><h2>Simile</h2><p><strong>Ideas fell like rain.</strong><br>Two things compared openly.</p></article><article class='card'><span>02 · Says it is</span><h2>Metaphor</h2><p><strong>The classroom was a beehive.</strong><br>Two things compared directly.</p></article><article class='card'><span>03 · Human qualities</span><h2>Personification</h2><p><strong>The stars winked at us.</strong><br>A thing given human action.</p></article></section></main>";

const AI_REFERENCE_OPENING_HTML = "<style>*{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;overflow:hidden}body{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#f8fafc;background:radial-gradient(ellipse at 18% 0,#2b5d78 0,transparent 46%),linear-gradient(135deg,#101a32,#172c48)}@keyframes rise{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:translateY(0)}}main{width:100%;height:100%;padding:clamp(1.25rem,5vw,4.5rem);display:flex;flex-direction:column;justify-content:center;gap:clamp(.8rem,2.4vh,1.6rem);overflow:hidden}.eyebrow{margin:0;color:#8ee3d0;font-size:clamp(.8rem,1.4vw,.95rem);font-weight:750;letter-spacing:.16em;text-transform:uppercase}h1{max-width:15ch;margin:.4rem 0 0;font-size:clamp(2.5rem,7vw,5.5rem);line-height:.98;letter-spacing:-.045em;animation:rise .7s ease-out both}.sub{max-width:46ch;margin:.8rem 0 0;color:#c5d4e3;font-size:clamp(1.125rem,1.9vw,1.4rem);line-height:1.5;animation:rise .7s .1s ease-out both}.chips{display:flex;flex-wrap:wrap;gap:.6rem;animation:rise .7s .2s ease-out both}.chip{padding:.5rem 1rem;border:1px solid #ffffff26;border-radius:999px;background:#ffffff0d;font-size:clamp(1.125rem,1.6vw,1.25rem)}@media(max-height:560px){main{gap:.6rem}.sub{margin-top:.5rem}}@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}</style><main><header><p class='eyebrow'>English · Grade 7</p><h1>Figurative Language</h1><p class='sub'>Words that paint pictures in your mind.</p></header><div class='chips'><span class='chip'>🎨 Similes</span><span class='chip'>🎭 Metaphors</span><span class='chip'>✨ Personification</span></div></main>";

const AI_REFERENCE_GOALS_HTML = "<style>*{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;overflow:hidden}body{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#f8fafc;background:linear-gradient(135deg,#101a32,#172c48)}@keyframes rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:translateY(0)}}main{width:100%;height:100%;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);align-items:center;gap:clamp(1rem,4vw,3rem);padding:clamp(1.25rem,5vw,4.5rem);overflow:hidden}.eyebrow{margin:0 0 .4rem;color:#8ee3d0;font-size:clamp(.8rem,1.4vw,.95rem);font-weight:750;letter-spacing:.16em;text-transform:uppercase}h1{margin:0;font-size:clamp(2.5rem,5.6vw,4.4rem);line-height:1;letter-spacing:-.04em}.intro{max-width:34ch;margin:.9rem 0 0;color:#c5d4e3;font-size:clamp(1.125rem,1.8vw,1.3rem);line-height:1.5}ul{display:grid;gap:clamp(.55rem,1.8vh,.95rem);margin:0;padding:0;list-style:none}li{display:flex;align-items:flex-start;gap:.9rem;padding:clamp(.7rem,2vh,1.1rem) clamp(.9rem,2vw,1.3rem);border:1px solid #ffffff26;border-radius:1rem;background:#ffffff0d;animation:rise .6s ease-out both}li:nth-child(2){animation-delay:.08s}li:nth-child(3){animation-delay:.16s}li span{color:#8ee3d0;font-size:clamp(1.125rem,1.7vw,1.4rem);font-weight:800;line-height:1.2}li p{margin:0;font-size:clamp(1.125rem,1.7vw,1.3rem);line-height:1.35}li strong{color:#fff}@media(max-width:760px){main{grid-template-columns:1fr;align-content:center;gap:1rem}}@media(max-height:560px){main{gap:.8rem}.intro{margin-top:.5rem}}@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}</style><main><section><p class='eyebrow'>Lesson goals</p><h1>Today we will…</h1><p class='intro'>By the end, you can name each technique and spot it in a sentence.</p></section><ul><li><span>01</span><p>Find <strong>similes</strong> that compare with <strong>like</strong> or <strong>as</strong>.</p></li><li><span>02</span><p>Explain a <strong>metaphor</strong> that says one thing is another.</p></li><li><span>03</span><p>Name <strong>personification</strong> when a thing acts like a person.</p></li></ul></main>";

const AI_REFERENCE_STEPS_HTML = "<style>*{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;overflow:hidden}body{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#f8fafc;background:linear-gradient(135deg,#101a32,#172c48)}@keyframes rise{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}main{width:100%;height:100%;padding:clamp(1.25rem,5vw,4.5rem);display:flex;flex-direction:column;justify-content:center;gap:clamp(.8rem,2.6vh,1.8rem);overflow:hidden}.eyebrow{margin:0;color:#8ee3d0;font-size:clamp(.8rem,1.4vw,.95rem);font-weight:750;letter-spacing:.16em;text-transform:uppercase}h1{margin:.4rem 0 0;font-size:clamp(2.5rem,5.4vw,4.2rem);line-height:1;letter-spacing:-.04em}.intro{max-width:56ch;margin:.7rem 0 0;color:#c5d4e3;font-size:clamp(1.125rem,1.8vw,1.3rem);line-height:1.5}.steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(.6rem,2vw,1.4rem);animation:rise .7s .15s ease-out both}.step{min-width:0;padding:clamp(.85rem,2.4vw,1.5rem);border:1px solid #ffffff26;border-top:3px solid #8ee3d0;border-radius:1rem;background:#ffffff0d}.step span{display:block;margin-bottom:.5rem;color:#8ee3d0;font-size:clamp(.9rem,1.4vw,1.05rem);font-weight:800;letter-spacing:.14em}.step h2{margin:0 0 .45rem;font-size:clamp(1.2rem,2.3vw,1.8rem);line-height:1.1}.step p{margin:0;color:#c5d4e3;font-size:clamp(1.125rem,1.6vw,1.2rem);line-height:1.4}@media(max-width:720px){.steps{grid-template-columns:1fr;gap:.45rem}.step{padding:.55rem .8rem}.step span{margin-bottom:.15rem}.step h2{font-size:1.125rem}.step p{font-size:1.125rem;line-height:1.25}}@media(max-height:560px){main{gap:.6rem}.intro{margin-top:.4rem}}@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}</style><main><header><p class='eyebrow'>Key idea</p><h1>How to spot the technique</h1><p class='intro'>Read the sentence, look at what is being compared, then decide whether it is meant literally.</p></header><section class='steps'><article class='step'><span>01</span><h2>Read it twice</h2><p>Say the sentence slowly in your head.</p></article><article class='step'><span>02</span><h2>Find the comparison</h2><p>Look for like, as, or one thing called another.</p></article><article class='step'><span>03</span><h2>Name it</h2><p>Simile, metaphor, or personification?</p></article></section></main>";

const AI_REFERENCE_EXAMPLES_HTML = "<style>*{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;overflow:hidden}body{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#f8fafc;background:linear-gradient(135deg,#101a32,#172c48)}@keyframes rise{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}main{width:100%;height:100%;display:grid;grid-template-columns:minmax(0,.85fr) minmax(0,1.15fr);align-items:center;gap:clamp(1rem,4vw,2.5rem);padding:clamp(1.25rem,5vw,4.5rem);overflow:hidden}.eyebrow{margin:0;color:#8ee3d0;font-size:clamp(.8rem,1.4vw,.95rem);font-weight:750;letter-spacing:.16em;text-transform:uppercase}h1{margin:.4rem 0 0;font-size:clamp(2.5rem,5.6vw,4.4rem);line-height:1;letter-spacing:-.04em}.def{max-width:30ch;margin:.9rem 0 0;color:#c5d4e3;font-size:clamp(1.125rem,1.8vw,1.3rem);line-height:1.5}.quotes{display:grid;gap:clamp(.6rem,1.8vh,1rem)}blockquote{margin:0;padding:clamp(.9rem,2.4vw,1.5rem);border-left:.35rem solid #8ee3d0;border-radius:.9rem;background:#ffffff0d;animation:rise .6s ease-out both}blockquote:nth-child(2){animation-delay:.12s}blockquote p{margin:0;font-size:clamp(1.125rem,2.1vw,1.5rem);line-height:1.35}blockquote strong{color:#fff}cite{display:block;margin-top:.55rem;color:#8ee3d0;font-size:clamp(1.125rem,1.5vw,1.2rem);font-weight:700;font-style:normal}@media(max-width:720px){main{grid-template-columns:1fr;align-content:center;gap:.8rem}.def{display:none}}@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}</style><main><section><p class='eyebrow'>Worked examples</p><h1>Simile</h1><p class='def'>A simile compares two things using like or as.</p></section><div class='quotes'><blockquote><p>Her laugh was as bright as a <strong>bell</strong>.</p><cite>as … as</cite></blockquote><blockquote><p>Ideas fell <strong>like rain</strong>.</p><cite>like</cite></blockquote></div></main>";

const AI_REFERENCE_ACTIVITY_HTML = "<style>*{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;overflow:hidden}body{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#f8fafc;background:radial-gradient(ellipse at 85% 100%,#284b62 0,transparent 48%),linear-gradient(135deg,#101a32,#172c48)}@keyframes rise{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}main{width:100%;height:100%;padding:clamp(1.25rem,5vw,4.5rem);display:flex;flex-direction:column;justify-content:center;gap:clamp(.8rem,2.6vh,1.7rem);overflow:hidden}.eyebrow{margin:0;color:#8ee3d0;font-size:clamp(.8rem,1.4vw,.95rem);font-weight:750;letter-spacing:.16em;text-transform:uppercase}h1{margin:.4rem 0 0;font-size:clamp(2.5rem,6vw,4.6rem);line-height:1;letter-spacing:-.04em}.intro{max-width:46ch;margin:.7rem 0 0;color:#c5d4e3;font-size:clamp(1.125rem,1.8vw,1.3rem);line-height:1.5}.tasks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(.6rem,2vw,1.4rem);animation:rise .7s .15s ease-out both}.task{min-width:0;padding:clamp(.85rem,2.4vw,1.5rem);border:1px solid #ffffff26;border-radius:1rem;background:#ffffff0d}.task span{display:block;margin-bottom:.45rem;font-size:clamp(1.6rem,3vw,2.2rem)}.task h2{margin:0 0 .4rem;font-size:clamp(1.2rem,2.2vw,1.7rem);line-height:1.1}.task p{margin:0;color:#c5d4e3;font-size:clamp(1.125rem,1.6vw,1.2rem);line-height:1.4}@media(max-width:720px){.tasks{grid-template-columns:1fr;gap:.45rem}.task{padding:.55rem .8rem}.task span{display:none}.task h2{font-size:1.125rem}.task p{font-size:1.125rem;line-height:1.3}}@media(max-height:560px){main{gap:.6rem}.intro{margin-top:.4rem}}@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}</style><main><header><p class='eyebrow'>Practice together</p><h1>Your turn</h1><p class='intro'>Write one of each in your notebook, then swap with a partner.</p></header><section class='tasks'><article class='task'><span>🖊️</span><h2>Simile</h2><p>Compare two things using like or as.</p></article><article class='task'><span>🎭</span><h2>Metaphor</h2><p>Say one thing is another thing.</p></article><article class='task'><span>✨</span><h2>Personification</h2><p>Give a thing a human action.</p></article></section></main>";

const AI_REFERENCE_CLOSING_HTML = "<style>*{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;overflow:hidden}body{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#f8fafc;background:radial-gradient(ellipse at 50% 110%,#2b5d78 0,transparent 55%),linear-gradient(135deg,#101a32,#172c48)}@keyframes rise{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}main{width:100%;height:100%;padding:clamp(1.25rem,5vw,4.5rem);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:clamp(.7rem,2.2vh,1.4rem);overflow:hidden}.eyebrow{margin:0;color:#8ee3d0;font-size:clamp(.8rem,1.4vw,.95rem);font-weight:750;letter-spacing:.16em;text-transform:uppercase}h1{margin:0;font-size:clamp(2.5rem,6.4vw,5rem);line-height:1;letter-spacing:-.04em;animation:rise .7s ease-out both}.question{max-width:30ch;margin:0;padding:clamp(.8rem,2.4vw,1.3rem) clamp(1rem,3vw,1.8rem);border:1px solid #ffffff26;border-radius:1rem;background:#ffffff0d;font-size:clamp(1.125rem,2vw,1.5rem);line-height:1.4;animation:rise .7s .12s ease-out both}.hint{margin:0;color:#c5d4e3;font-size:clamp(1.125rem,1.6vw,1.25rem);animation:rise .7s .24s ease-out both}@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}</style><main><p class='eyebrow'>Exit ticket</p><h1>Before you go</h1><p class='question'>Say one technique you will watch for in your reading tonight.</p><p class='hint'>👋 See you next lesson</p></main>";

const referenceRow = (cells) => csvRow(AI_REFERENCE_HEADERS.map((header) => cells[header] ?? ""));
const referenceSlide = (slide_order, cells) => referenceRow({ ...AI_REFERENCE_METADATA, slide_order, ...cells });

/**
 * A reference, not a lesson: every teaching moment is a designed HTML slide and every question kind
 * appears exactly once, so each column is shown filled at least one time. A real lesson uses a subset
 * of the kinds and as many slides of each type as the teacher asks for.
 */
export const LIVE_LESSON_AI_REFERENCE_CSV = [
  csvRow(AI_REFERENCE_HEADERS),
  referenceSlide(1, { slide_type: "html", title: "Figurative Language", html: AI_REFERENCE_OPENING_HTML, speaker_notes: "Welcome students and set the listening expectation." }),
  referenceSlide(2, { slide_type: "html", title: "Learning goals", html: AI_REFERENCE_GOALS_HTML }),
  referenceSlide(3, { slide_type: "html", title: "How to spot the technique", html: AI_REFERENCE_STEPS_HTML }),
  referenceSlide(4, { slide_type: "html", title: "Three ways to compare", html: AI_REFERENCE_HTML, speaker_notes: "Let students read each card aloud before the definition slides." }),
  referenceSlide(5, { slide_type: "html", title: "Simile", html: AI_REFERENCE_EXAMPLES_HTML }),
  referenceSlide(6, {
    slide_type: "question",
    title: "Check for understanding",
    question_kind: "mcq",
    question_prompt: "The classroom was a beehive. Which technique is used?",
    question_options_json: '[{"id":"a","text":"Simile"},{"id":"b","text":"Metaphor"},{"id":"c","text":"Personification"}]',
    correct_answer: "b",
    explanation: "It says the classroom is a beehive, without like or as.",
    question_standard: "ELA.7.L.5.A",
  }),
  referenceSlide(7, {
    slide_type: "question",
    title: "Select the similes",
    question_kind: "multi_select",
    question_prompt: "Which sentences use a simile? Select all that apply.",
    question_options_json: '[{"id":"a","text":"Her laugh was as bright as a bell."},{"id":"b","text":"The classroom was a beehive."},{"id":"c","text":"Ideas fell like rain."}]',
    correct_answer: "a|c",
    explanation: "Both compare two things using like.",
    question_standard: "ELA.7.L.5.A",
  }),
  referenceSlide(8, {
    slide_type: "question",
    title: "True or false",
    question_kind: "tf",
    question_prompt: "A metaphor compares two things using like or as.",
    question_options_json: '[{"id":"true","text":"True"},{"id":"false","text":"False"}]',
    correct_answer: "false",
    explanation: "That is a simile. A metaphor says one thing is another.",
    question_standard: "ELA.7.L.5.A",
  }),
  referenceSlide(9, {
    slide_type: "question",
    title: "Match the technique",
    question_kind: "matching",
    question_prompt: "Match each technique to its definition.",
    question_pairs_json: '[{"left":"Simile","right":"a comparison using like or as"},{"left":"Personification","right":"human qualities given to a thing"}]',
    question_standard: "ELA.7.L.5.A",
  }),
  referenceSlide(10, {
    slide_type: "question",
    title: "Order the steps",
    question_kind: "ordering",
    question_prompt: "Put the steps for naming a tense in order.",
    question_items_json: '[{"id":"s1","text":"Read the sentence"},{"id":"s2","text":"Find the verb"},{"id":"s3","text":"Name the tense"}]',
    question_standard: "ELA.7.L.1",
  }),
  referenceSlide(11, {
    slide_type: "question",
    title: "Complete the definition",
    question_kind: "fill_in_blank",
    question_prompt: "A {{b1}} compares two things using {{b2}}.",
    question_blanks_json: '[{"id":"b1","accepts":["simile"]},{"id":"b2","accepts":["like or as","like and as"]}]',
    question_standard: "ELA.7.L.5.A",
  }),
  referenceSlide(12, {
    slide_type: "question",
    title: "How many techniques",
    question_kind: "numeric",
    question_prompt: "How many techniques does this lesson define?",
    question_numeric_json: '{"mode":"exact","value":"3"}',
    question_standard: "ELA.7.L.5",
  }),
  referenceSlide(13, { slide_type: "html", title: "Your turn", html: AI_REFERENCE_ACTIVITY_HTML }),
  referenceSlide(14, { slide_type: "html", title: "Before you go", html: AI_REFERENCE_CLOSING_HTML }),
  referenceSlide(15, {
    slide_type: "question",
    title: "Exit ticket",
    question_kind: "text",
    question_prompt: "Name the technique in “The stars winked at us” and explain how a metaphor differs from a simile.",
    question_guidance: "Two sentences, one example of each.",
    question_criteria: "Names both techniques and the difference between them.",
    question_min_words: "20",
    question_standard: "ELA.7.L.5.A",
  }),
].join("\r\n");

// Mirrors LIVE_LESSON_CSV_TEMPLATE in server/services/liveLessonCsvService.js, which a browser
// bundle cannot import. tests/liveLessonCsvService.test.js asserts the two files match cell for
// cell, so the sample a teacher downloads stays the sample the importer is tested against.
const sampleHeaders = [
  "lesson_title", "lesson_description", "slide_order", "slide_type", "title", "body", "examples",
  "image_url", "question_type", "question_prompt", "option_a", "option_b", "option_c", "option_d",
  "correct_answer", "explanation", "speaker_notes", "matching_pairs", "ordering_items",
  "blank_answers", "numeric_rule", "guidance", "criteria", "min_words", "max_words", "standard",
];

const sampleRow = (cells) => csvRow(sampleHeaders.map((header) => cells[header] ?? ""));

const sampleLesson = { lesson_title: "Figurative Language", lesson_description: "ELA lesson" };

/**
 * One row per live question kind, so the sample lesson teaches every column without a separate
 * reference sheet. Type cells take either JSON or the shared practice grammar: `term::match` joined
 * by `|`, steps joined by `>`, and `blank::answer~alternative`.
 */
export const LIVE_LESSON_SAMPLE_CSV = [
  csvRow(sampleHeaders),
  sampleRow({ ...sampleLesson, slide_order: 1, slide_type: "opening", title: "Figurative Language", body: "Explore similes, metaphors and personification.", speaker_notes: "Welcome students" }),
  sampleRow({ ...sampleLesson, slide_order: 2, slide_type: "goals", title: "Learning goals", body: "Define each technique and identify it in a sentence." }),
  sampleRow({ ...sampleLesson, slide_order: 3, slide_type: "content", title: "How to spot the technique", body: "Read carefully; look for a comparison or human action; decide if it is literal." }),
  sampleRow({ ...sampleLesson, slide_order: 4, slide_type: "examples", title: "Simile", body: "A simile compares two things using like or as.", examples: "Her laugh was as bright as a bell|Ideas fell like rain" }),
  sampleRow({ ...sampleLesson, slide_order: 5, slide_type: "question", title: "Check for understanding", question_type: "mcq", question_prompt: "The classroom was a beehive. Which technique is used?", option_a: "Simile", option_b: "Metaphor", option_c: "Personification", correct_answer: "Metaphor", explanation: "It says the classroom is a beehive without like or as." }),
  sampleRow({ ...sampleLesson, slide_order: 6, slide_type: "question", title: "Select the similes", question_type: "multi_select", question_prompt: "Which sentences use a simile? Select all that apply.", option_a: "Her laugh was as bright as a bell.", option_b: "The classroom was a beehive.", option_c: "Ideas fell like rain.", correct_answer: "a|c", explanation: "Both compare using like." }),
  sampleRow({ ...sampleLesson, slide_order: 7, slide_type: "question", title: "True or false", question_type: "tf", question_prompt: "A metaphor compares two things using like or as.", correct_answer: "false", explanation: "That is a simile." }),
  sampleRow({ ...sampleLesson, slide_order: 8, slide_type: "question", title: "Match the technique", question_type: "matching", question_prompt: "Match each technique to its definition.", matching_pairs: "Simile::a comparison using like or as|Personification::human qualities given to a thing" }),
  sampleRow({ ...sampleLesson, slide_order: 9, slide_type: "question", title: "Order the steps", question_type: "ordering", question_prompt: "Put the steps for naming a tense in order.", ordering_items: "Read the sentence > Find the verb > Name the tense" }),
  sampleRow({ ...sampleLesson, slide_order: 10, slide_type: "question", title: "Complete the definition", question_type: "fill_in_blank", question_prompt: "A {{b1}} compares two things using {{b2}}.", blank_answers: "b1::simile|b2::like or as~like and as" }),
  sampleRow({ ...sampleLesson, slide_order: 11, slide_type: "question", title: "How many techniques", question_type: "numeric", question_prompt: "How many techniques does this lesson define?", numeric_rule: "exact::3" }),
  sampleRow({ ...sampleLesson, slide_order: 12, slide_type: "activity", title: "Your turn", body: "Write one simile, one metaphor, and one example of personification." }),
  sampleRow({ ...sampleLesson, slide_order: 13, slide_type: "question", title: "Exit ticket", question_type: "text", question_prompt: "Name the technique in “The stars winked at us” and explain how a metaphor differs from a simile.", guidance: "Two sentences, one example of each.", criteria: "Names both techniques and the difference between them.", min_words: 20 }),
].join("\r\n");
