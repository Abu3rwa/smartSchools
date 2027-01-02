const MAX_CSV_BYTES = 700 * 1024;
const MAX_QUESTIONS = 30;
const MAX_SECTIONS = 100;
const MAX_LEVEL = 12;

const parseRows = (source) => {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  let closedQuote = false;

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character === '"' && source[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
        closedQuote = true;
      } else {
        value += character;
      }
      continue;
    }
    if (character === '"' && value.length === 0 && !closedQuote) {
      quoted = true;
    } else if (character === ',') {
      row.push(value);
      value = '';
      closedQuote = false;
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && source[index + 1] === '\n') index += 1;
      row.push(value);
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
      value = '';
      closedQuote = false;
    } else {
      if (closedQuote && !/\s/.test(character)) {
        throw new Error('The CSV has unexpected text after a quoted value.');
      }
      if (!closedQuote) value += character;
    }
  }

  if (quoted) throw new Error('The CSV contains an unclosed quoted value.');
  row.push(value);
  if (row.some((cell) => cell.trim())) rows.push(row);
  return rows;
};

const normalizeHeader = (header) => header
  .replace(/^\uFEFF/, '')
  .trim()
  .toLowerCase()
  .replace(/[\s-]+/g, '_');
const getField = (record, key) => String(record[key] || '');

const parseBoolean = (value, column) => {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return false;
  if (['true', 'yes', '1'].includes(normalized)) return true;
  if (['false', 'no', '0'].includes(normalized)) return false;
  throw new Error(`${column} must be yes or no.`);
};

const trimPassage = (value) => value.replace(/^(?:\r\n|\r|\n)+|(?:\r\n|\r|\n)+$/g, '');

const hasPassage = (record) => ['original_text', 'section_order', 'section_title', 'section_text']
  .some((field) => getField(record, field).trim());

/** One passage from its rows: either `original_text`, or sections in order. */
const readPassage = (entries, originalText) => {
  const sections = [];
  const sectionOrders = new Set();
  for (const { record, row } of entries) {
    const sectionText = trimPassage(getField(record, 'section_text'));
    const sectionOrderValue = getField(record, 'section_order').trim();
    const sectionTitle = getField(record, 'section_title').trim();
    if (!sectionText && !sectionOrderValue && !sectionTitle) continue;
    if (!sectionText || !sectionOrderValue) {
      throw new Error(`Row ${row}: section_order and section_text are required for a section row.`);
    }
    const order = Number(sectionOrderValue);
    if (!Number.isInteger(order) || order < 1 || order > MAX_SECTIONS) {
      throw new Error(`Row ${row}: section_order must be a whole number from 1 to ${MAX_SECTIONS}.`);
    }
    if (sectionOrders.has(order)) throw new Error(`Row ${row}: section_order ${order} is duplicated.`);
    sectionOrders.add(order);
    if (sectionTitle.length > 200) throw new Error(`Row ${row}: section_title must be 200 characters or fewer.`);
    if (sectionText.length > 50000) throw new Error(`Row ${row}: section_text must be 50,000 characters or fewer.`);
    sections.push({ order, title: sectionTitle, text: sectionText });
    if (sections.length > MAX_SECTIONS) throw new Error(`A reading can include no more than ${MAX_SECTIONS} sections.`);
  }
  sections.sort((a, b) => a.order - b.order);
  if (sections.some((section, index) => section.order !== index + 1)) {
    throw new Error('Section orders must start at 1 and have no gaps.');
  }
  if (sections.length && originalText.trim()) {
    throw new Error('Use either original_text or section_text rows, not both.');
  }
  return {
    text: sections.length ? sections.map((section) => section.text).join('\n\n') : originalText,
    sections,
  };
};

const passageHasTerm = (passage, normalizedTerm) => {
  const escaped = normalizedTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, 'u')
    .test(passage.normalize('NFKC').toLocaleLowerCase());
};

const readLevel = (record, row) => {
  const value = getField(record, 'level').trim();
  if (!value) return null;
  const level = Number(value);
  if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL) {
    throw new Error(`Row ${row}: level must be a whole number from 1 to ${MAX_LEVEL}.`);
  }
  return level;
};

/**
 * The passages in the file, easiest first. Without a `level` column there is one. With it,
 * every row that carries passage text belongs to the level written on that row.
 */
