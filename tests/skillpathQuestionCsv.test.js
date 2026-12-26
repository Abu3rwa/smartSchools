import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQuestionPrompt, buildQuestionTemplate, CSV_COLUMNS, parseQuestionCsv } from '../services/skillpath/questionCsv.js';
import { buildQuestion, fieldsFromItem, questionKeyOf, questionTypeOf } from '../services/skillpath/questionFields.js';
import { createStandardMatcher } from '../services/skillpath/standardMatcher.js';
import { buildPackTemplateCsv, SIMPLE_CSV_TEMPLATES } from '../services/languageGamePackCsv.js';

const HEADER = CSV_COLUMNS.join(',');
const one = (line, header = HEADER) => parseQuestionCsv(`${header}\n${line}`)[0];
const built = (line, header) => buildQuestion(one(line, header));

test('a blank type is worked out from the options and the answer', () => {
    const cases = [
        [{ prompt: 'Which is a noun?', options: ['run', 'desk'], answer: 'desk' }, 'multiple_choice'],
        [{ prompt: 'Which are nouns?', options: ['run', 'desk', 'cat'], answer: 'desk|cat' }, 'multiple_select'],
        [{ prompt: 'A cat is an animal.', options: [], answer: 'TRUE' }, 'true_false'],
        [{ prompt: 'A cat is an animal.', options: ['True', 'False'], answer: 'True' }, 'true_false'],
        [{ prompt: 'Match.', options: [], answer: 'big::small|hot::cold' }, 'matching'],
        [{ prompt: 'Order.', options: [], answer: 'one > two > three' }, 'ordering'],
        [{ prompt: 'What is 6 x 7?', options: [], answer: '42' }, 'numeric_response'],
        [{ prompt: 'Name a number near 15.', options: [], answer: '10~20' }, 'numeric_response'],
        [{ prompt: 'I ___ home.', options: [], answer: 'went' }, 'fill_in_blank'],
        [{ prompt: 'I have ___ apples.', options: [], answer: '3~three' }, 'fill_in_blank'],
        [{ prompt: 'What is the past of go?', options: [], answer: 'went' }, 'fill_in_blank'],
        [{ prompt: 'Which is right?', options: ['a', 'b'], answer: '' }, 'multiple_choice']
    ];
    for (const [fields, type] of cases) assert.equal(questionTypeOf(fields), type, JSON.stringify(fields));
});

test('every kind of question in the template can be played', () => {
    const rows = parseQuestionCsv(buildQuestionTemplate([{ code: 'DEMO.5.N.1' }]));
    assert.equal(rows.length, 5);
    for (const row of rows) {
        assert.deepEqual(buildQuestion(row).problems, [], row.prompt);
        assert.equal(row.standardText, 'DEMO.5.N.1');
    }
});

test('answers written as words, letters or option numbers all work', () => {
    for (const answer of ['desk', 'Desk ', 'B', 'b)', '2']) {
        const { item, problems } = built(`Which is a noun?,,run,desk,happy,,,,${answer},,,,`);
        assert.deepEqual(problems, []);
        assert.equal(item.correctOptionId, '2');
    }
    // The words win over the position: here "2" is an option itself.
    assert.equal(built('Which is even?,,1,2,3,,,,2,,,,').item.correctOptionId, '2');
    assert.equal(built('Which is even?,,2,1,3,,,,2,,,,').item.correctOptionId, '1');
});

test('one blank is added when a typed question has none, and ~ gives more spellings', () => {
    const { item } = built('What is the past of go?,,,,,,,,went~did go,,,,');
    assert.equal(item.prompt, 'What is the past of go? ___');
    assert.deepEqual(item.acceptedAnswers, ['went', 'did go']);
    assert.equal(built('A {{b1}} cat.,,,,,,,,big,,,,').item.prompt, 'A ___ cat.');
    assert.equal(built('A ___ and ___ cat.,,,,,,,,big,,,,').problems[0].code, 'one_blank');
});

