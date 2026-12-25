// One reader for every question file. Teachers make these files in Excel, in
// Google Sheets and with AI tools, so the same column arrives under several
// names and the same answer is written in several ways.

const text = (value) => String(value ?? '').trim();

const FENCED = /```[a-z]*[ \t]*\r?\n([\s\S]*?)```/i;

const detectDelimiter = (content) => {
    const firstLine = content.split(/\r?\n/, 1)[0] || '';
    const counts = [',', ';', '\t'].map((delimiter) => ({
        delimiter,
        count: firstLine.split(delimiter).length - 1
    }));
    counts.sort((a, b) => b.count - a.count);
    return counts[0].count > 0 ? counts[0].delimiter : ',';
};

const readCells = (rawText) => {
    const content = String(rawText || '').replace(/^\uFEFF/, '');
    const delimiter = detectDelimiter(content);
    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;

    for (let i = 0; i < content.length; i += 1) {
        const char = content[i];
        if (inQuotes) {
            if (char === '"') {
                if (content[i + 1] === '"') {
                    cell += '"';
                    i += 1;
                } else {
                    inQuotes = false;
                }
            } else {
                cell += char;
            }
            continue;
        }
        // Only a quote at the start of a cell opens one: in  The word "cat" is
        // the quotes belong to the question.
        if (char === '"' && cell.trim() === '') {
            cell = '';
            inQuotes = true;
        } else if (char === delimiter) {
            row.push(cell);
            cell = '';
        } else if (char === '\n' || char === '\r') {
            if (char === '\r' && content[i + 1] === '\n') i += 1;
            row.push(cell);
            rows.push(row);
            row = [];
            cell = '';
        } else {
            cell += char;
        }
    }
    if (cell !== '' || row.length > 0) {
        row.push(cell);
        rows.push(row);
    }
    return {
        rows: rows.filter((cells) => cells.some((value) => text(value) !== '')),
        isBroken: inQuotes
    };
};

export const parseCsv = (rawText) => readCells(rawText).rows;

const OPTION_LETTERS = ['a', 'b', 'c', 'd', 'e', 'f'];

const OTHER_NAMES = {
    question_text: ['question', 'prompt', 'stem'],
    question_type: ['type'],
    correct_answer: ['answer', 'correct', 'correct_option', 'answer_key', 'right_answer'],
    explanation: ['rationale', 'reason'],
    instruction: ['instructions', 'directions'],
    matching_pairs: ['pairs'],
    ordering_items: ['steps'],
    blank_answers: ['blanks'],
    passage_id: ['text_id'],
    passage_title: ['text_title'],
    passage_text: ['passage', 'reading_text', 'story'],
    standard: ['standard_code', 'standard_id'],
    accepted_answers: ['accepted_answer', 'acceptable_answers', 'acceptable_answer', 'answers'],
    ...Object.fromEntries(OPTION_LETTERS.map((letter, index) => [
        `option_${letter}`,
        [`option_${index + 1}`, `choice_${letter}`, `choice_${index + 1}`, letter]
    ]))
};

const normalizeHeader = (value) => text(value)
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

/**
 * Returns { headers, records, isBroken }. A record is a function: record('question_text')
 * reads that column under any of its names.
 */
export const readQuestionTable = (rawText) => {
    const content = String(rawText || '');
    const fenced = content.match(FENCED);
    const { rows, isBroken } = readCells(fenced ? fenced[1] : content);
    const headers = (rows[0] || []).map(normalizeHeader);
    const names = (name) => [name, ...(OTHER_NAMES[name] || [])].filter((entry) => headers.includes(entry));
    const records = rows.slice(1).map((cells) => (name) => {
        for (const entry of names(name)) {
            const value = text(cells[headers.indexOf(entry)]);
            if (value) return value;
        }
        return '';
    });
    return { headers, records, isBroken, hasColumn: (name) => names(name).length > 0 };
};