const readPassages = (entries) => {
  if (!entries.some(({ level }) => level !== null)) {
    const originalText = trimPassage(getField(entries[0].record, 'original_text'));
    return [{ level: null, ...readPassage(entries, originalText) }];
  }
  const rowsByLevel = new Map();
  for (const entry of entries) {
    if (!hasPassage(entry.record)) continue;
    if (entry.level === null) throw new Error(`Row ${entry.row}: add a level for this passage text.`);
    rowsByLevel.set(entry.level, [...(rowsByLevel.get(entry.level) || []), entry]);
  }
  const passages = [...rowsByLevel].sort(([a], [b]) => a - b).map(([level, rows]) => {
    const texts = [...new Set(rows.map(({ record }) => trimPassage(getField(record, 'original_text'))).filter((text) => text.trim()))];
    if (texts.length > 1) throw new Error(`Level ${level} has two different passages in original_text.`);
    return { level, ...readPassage(rows, texts[0] || '') };
  });
  for (const { level, row } of entries) {
    if (level !== null && !rowsByLevel.has(level)) throw new Error(`Row ${row}: level ${level} has no passage text.`);
  }
  const levelByText = new Map();
  for (const { level, text } of passages) {
    if (levelByText.has(text)) throw new Error(`Levels ${levelByText.get(text)} and ${level} have the same passage.`);
    levelByText.set(text, level);
  }
  return passages;
};

/**
 * Word meanings for each passage. A row with a level explains that level's words; a row
 * without one explains the word in every passage that has it.
 */
const readVocabulary = (entries, passages) => {
  const termsByPassage = new Map(passages.map((passage) => [passage, new Map()]));
  for (const { record, row, level } of entries) {
    const words = getField(record, 'vocabulary_words').split('|').map((word) => word.trim()).filter(Boolean);
    const definitions = getField(record, 'vocabulary_definitions').split('|').map((definition) => definition.trim());
    const simplifications = getField(record, 'vocabulary_simplifications').split('|').map((simple) => simple.trim());
    if (!words.length) {
      if (definitions.some(Boolean) || simplifications.some(Boolean)) {
        throw new Error(`Row ${row}: add vocabulary_words for the supplied vocabulary definitions or simplifications.`);
      }
      continue;
    }
    if (definitions.length !== words.length) {
      throw new Error(`Row ${row}: add one vocabulary definition for each vocabulary word, in the same order.`);
    }
    const hasSimplifications = simplifications.some(Boolean);
    if (hasSimplifications && simplifications.length !== words.length) {
      throw new Error(`Row ${row}: add one vocabulary simplification per word, or leave that column empty.`);
    }
    for (const [index, original] of words.entries()) {
      if (!definitions[index]) throw new Error(`Row ${row}: add a definition for vocabulary item "${original}".`);
      const term = original.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ').trim();
      const targets = passages.filter((passage) => (
        (level === null || passage.level === level) && passageHasTerm(passage.text, term)
      ));
      if (!targets.length) {
        throw new Error(level === null
          ? `Vocabulary item "${original}" was not found in the passage.`
          : `Row ${row}: vocabulary item "${original}" was not found in the level ${level} passage.`);
      }
      const substitution = { original, simple: hasSimplifications ? simplifications[index] : '', definition: definitions[index] };
      for (const passage of targets) {
        const terms = termsByPassage.get(passage);
        const existing = terms.get(term);
        // A meaning written for one level is more exact than one written for all of them.
        if (existing && existing.level !== null && level === null) continue;
        if (existing && existing.level === level
          && (existing.substitution.definition !== substitution.definition || existing.substitution.simple !== substitution.simple)) {
          throw new Error(`Vocabulary item "${original}" has conflicting definitions in the CSV.`);
        }
        terms.set(term, { level, substitution });
      }
    }
  }
  return passages.map((passage) => {
    const vocabulary = [...termsByPassage.get(passage).values()].map(({ substitution }) => substitution);
    if (vocabulary.length > 30) {
      throw new Error(passage.level === null
        ? 'A reading can include no more than 30 vocabulary words or phrases.'
        : `Level ${passage.level} can include no more than 30 vocabulary words or phrases.`);
    }
    return { ...passage, vocabularySubstitutions: vocabulary };
  });
};

/** The parts students read aloud: the sections, or the paragraphs of a plain passage. */
export const readAloudPartsOf = ({ text, sections }) => (sections?.length
  ? `${sections.length} sections`
  : `${String(text || '').split(/\n{2,}/).filter((part) => part.trim()).length} paragraphs`);