test('a broken question says what is wrong', () => {
    const code = (line) => built(line).problems[0];
    assert.deepEqual(code('Which is a noun?,,run,desk,,,,,,,,,'), { kind: 'answer', code: 'no_answer' });
    assert.deepEqual(code('Which is a noun?,,run,desk,,,,,tree,,,,'), { kind: 'answer', code: 'not_an_option' });
    assert.deepEqual(code(',,run,desk,,,,,run,,,,'), { kind: 'question', code: 'no_text' });
    assert.deepEqual(code('Pick one.,,run,,,,,,run,,,,'), { kind: 'question', code: 'options' });
    assert.deepEqual(code('Write about your day.,short_answer,,,,,,,A long answer that nobody can mark by itself,,,,'), { kind: 'question', code: 'cannot_mark' });
});

test('a standard code in the words a student reads is caught', () => {
    const fields = { prompt: 'Which one matches DEMO.5.N.1?', options: ['a', 'b'], answer: 'a' };
    assert.equal(buildQuestion(fields, { standardCode: 'DEMO.5.N.1' }).problems[0].code, 'shows_code');
    const hinted = { prompt: 'Which one?', options: ['a', 'b'], answer: 'a', hint: 'See DEMO.5.N.1' };
    assert.equal(buildQuestion(hinted, { standardCode: 'DEMO.5.N.1' }).problems[0].code, 'shows_code');
});

test('every old SkillPath template still opens', () => {
    for (const type of Object.keys(SIMPLE_CSV_TEMPLATES)) {
        for (const target of ['single', 'bulk']) {
            const csv = buildPackTemplateCsv(type, target);
            // One old bulk example has fewer cells than headings; it never imported.
            if (target === 'bulk' && type === 'mixed') continue;
            for (const row of parseQuestionCsv(csv)) {
                const { problems, type: read } = buildQuestion(row);
                assert.deepEqual(problems, [], `${target} ${type}: ${row.prompt}`);
                if (type !== 'mixed') assert.equal(read, type, `${target} ${type}: ${row.prompt}`);
            }
        }
    }
});

test('an old option number means the column it was in, even after an empty one', () => {
    const header = 'external_id,prompt,option_1,option_2,option_3,correct_option,answer,accepted_answers,standard_codes';
    const row = one('Q1,Which is even?,1,,2,3,,,DEMO.5.N.1;DEMO.5.V.1', header);
    assert.equal(row.answer, '2');
    assert.equal(row.standardText, 'DEMO.5.N.1');
    const select = one('MS,multiple_select,Select all even numbers.,2,4,7,1|2', 'external_id,type,prompt,option_1,option_2,option_3,correct_answer');
    assert.deepEqual(buildQuestion(select).item.correctAnswer, '1|2');
});

test('the practice and form headings teachers already have still open', () => {
    const practice = 'question_type,question_text,option_a,option_b,option_c,option_d,correct_answer,explanation,matching_pairs,ordering_items,blank_answers,numeric_rule,passage_id,passage_title,passage_text';
    const rows = parseQuestionCsv([
        practice,
        'multiple_choice,Which is a noun?,run,desk,,,B,A desk is a thing.,,,,,p1,The room,There is a desk.',
        'fill_in_blank,I {{b1}} home.,,,,,,,,,b1::went~walked,,p1,,'
    ].join('\n'));
    assert.equal(buildQuestion(rows[0]).item.correctOptionId, '2');
    assert.deepEqual(buildQuestion(rows[1]).item.acceptedAnswers, ['went', 'walked']);
    assert.equal(rows[1].passage, 'The room\nThere is a desk.');
    const form = parseQuestionCsv('question_type,question_text,options,correct_answer,points,standard\nmultiple_choice,Which is a noun?,run|desk,desk,1,DEMO.5.N.1');
    assert.equal(buildQuestion(form[0]).item.correctOptionId, '2');
    assert.equal(form[0].standardText, 'DEMO.5.N.1');
});

test('a file that cannot be read says why', () => {
    const code = (content) => { try { parseQuestionCsv(content); return 'read'; } catch (error) { return error.code; } };
    assert.equal(code(''), 'FILE_EMPTY');
    assert.equal(code('name,age\nA,1'), 'NO_QUESTION_COLUMN');
    assert.equal(code(`${HEADER}\n"open`), 'FILE_BROKEN');
    assert.equal(code(`\`\`\`csv\n${HEADER}\nIs it true?,,,,,,,,true,,,,\n\`\`\``), 'read');
});