const TYPES = {
    multiple_choice: ['multiplechoice', 'single_choice', 'mcq', 'mc', 'choice', 'multiple_choice_question', 'اختيار_من_متعدد'],
    true_false: ['truefalse', 'true_or_false', 'true/false', 'true_/_false', 'tf', 't/f', 'boolean', 'صح_/_خطأ', 'صح/خطأ', 'صح_أو_خطأ'],
    short_answer: ['shortanswer', 'sa', 'text', 'short_text', 'paragraph', 'essay', 'long_answer', 'open_ended', 'إجابة_قصيرة', 'اجابة_قصيرة'],
    multiple_select: ['multi_select', 'multipleselect', 'multiselect', 'select_all', 'selectall', 'select_all_that_apply', 'checkbox', 'checkboxes', 'multiple_response', 'اختيار_متعدد', 'اختيار_من_متعدد_(كل_الإجابات)'],
    matching: ['match', 'pairs', 'pair', 'مطابقة'],
    ordering: ['order', 'sequence', 'sequencing', 'ترتيب'],
    fill_in_blank: ['fill_in_the_blank', 'fill_in_the_blanks', 'fill_in_blanks', 'fillinblank', 'fillintheblank', 'fill_blank', 'fillblank', 'fitb', 'blanks', 'cloze', 'أكمل_الفراغ', 'اكمل_الفراغ'],
    numeric_response: ['numeric', 'numerical', 'number', 'numeric_answer', 'إجابة_رقمية', 'اجابة_رقمية']
};
const TYPE_BY_NAME = new Map(Object.entries(TYPES).flatMap(([type, names]) => [type, ...names].map((name) => [name, type])));

/** The question type a teacher or an AI tool meant, or '' when it is not known. */
export const readQuestionType = (value) => TYPE_BY_NAME.get(text(value).toLowerCase().replace(/[\s-]+/g, '_')) || '';

const TRUE_WORDS = ['true', 't', '1', 'yes', 'صح', 'صحيح', 'صحيحة'];
const FALSE_WORDS = ['false', 'f', '0', 'no', 'خطأ', 'خطا', 'خاطئ', 'خاطئة'];

/** true, false, or null when the answer is neither. */
export const readTrueFalse = (value) => {
    const word = text(value).toLowerCase();
    if (TRUE_WORDS.includes(word)) return true;
    return FALSE_WORDS.includes(word) ? false : null;
};

/** The six option columns as written, with empty ones kept so that C stays the third. */
export const readOptionColumns = (record) => {
    const columns = OPTION_LETTERS.map((letter) => record(`option_${letter}`));
    return columns.some(Boolean) ? columns : text(record('options')).split('|').map(text).filter(Boolean);
};

const ARABIC_LETTERS = { 'أ': 0, 'ا': 0, 'ب': 1, 'ج': 2, 'د': 3 };

/** Which option an answer names: "C", "C)", "Option C", "C) desk", or the words of the option. */
export const findOption = (answer, columns) => {
    const wanted = text(answer);
    if (!wanted) return -1;
    const letter = wanted.match(/^(?:(?:option|choice)[\s_]*)?([a-f])[).:]?$/i);
    const position = letter ? OPTION_LETTERS.indexOf(letter[1].toLowerCase()) : ARABIC_LETTERS[wanted] ?? -1;
    if (columns[position]) return position;
    const exact = columns.indexOf(wanted);
    if (exact >= 0) return exact;
    const sameWords = columns.findIndex((option) => option.toLowerCase() === wanted.toLowerCase());
    if (sameWords >= 0) return sameWords;
    const both = wanted.match(/^([a-f])[).:]\s*(.+)$/i);
    const index = both ? OPTION_LETTERS.indexOf(both[1].toLowerCase()) : -1;
    return both && columns[index] && columns[index].toLowerCase() === both[2].toLowerCase() ? index : -1;
};

/** Every option a "select all" answer names, or [] when one of them is not there. */
export const findOptions = (answer, columns) => {
    for (const separator of ['|', /[,;]/, /[,;\s]+/]) {
        const found = text(answer).split(separator).filter((part) => text(part)).map((part) => findOption(part, columns));
        if (found.length > 0 && found.every((index) => index >= 0)) return [...new Set(found)].sort((a, b) => a - b);
    }
    return [];
};

/** "France = Paris" and "France -> Paris" are read as "France::Paris". */
export const readPairColumn = (value) => {
    if (value.includes('::')) return value;
    return value.split('|').map((pair) => pair.replace(/\s*(?:→|->|=>|=)\s*/, '::')).join('|');
};

/** "The sky is ___." is the same question as "The sky is {{b1}}." */
export const readBlankPrompt = (questionText) => {
    if (/\{\{[^}]+\}\}/.test(questionText)) return questionText;
    let number = 0;
    return questionText.replace(/_{2,}/g, () => `{{b${number += 1}}}`);
};

/** Excel can save a file in an old Arabic or English code page instead of UTF-8. */
export const readTextFile = async (file) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
        return new TextDecoder('windows-1256').decode(bytes);
    }
};