export const parseReadingCsv = (csvText) => {
  const source = String(csvText || '');
  if (new TextEncoder().encode(source).length > MAX_CSV_BYTES) {
    throw new Error('CSV must be no larger than 700 KB.');
  }
  const rows = parseRows(source);
  if (rows.length < 2) throw new Error('CSV needs a header row and at least one reading row.');

  const headers = rows[0].map(normalizeHeader);
  if (new Set(headers).size !== headers.length) throw new Error('CSV contains duplicate column names.');
  const requiredHeaders = ['title'];
  const missingHeaders = requiredHeaders.filter((header) => !headers.includes(header));
  if (missingHeaders.length) throw new Error(`Missing required column(s): ${missingHeaders.join(', ')}.`);

  const records = rows.slice(1).map((cells, rowIndex) => {
    if (cells.length > headers.length && cells.slice(headers.length).some((cell) => cell.trim())) {
      throw new Error(`Row ${rowIndex + 2} has more values than the header row.`);
    }
    return Object.fromEntries(headers.map((header, index) => [header, cells[index] || '']));
  });
  const first = records[0];
  const entries = records.map((record, index) => ({ record, row: index + 2, level: readLevel(record, index + 2) }));
  const isLevelled = entries.some(({ level }) => level !== null);
  const sharedFields = [
    'title', ...(isLevelled ? [] : ['original_text']), 'subject_area', 'source_document', 'topic_tags', 'language', 'is_shared',
  ];
  for (const { record, row } of entries) {
    for (const field of sharedFields) {
      if (getField(record, field).trim() && getField(record, field).trim() !== getField(first, field).trim()) {
        throw new Error(`Row ${row} has a different ${field}; use one CSV per reading.`);
      }
    }
  }

  const title = getField(first, 'title').trim();
  const passages = readVocabulary(entries, readPassages(entries));
  // The highest level is the reading's own passage; the others are its easier versions.
  const main = passages.at(-1);
  if (!title || !main?.text.trim()) throw new Error('The first row must include the reading title and passage text or section text.');
  const questions = [];
  for (const [index, record] of records.entries()) {
    const type = getField(record, 'question_type').trim().toLowerCase().replace(/[\s-]+/g, '_');
    const question = getField(record, 'question').trim();
    const standardCode = (getField(record, 'standard').trim() || getField(record, 'standard_code').trim()).toUpperCase();
    if (!type && !question) {
      if (standardCode) throw new Error(`Row ${index + 2}: a standard needs a question on the same row.`);
      continue;
    }
    if (!type || !question) throw new Error(`Row ${index + 2}: question_type and question are both required.`);
    const order = getField(record, 'order').trim() ? Number(record.order) : questions.length + 1;
    if (!Number.isInteger(order) || order < 1) throw new Error(`Row ${index + 2}: order must be a positive whole number.`);

    if (['mcq', 'multiple_choice'].includes(type)) {
      const options = getField(record, 'options').split('|').map((option) => option.trim()).filter(Boolean);
      if (options.length < 2 || options.length > 6) {
        throw new Error(`Row ${index + 2}: MCQ options must contain 2 to 6 choices separated by |.`);
      }
      const answer = getField(record, 'correct_answer').trim().toLocaleLowerCase();
      const correctIndex = options.findIndex((option) => option.toLocaleLowerCase() === answer);
      if (correctIndex < 0) throw new Error(`Row ${index + 2}: correct_answer must exactly match one of the MCQ options.`);
      questions.push({ type: 'multiple_choice', question, options, correctIndex, order, standardCode });
    } else if (['true_false', 'tf'].includes(type)) {
      const answer = getField(record, 'correct_answer').trim().toLowerCase();
      if (!['true', 'false'].includes(answer)) {
        throw new Error(`Row ${index + 2}: true/false correct_answer must be True or False.`);
      }
      questions.push({ type: 'true_false', question, correctAnswer: answer === 'true', order, standardCode });
    } else if (['short_answer', 'short_response'].includes(type)) {
      questions.push({ type: 'short_answer', question, prompt: getField(record, 'prompt').trim(), order, standardCode });
    } else {
      throw new Error(`Row ${index + 2}: question_type must be mcq, true_false, or short_answer.`);
    }
    if (questions.length > MAX_QUESTIONS) throw new Error(`A reading can include no more than ${MAX_QUESTIONS} questions.`);
  }

  return {
    title,
    originalText: main.text,
    sections: main.sections,
    subjectArea: getField(first, 'subject_area').trim(),
    sourceDocument: getField(first, 'source_document').trim(),
    topicTags: getField(first, 'topic_tags').split('|').map((tag) => tag.trim()).filter(Boolean),
    language: getField(first, 'language').trim() || 'en',
    isShared: parseBoolean(getField(first, 'is_shared'), 'is_shared'),
    vocabularySubstitutions: main.vocabularySubstitutions,
    levels: passages.length > 1
      ? passages.map(({ level, text, sections, vocabularySubstitutions }) => ({
        level, text, sections, vocabularySubstitutions,
      }))
      : [],
    questions,
  };
};