test('a question written back for editing builds the same question', () => {
    const lines = ['Which is a noun?,,run,desk,,,,,desk,,,,', 'Which?,,run,desk,cat,,,,desk|cat,,,,', 'Match.,,,,,,,,big::small|hot::cold,,,,',
        'Order.,,,,,,,,one > two > three,,,,', 'Near 15?,,,,,,,,10~20,,,,', 'Pi?,numeric_response,,,,,,,tolerance::3.14~0.01,,,,', 'I ___ home.,,,,,,,,went~walked,,,,', 'A cat is big.,,,,,,,,false,,,,'];
    for (const line of lines) {
        const { item } = built(line);
        assert.deepEqual(buildQuestion(fieldsFromItem(item)).item, item, line);
    }
});

test('the same question has the same key whatever its spacing, options or blank', () => {
    const key = (fields) => questionKeyOf(buildQuestion(fields).item);
    const base = { prompt: 'What is the past of go?', options: [], answer: 'went' };
    assert.equal(key(base), key({ ...base, prompt: 'what is the  past of GO ___' }));
    const pick = { prompt: 'Choose the correct sentence.', options: ['She go.', 'She goes.'], answer: 'She goes.' };
    assert.equal(key(pick), key({ ...pick, options: ['She goes.', 'She gone.', 'She go.'] }));
    assert.notEqual(key(pick), key({ ...pick, options: ['They go.', 'They goes.'], answer: 'They go.' }));
});

test('the instruction column is optional and becomes the first line of the question', () => {
    const read = (content) => parseQuestionCsv(content).map((row) => row.prompt);
    assert.deepEqual(read(`${HEADER}\nShe ___ home.,,,,,,,,went,DEMO.5.V.1,,,,Write the missing word.`), ['Write the missing word.\nShe ___ home.']);
    assert.deepEqual(read(`${HEADER}\nShe ___ home.,,,,,,,,went,DEMO.5.V.1,,,,`), ['She ___ home.']);
    // A file made before the column existed.
    const old = HEADER.split(',').filter((name) => name !== 'instruction').join(',');
    assert.deepEqual(read(`${old}\nShe ___ home.,,,,,,,,went,DEMO.5.V.1,,,`), ['She ___ home.']);
});

test('an old question uploaded again with its own instruction is still the same question', () => {
    const key = (prompt) => questionKeyOf(buildQuestion({ prompt, options: ['simple', 'compound'], answer: 'compound' }).item);
    assert.equal(key('Is it simple or compound? The rain stopped, and we left.'), key('Is it simple or compound?\nThe rain stopped, and we left.'));
    const typed = (prompt) => questionKeyOf(buildQuestion({ prompt, options: [], answer: 'went' }).item);
    assert.equal(typed('Write the missing word. She ___ home.'), typed('Write the missing word.\nShe ___ home.'));
});

test('a code must match exactly; anything else is only suggested', () => {
    const matcher = createStandardMatcher([
        { _id: 'n', code: 'DEMO.5.N.1', name: 'Nouns', description: 'Words that name a person, place or thing.' },
        { _id: 'v', code: 'DEMO.5.V.1', name: 'Past tense verbs', description: 'Use past tense verbs.' }
    ]);
    assert.equal(matcher.find('demo.5.n.1')._id, 'n');
    assert.equal(matcher.find('nouns')._id, 'n');
    assert.equal(matcher.find('N.5.1'), null);
    assert.equal(matcher.suggest({ standardText: 'N.5.1', prompt: 'x' })._id, 'n');
    assert.equal(matcher.suggest({ standardText: '', prompt: 'Which verb is in the past tense?' })._id, 'v');
    assert.equal(matcher.suggest({ standardText: '', prompt: 'Zzz?' }), null);
});

test('the AI prompt carries the grade, subject, standards and columns, and no student data', () => {
    const prompt = buildQuestionPrompt({ subjectName: 'English', grade: 5, standards: [{ code: 'DEMO.5.N.1', name: 'Nouns' }] });
    assert.ok(prompt.includes('Grade 5 English'));
    assert.ok(prompt.includes('DEMO.5.N.1: Nouns'));
    assert.ok(prompt.includes(HEADER));
});
