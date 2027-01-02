import assert from 'node:assert/strict';
import test from 'node:test';
import { buildLevelledReadingCsvTemplate, buildReadingCsvTemplate, parseReadingCsv, readAloudPartsOf } from './readingCsvImport.js';

test('template round-trips multiline text and optional MCQ, true/false, and short answer questions', () => {
  const reading = parseReadingCsv(buildReadingCsvTemplate());
  assert.equal(reading.title, 'The Brave Little Bird');
  assert.equal(reading.originalText, 'Mina found a small bird under a tree.\n\nShe gently carried it to the animal shelter.');
  assert.deepEqual(reading.sections, [
    { order: 1, title: 'A Small Discovery', text: 'Mina found a small bird under a tree.' },
    { order: 2, title: 'A Kind Choice', text: 'She gently carried it to the animal shelter.' },
  ]);
  assert.deepEqual(reading.questions.map(({ type }) => type), [
    'multiple_choice',
    'true_false',
    'short_answer',
  ]);
  assert.equal(reading.questions[0].correctIndex, 0);
  assert.equal(reading.questions[1].correctAnswer, true);
  assert.equal(reading.questions[2].prompt, 'Use a detail from the story.');
  assert.deepEqual(reading.vocabularySubstitutions, [
    { original: 'shelter', simple: 'safe place', definition: 'a place that cares for animals' },
    { original: 'gently', simple: 'softly', definition: 'in a careful and kind way' },
  ]);
});

test('reading CSV can omit all questions and preserves paragraph indentation', () => {
  const csv = 'title,original_text\n"My essay","  Opening line.\n\n    Indented paragraph."';
  const reading = parseReadingCsv(csv);
  assert.equal(reading.questions.length, 0);
  assert.equal(reading.originalText, '  Opening line.\n\n    Indented paragraph.');
  assert.deepEqual(reading.vocabularySubstitutions, []);
  assert.deepEqual(reading.sections, []);
});

test('section CSV preserves formatting and ignores legacy audio_url values', () => {
  const obsoleteAudioUrl = 'not-a-valid-audio-url';
  const csv = [
    'title,section_order,section_title,section_text,audio_url',
    `Story,1,Opening,"  First paragraph.\n\n    Indented line.",${obsoleteAudioUrl}`,
    ',2,Ending,The end.,',
  ].join('\n');
  const reading = parseReadingCsv(csv);
  assert.equal(reading.originalText, '  First paragraph.\n\n    Indented line.\n\nThe end.');
  assert.equal(reading.sections[0].audioUrl, undefined);
  assert.equal(reading.sections[1].order, 2);
});

test('section CSV rejects gaps', () => {
  const header = 'title,section_order,section_text,audio_url\n';
  assert.throws(() => parseReadingCsv(`${header}Story,2,Section,`), /start at 1 and have no gaps/);
});

test('CSV accepts phrase vocabulary on different rows and merges unique entries', () => {
  const csv = [
    'title,section_order,section_text,vocabulary_words,vocabulary_simplifications,vocabulary_definitions',
    'Story,1,"The team run the store each morning.","run the store","manage the shop","to be responsible for a shop"',
    ',2,"The team opens early.",team,,a group working together',
  ].join('\n');
  const reading = parseReadingCsv(csv);
  assert.deepEqual(reading.vocabularySubstitutions, [
    { original: 'run the store', simple: 'manage the shop', definition: 'to be responsible for a shop' },
    { original: 'team', simple: '', definition: 'a group working together' },
  ]);
});

test('CSV rejects vocabulary terms embedded only inside another word', () => {
  const csv = 'title,original_text,vocabulary_words,vocabulary_definitions\nStory,They opened the store.,he,a person';
  assert.throws(() => parseReadingCsv(csv), /was not found in the passage/);
});

test('CSV rejects vocabulary words that are not found in the passage', () => {
  const csv = [
    'title,original_text,vocabulary_words,vocabulary_definitions',
    'Essay,"A short passage.",missing,"A definition"',
  ].join('\n');
  assert.throws(() => parseReadingCsv(csv), /was not found in the passage/);
});

test('CSV rejects a correct answer that does not match an MCQ option', () => {
  const csv = [
    'title,original_text,question_type,question,options,correct_answer',
    'Essay,Passage,mcq,Question?,First|Second,Third',
  ].join('\n');
  assert.throws(() => parseReadingCsv(csv), /correct_answer must exactly match/);
});

test('CSV rejects inconsistent repeated lesson details', () => {
  const csv = [
    'title,original_text,question_type,question',
    'Essay,Passage,mcq,First?',
    'Different title,,true_false,Second?',
  ].join('\n');
  assert.throws(() => parseReadingCsv(csv), /different title/);
});

test('CSV rejects unclosed quotes', () => {
  assert.throws(() => parseReadingCsv('title,original_text\nEssay,"passage'), /unclosed quoted value/);
});

test('a CSV without a level column has no levels', () => {
  assert.deepEqual(parseReadingCsv(buildReadingCsvTemplate()).levels, []);
  assert.deepEqual(parseReadingCsv('title,original_text\nStory,Once.').levels, []);
});