const csvCell = (value) => {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const TEMPLATE_HEADERS = [
  'title', 'level', 'original_text', 'section_order', 'section_title', 'section_text',
  'subject_area', 'source_document', 'topic_tags', 'language', 'is_shared',
  'vocabulary_words', 'vocabulary_simplifications', 'vocabulary_definitions',
  'question_type', 'question', 'prompt', 'options', 'correct_answer', 'order', 'standard',
];

const buildTemplate = (records) => {
  const rows = [TEMPLATE_HEADERS, ...records.map((record) => TEMPLATE_HEADERS.map((header) => record[header] ?? ''))];
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
};

const TEMPLATE_DETAILS = {
  title: 'The Brave Little Bird',
  subject_area: 'English',
  source_document: 'Teacher-created',
  topic_tags: 'stories|comprehension',
  language: 'en',
  is_shared: 'no',
};
const TEMPLATE_QUESTIONS = [
  {
    question_type: 'mcq', question: 'Where did Mina find the bird?',
    options: 'under a tree|in a classroom|beside a river', correct_answer: 'under a tree', order: '1',
  },
  { question_type: 'true_false', question: 'Mina took the bird to an animal shelter.', correct_answer: 'True', order: '2' },
  {
    question_type: 'short_answer', question: 'Why do you think Mina helped the bird?',
    prompt: 'Use a detail from the story.', order: '3',
  },
];

/** One level, written in sections. */
export const buildReadingCsvTemplate = () => buildTemplate([
  {
    ...TEMPLATE_DETAILS,
    section_order: '1', section_title: 'A Small Discovery', section_text: 'Mina found a small bird under a tree.',
    vocabulary_words: 'shelter|gently',
    vocabulary_simplifications: 'safe place|softly',
    vocabulary_definitions: 'a place that cares for animals|in a careful and kind way',
    ...TEMPLATE_QUESTIONS[0],
  },
  {
    section_order: '2', section_title: 'A Kind Choice', section_text: 'She gently carried it to the animal shelter.',
    ...TEMPLATE_QUESTIONS[1],
  },
  TEMPLATE_QUESTIONS[2],
]);

/** The same story at three levels, each in the same two sections, with one set of questions. */
export const buildLevelledReadingCsvTemplate = () => buildTemplate([
  {
    ...TEMPLATE_DETAILS,
    level: '3', section_order: '1', section_title: 'A Small Discovery',
    section_text: 'Mina saw a small bird. It was under a tree.',
    vocabulary_words: 'shelter', vocabulary_simplifications: 'safe place', vocabulary_definitions: 'a place that helps animals',
    ...TEMPLATE_QUESTIONS[0],
  },
  {
    level: '3', section_order: '2', section_title: 'A Kind Choice',
    section_text: 'The bird was hurt. Mina took it to the animal shelter.',
    ...TEMPLATE_QUESTIONS[1],
  },
  {
    level: '4', section_order: '1', section_title: 'A Small Discovery',
    section_text: 'Mina found a small bird under a tree. It could not fly.',
    vocabulary_words: 'shelter|gently', vocabulary_simplifications: 'safe place|softly',
    vocabulary_definitions: 'a place that cares for animals|in a soft and careful way',
    ...TEMPLATE_QUESTIONS[2],
  },
  {
    level: '4', section_order: '2', section_title: 'A Kind Choice',
    section_text: 'She picked it up gently and carried it to the animal shelter.',
  },
  {
    level: '5', section_order: '1', section_title: 'A Small Discovery',
    section_text: 'While she was walking home, Mina discovered a small bird under a tree. Its wing was injured, so it could not fly.',
    vocabulary_words: 'discovered|injured', vocabulary_simplifications: 'found|hurt',
    vocabulary_definitions: 'found something for the first time|hurt in a part of the body',
  },
  {
    level: '5', section_order: '2', section_title: 'A Kind Choice',
    section_text: 'She lifted it gently and carried it to the animal shelter, where a vet could help.',
  },
]);
