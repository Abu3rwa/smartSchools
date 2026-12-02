import { AI_REFERENCE_HEADERS, LIVE_LESSON_AI_REFERENCE_CSV } from "./liveLessonCsvTemplate";

export const LIVE_LESSON_AI_PROMPT = `Create a polished, classroom-ready CSV for the app's Live Lessons importer from the lesson details I provide. The app imports this file as-is, in the same format as its own lesson Export, so the result must be exact.

Return only valid UTF-8 CSV text. Do not add Markdown fences, explanations, or text outside the CSV.

CSV columns (${AI_REFERENCE_HEADERS.length}, in this order, one field per column on every row):
${AI_REFERENCE_HEADERS.join(",")}

ROW RULES
- One row per slide, plus the header row. There is no separate lesson row.
- Repeat these ten lesson metadata cells identically on every single row: format_version (always 3), lesson_id (one short id you invent, such as L-SENTENCES), lesson_title, lesson_description, subject, grade, language, assigned_class and assigned_subject (leave both empty; the teacher picks the class in the app), is_done (false).
- slide_order is 1, 2, 3 … up to the number of slides, with no gaps and no duplicates. A lesson has between 1 and 200 slides.
- Quote every cell that contains a comma, a double quote, or a line break, and double the quotes inside it. The JSON cells always contain commas, so they are always quoted.
- levels_json must be empty on every row.
- Length limits: slide title 200 characters, body 5,000, html 100,000, speaker notes 2,000.

SLIDE RULES
- Every slide is either slide_type html or slide_type question. Teaching slides are always html: the opening, the goals, every content and examples slide, the activity, and the closing instruction. Do not use any other slide_type.
- How many slides the lesson has is my decision, not yours: build exactly the number of teaching slides and question slides I ask for at the end of this prompt. If I leave it open, choose the balance the objective needs (a new topic usually teaches more than it quizzes; a revision or practice lesson quizzes more than it teaches) and say what you chose in the opening slide's speaker notes.
- Use one opening html slide and one goals html slide, then teaching html slides, then the questions, ending with a practice activity or exit ticket written as a teaching html slide.
- Teaching slides carry everything in title, html and speaker_notes: the slide title, its full design with all visible text inside html, and optional teacher notes. Leave body, examples_json, image_url, question_kind, question_prompt, every other question_* column, correct_answer and explanation empty on them.
- Put examples and any illustration inside the HTML design itself; never use the examples_json or image_url columns.
- Question slides use slide_type question with question_kind and the columns that kind needs, and an empty html column.
- The closing slide (a practice activity or an exit ticket) is a teaching html slide with the instruction written into its design and no question columns. The final graded question is a separate question slide.
- html must be non-empty on every teaching slide and empty on every question slide. Never put question text, answer options, or answer keys inside HTML.

HTML SLIDE DESIGN
- Every teaching slide is an html slide: one full-screen presentation canvas, not a web page, and you supply its entire visual design in that cell. The app supplies lesson metadata and live-session controls only.
- There is no fixed template: choose each slide's own columns, structure and artwork so the sequence looks varied but consistent. Grids, cards, timelines, labelled diagrams, and comparison columns are all welcome.
- Make it cheerful and child-appropriate for the supplied grade: relevant colour, high contrast, emoji or self-contained inline artwork for icons, never icon or image files.
- Presentation-sized text: headings at least 2.5rem where supported, body at least 1.125rem, short lines, only a few key points per slide. Use responsive sizing such as CSS clamp() without letting text fall below those sizes, and never solve overflow by shrinking text.
- Fit the viewport edge to edge with no scrolling: include box-sizing:border-box; set html and body width and height to 100%, margin to 0, and overflow to hidden; size the main container to 100% width and height; keep the content short enough to fit a small screen.
- Prefer CSS animation and transition for gentle fades and reveals, and include a prefers-reduced-motion rule. CSS animation does not need JavaScript. Keep movement subtle and never make content flash.
- JavaScript is optional. Only add a small self-contained script when an interaction genuinely needs one. Never use external libraries, scripts, stylesheets, fonts, images, iframes, forms, or embedded content. Never use network requests, browser storage or cookies, eval/Function, navigation, or code that touches the parent page. The school safety review may reject a script it finds harmful.
- Put every slide in the lesson language I give you. For Arabic, write right-to-left content and set dir="rtl" on the slide.

QUESTION RULES
- Supported question_kind values are mcq, tf, multi_select, matching, ordering, fill_in_blank, numeric, and text.
- Use the kinds that suit this subject and objective. A real lesson never uses all eight: pick the two to five that fit. A reference showing every kind at least once is included below, and it is a reference for the columns, not a lesson plan.
- mcq: 2-6 options in question_options_json as [{"id":"a","text":"…"}], exactly one correct_answer naming an option id (or its full text).
- tf: question_options_json must be exactly [{"id":"true","text":"True"},{"id":"false","text":"False"}] and correct_answer must be true or false.
- multi_select: 2-6 options like mcq, and correct_answer lists every correct id joined by a pipe, for example a|c. At least two must be correct.
- matching: question_pairs_json as [{"left":"term","right":"match"}], at least two pairs, each term used once, both sides under 300 characters. The app shuffles the right-hand column for students, so write the pairs in any order.
- ordering: question_items_json as [{"id":"s1","text":"…"}], 3-8 items, each under 300 characters. The array order is the correct order students must rebuild.
- fill_in_blank: write each blank in question_prompt as {{b1}}, {{b2}} … and give question_blanks_json as [{"id":"b1","accepts":["answer","alternative answer"]}]. Every token needs an entry and every entry needs a token, with matching ids.
- numeric: question_numeric_json is one object: {"mode":"exact","value":"3"}, or {"mode":"tolerance","value":"45","tolerance":"5","unit":"minutes"}, or {"mode":"relative","value":"45","tolerance":"10"}, or {"mode":"range","min":"10","max":"20"}. A tolerance or percentage mode needs a readable tolerance, a range needs both ends.
- text: a written answer the teacher marks live. question_guidance (what students are told, 500 characters max), question_criteria (what earns the mark, 1,000 max), and optional question_min_words / question_max_words (minimum never above maximum). Leave correct_answer empty; never hide the mark scheme from yourself by putting it in speaker_notes.
- Fill question_prompt (500 characters max) on every question. Fill explanation for auto-graded kinds; it is shown after the teacher reveals the answer. Keep answers short, unambiguous, and age-appropriate, and make wrong options genuinely plausible.
- Option ids are 20 characters or fewer and option text 300 or fewer.
- Put teacher-only guidance in speaker_notes. Never put an answer key there.

STANDARDS
- question_standard holds one standard code for that question, copied exactly from the standards list in LESSON DETAILS. The app matches it to the school's standard, and Academic Excellence counts the students' answers toward that standard.
- Fill question_standard on every question slide that checks one of the listed standards, and pick the single code that question checks best. Leave it empty when no listed standard fits or the list is empty.
- Never invent, shorten, or reformat a code. An unknown code stops the whole import.
- Leave question_standard empty on every teaching slide.

LESSON QUALITY
- Make the teaching slides one coherent sequence for my subject and grade: an engaging opener, the goals, ideas explained step by step, worked examples, then the questions checking what the goals promised.
- Write for the supplied grade and age: familiar vocabulary, short sentences, concrete examples, encouraging tone, no talking down. Explain new terms simply and avoid dense paragraphs.
- Do not invent unsupported facts. Build the best reasonable lesson from the content I supplied, and note any essential assumption briefly in that slide's speaker_notes.
- Quote any example sentence or term with single quotes inside cells, or double the CSV quotes, so the file still parses.

REFERENCE CSV (a reference, not a lesson plan: designed HTML slides for each teaching moment and every question kind once, so each column is shown filled. Copy the header row and the cell conventions exactly. Delete the rows you do not need, keep the rest, and add as many slides of each kind as I asked for):
${LIVE_LESSON_AI_REFERENCE_CSV}

Before returning, verify: valid CSV quoting; ${AI_REFERENCE_HEADERS.length} fields on every row; the ten metadata cells identical on every row with format_version 3 and is_done false; slide_order continuous from 1 to the number of slides with no gaps; every teaching slide slide_type html with non-empty html; every question slide slide_type question with empty html; no other slide_type used; question columns and explanation empty on every teaching slide; every question_kind valid with its own required columns filled; every correct answer matching an option that exists; levels_json empty everywhere; every question_standard either empty or a code copied exactly from my standards list, and empty on teaching slides; and the slide counts matching what I asked for.

LESSON DETAILS
Lesson title: [LESSON TITLE]
Subject: [SUBJECT]
Grade: [GRADE]
Language: [LANGUAGE, such as en or ar]
Duration: [OPTIONAL DURATION]
Teaching slides: [NUMBER, for example 8 — the opener, goals, and what you teach, all designed HTML]
Question slides: [NUMBER, for example 4]
Learning objectives: [PASTE OBJECTIVES]
Standards (codes exactly as they appear in the app, for example ELA.5.L.1.C; leave empty for none): [PASTE STANDARD CODES]
Lesson content, vocabulary, examples, and required questions: [PASTE YOUR CONTENT]
`;