test('the levels template gives one reading at three levels with shared questions', () => {
  const reading = parseReadingCsv(buildLevelledReadingCsvTemplate());
  assert.deepEqual(reading.levels.map(({ level }) => level), [3, 4, 5]);
  assert.equal(reading.originalText, reading.levels[2].text);
  assert.equal(reading.questions.length, 3);
  assert.deepEqual(reading.levels.map(readAloudPartsOf), ['2 sections', '2 sections', '2 sections']);
  assert.equal(readAloudPartsOf({ text: 'One.\n\nTwo.\n\nThree.', sections: [] }), '3 paragraphs');
  for (const { sections } of reading.levels) {
    assert.deepEqual(sections.map(({ title }) => title), ['A Small Discovery', 'A Kind Choice']);
  }
  assert.equal(reading.levels[0].vocabularySubstitutions[0].definition, 'a place that helps animals');
  assert.equal(reading.levels[1].vocabularySubstitutions[0].definition, 'a place that cares for animals');
  assert.deepEqual(reading.vocabularySubstitutions, reading.levels[2].vocabularySubstitutions);
});

test('levels can be in any order, written in sections, and repeated on question rows', () => {
  const reading = parseReadingCsv([
    'title,level,section_order,section_title,section_text,question_type,question',
    'Story,5,1,Start,The long first part.,,',
    ',3,2,End,The end.,,',
    ',3,1,Start,The start.,,',
    ',5,2,End,The long last part.,,',
    ',3,,,,short_answer,What happened?',
  ].join('\n'));
  assert.deepEqual(reading.levels.map(({ level, text }) => [level, text]), [
    [3, 'The start.\n\nThe end.'],
    [5, 'The long first part.\n\nThe long last part.'],
  ]);
  assert.deepEqual(reading.sections.map(({ text }) => text), ['The long first part.', 'The long last part.']);
  assert.equal(reading.questions.length, 1);
});

test('a word on a row with no level goes to every level that has it, unless a level explains it', () => {
  const reading = parseReadingCsv([
    'title,level,original_text,vocabulary_words,vocabulary_definitions',
    'Story,3,The bird is small.,bird,an animal that flies',
    ',4,The bird is very small.,,',
    ',5,The tiny sparrow rests.,,',
    ',,,bird,a feathered animal',
  ].join('\n'));
  assert.deepEqual(
    reading.levels.map(({ vocabularySubstitutions }) => vocabularySubstitutions.map(({ definition }) => definition)),
    [['an animal that flies'], ['a feathered animal'], []],
  );
});

test('level mistakes name the row or the level', () => {
  const parse = (...rows) => () => parseReadingCsv(['title,level,original_text,vocabulary_words,vocabulary_definitions', ...rows].join('\n'));
  assert.throws(parse('Story,easy,One.,,'), /Row 2: level must be a whole number from 1 to 12/);
  assert.throws(parse('Story,3,One.,,', ',,Two.,,'), /Row 3: add a level for this passage text/);
  assert.throws(parse('Story,3,One.,,', ',3,Two.,,'), /Level 3 has two different passages/);
  assert.throws(parse('Story,3,One.,,', ',4,One.,,'), /Levels 3 and 4 have the same passage/);
  assert.throws(parse('Story,3,One.,,', ',4,,,'), /Row 3: level 4 has no passage text/);
  assert.throws(parse('Story,3,One.,Two,a number', ',4,Two.,,'), /Row 2: vocabulary item "Two" was not found in the level 3 passage/);
});

test('a file with only one level imports as an ordinary reading', () => {
  const reading = parseReadingCsv('title,level,original_text\nStory,5,Once.');
  assert.deepEqual(reading.levels, []);
  assert.equal(reading.originalText, 'Once.');
});

const tagged = (header, ...rows) => parseReadingCsv([header, ...rows].join('\n')).questions.map(({ standardCode }) => standardCode);

test('a file without a standard column, or with empty cells, imports with no standards', () => {
  assert.deepEqual(tagged(
    'title,original_text,question_type,question,correct_answer', 'Story,Once.,true_false,Yes?,True',
  ), ['']);
  assert.deepEqual(tagged(
    'title,original_text,question_type,question,correct_answer,standard', 'Story,Once.,true_false,Yes?,True,  ',
  ), ['']);
});

test('each question type can carry one standard, in capitals, from either column name', () => {
  for (const column of ['standard', 'standard_code']) {
    assert.deepEqual(tagged(
      `title,original_text,question_type,question,options,correct_answer,${column}`,
      'Story,Once.,mcq,Which?,a|b,a, rl.5.1 ',
      ',,true_false,Yes?,,True,RL.5.2',
      ',,short_answer,Why?,,,rl.5.3',
    ), ['RL.5.1', 'RL.5.2', 'RL.5.3']);
  }
});

test('a standard on a row with no question names the row', () => {
  assert.throws(() => parseReadingCsv([
    'title,section_order,section_text,question_type,question,correct_answer,standard',
    'Story,1,Once.,true_false,Yes?,True,RL.5.1',
    ',2,Later.,,,,RL.5.2',
  ].join('\n')), /Row 3: a standard needs a question/);
});

test('standards work in a file with levels and with empty section titles', () => {
  const reading = parseReadingCsv([
    'title,level,section_order,section_title,section_text,question_type,question,correct_answer,standard',
    'Story,3,1,,The start.,true_false,Yes?,True,RL.3.1',
    ',5,1,,The long start.,,,,',
  ].join('\n'));
  assert.equal(reading.levels.length, 2);
  assert.deepEqual(reading.sections.map(({ title }) => title), ['']);
  assert.deepEqual(reading.questions.map(({ standardCode }) => standardCode), ['RL.3.1']);
});

test('the templates offer the standard column and leave it empty', () => {
  for (const csv of [buildReadingCsvTemplate(), buildLevelledReadingCsvTemplate()]) {
    assert.match(csv.split('\r\n')[0], /,order,standard$/);
    assert.ok(parseReadingCsv(csv).questions.every(({ standardCode }) => standardCode === ''));
  }
});
