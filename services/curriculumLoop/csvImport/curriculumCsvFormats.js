const PACING_HEADERS = ['date', 'instructional group', 'teaching level', 'lesson', 'standards'];
const TEMPLATE_REQUIRED_HEADERS = ['unit', 'week', 'lesson'];

export const normalizeHeader = (value = '') => String(value || '')
    .replace(/^\uFEFF/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

export const normalizeHeaders = (headers = []) => (Array.isArray(headers) ? headers : [])
    .map(normalizeHeader)
    .filter(Boolean);

const hasAllHeaders = (available, required) => required.every((header) => available.has(header));

export const detectCsvFormat = (headers = []) => {
    const available = new Set(normalizeHeaders(headers));
    if (available.size === 0) return null;

    if (hasAllHeaders(available, TEMPLATE_REQUIRED_HEADERS)) return 'template';
    if (hasAllHeaders(available, PACING_HEADERS)) return 'pacing';
    return null;
};

export const CSV_HEADER_FIELDS = {
    date: 'date',
    'instructional group': 'instructionalGroup',
    'teaching level': 'teachingLevel',
    lesson: 'lesson',
    standards: 'standards',
    unit: 'unit',
    week: 'week',
    skills: 'skills',
    objectives: 'objectives',
    'essential questions': 'essentialQuestions',
    resources: 'resources'
};

export const csvHeaderToField = (header) => CSV_HEADER_FIELDS[normalizeHeader(header)] || null;
