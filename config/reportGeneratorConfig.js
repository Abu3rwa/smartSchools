/**
 * Single source of truth for what the Report Generator can query and write.
 * The client mirrors this in
 * `client/src/pages/reports/AdvancedReportGenerator/reportGeneratorConfig.js`;
 * `tests/advancedReportConfig.test.js` fails when the two drift apart.
 */

export const REPORT_SOURCE_DEFINITIONS = [
    { key: 'grades', label: 'Academic Grades', defaultEnabled: true },
    { key: 'spelling', label: 'Spelling Practice', defaultEnabled: true },
    { key: 'liveLessons', label: 'Live Sessions', defaultEnabled: false },
    { key: 'classwork', label: 'Lesson Checks', defaultEnabled: true },
    { key: 'standards', label: 'Standards Mastery', defaultEnabled: false },
    { key: 'attendance', label: 'Attendance', defaultEnabled: true },
    { key: 'homework', label: 'Homework', defaultEnabled: true },
    { key: 'behavior', label: 'Behavior', defaultEnabled: false }
];

export const REPORT_SOURCE_KEYS = REPORT_SOURCE_DEFINITIONS.map((source) => source.key);

export const REPORT_SECTION_DEFINITIONS = [
    {
        key: 'overview',
        label: 'Overview',
        defaultMaxWords: 150,
        sources: null
    },
    {
        key: 'academic',
        label: 'Academic Progress',
        defaultMaxWords: 200,
        sources: ['grades', 'standards']
    },
    {
        key: 'spelling',
        label: 'Spelling',
        defaultMaxWords: 150,
        sources: ['spelling']
    },
    {
        key: 'participation',
        label: 'Participation',
        defaultMaxWords: 150,
        sources: ['liveLessons', 'attendance', 'classwork']
    },
    {
        key: 'homework',
        label: 'Homework',
        defaultMaxWords: 150,
        sources: ['homework']
    },
    {
        key: 'behavior',
        label: 'Behavior',
        defaultMaxWords: 150,
        sources: ['behavior']
    },
    {
        key: 'nextSteps',
        label: 'Next Steps',
        defaultMaxWords: 200,
        sources: null
    }
];

export const REPORT_SECTION_KEYS = REPORT_SECTION_DEFINITIONS.map((section) => section.key);

export const SECTION_MAX_WORDS = { min: 50, max: 500 };

const sectionByKey = new Map(
    REPORT_SECTION_DEFINITIONS.map((section) => [section.key, section])
);

export const isKnownSource = (key) => REPORT_SOURCE_KEYS.includes(key);

export const isKnownSection = (key) => sectionByKey.has(key);

export const defaultSections = () =>
    REPORT_SECTION_DEFINITIONS.map((section) => ({
        key: section.key,
        enabled: true,
        maxWords: section.defaultMaxWords
    }));

/**
 * Validates the two configuration lists a teacher sends. Returns an actionable
 * error code so the controller can name the offending value.
 */
export function validateReportConfig({ sources, sections, recipients } = {}) {
    if (sources !== undefined) {
        if (!Array.isArray(sources)) {
            return { ok: false, code: 'INVALID_SOURCES', message: 'sources must be a list of source keys.' };
        }
        const unknown = sources.filter((key) => !isKnownSource(key));
        if (unknown.length > 0) {
            return {
                ok: false,
                code: 'UNKNOWN_SOURCE',
                message: `Unknown data source: ${unknown.join(', ')}. Use one of: ${REPORT_SOURCE_KEYS.join(', ')}.`
            };
        }
    }

    if (sections !== undefined) {
        if (!Array.isArray(sections)) {
            return { ok: false, code: 'INVALID_SECTIONS', message: 'sections must be a list.' };
        }
        const seen = new Set();
        for (const section of sections) {
            const key = section?.key;
            if (!isKnownSection(key)) {
                return {
                    ok: false,
                    code: 'UNKNOWN_SECTION',
                    message: `Unknown report section: ${key}. Use one of: ${REPORT_SECTION_KEYS.join(', ')}.`
                };
            }
            if (seen.has(key)) {
                return { ok: false, code: 'DUPLICATE_SECTION', message: `Section "${key}" is listed twice.` };
            }
            seen.add(key);
            if (section.enabled !== undefined && typeof section.enabled !== 'boolean') {
                return {
                    ok: false,
                    code: 'INVALID_SECTION_ENABLED',
                    message: `Section "${key}" must have enabled set to true or false.`
                };
            }
            if (section.maxWords !== undefined) {
                const maxWords = Number(section.maxWords);
                if (!Number.isInteger(maxWords) || maxWords < SECTION_MAX_WORDS.min || maxWords > SECTION_MAX_WORDS.max) {
                    return {
                        ok: false,
                        code: 'INVALID_SECTION_WORDS',
                        message: `Section "${key}" must limit between ${SECTION_MAX_WORDS.min} and ${SECTION_MAX_WORDS.max} words.`
                    };
                }
            }
        }
    }

    if (recipients !== undefined) {
        if (!recipients || typeof recipients !== 'object' || Array.isArray(recipients)) {
            return { ok: false, code: 'INVALID_RECIPIENTS', message: 'recipients must be an object of true/false flags.' };
        }
        const notBoolean = Object.entries(recipients).filter(([, value]) => typeof value !== 'boolean');
        if (notBoolean.length > 0) {
            return {
                ok: false,
                code: 'INVALID_RECIPIENTS',
                message: 'Recipient flags must be true or false: ' + notBoolean.map(([key]) => key).join(', ') + '.'
            };
        }
    }

    return { ok: true };
}

/**
 * The sections that will actually be written. A section is dropped when every
 * source it relies on is either not selected or returned no data. Overview and
 * Next Steps read across the whole report, so they survive as long as any
 * evidence exists.
 */
export function planSections({ requestedSections, enabledSources = [], results = {} }) {
    const selected = new Set(enabledSources);
    const sourceHasData = (key) => results[key]?.status === 'ok';
    const list = Array.isArray(requestedSections) && requestedSections.length > 0
        ? requestedSections
        : defaultSections();

    const kept = [];
    const dropped = [];

    for (const section of list) {
        if (section?.enabled === false) continue;
        const definition = sectionByKey.get(section?.key);
        if (!definition) continue;

        const requiredSources = definition.sources;
        const hasAnyEvidence = requiredSources === null
            ? enabledSources.some(sourceHasData)
            : requiredSources.some((source) => selected.has(source) && sourceHasData(source));

        const planned = {
            key: definition.key,
            label: definition.label,
            maxWords: Number(section.maxWords) || definition.defaultMaxWords
        };

        if (hasAnyEvidence) kept.push(planned);
        else dropped.push(planned);
    }

    return { sections: kept, dropped };
}

/**
 * Deterministic prompt block for the planned sections. When sections are
 * supplied the fixed six-part structure is replaced by this, so the saved
 * configuration decides the document shape.
 */
export function buildSectionsPromptContext({ sections = [], dropped = [], results = {} } = {}) {
    if (sections.length === 0 && dropped.length === 0) return '';

    const lines = ['Write the report using exactly these sections, in this order:'];
    for (const section of sections) {
        lines.push(`- ${section.label} (${section.key}): max ${section.maxWords} words.`);
    }

    const emptySources = Object.entries(results)
        .filter(([, result]) => result && result.status !== 'ok')
        .map(([key]) => key);
    if (emptySources.length > 0) {
        lines.push(
            `No evidence was available for: ${emptySources.join(', ')}. ` +
            'Do not mention those subjects, do not imply they were checked, and do not invent results for them.'
        );
    }

    if (dropped.length > 0) {
        lines.push(
            `Do not include sections for: ${dropped.map((section) => section.label).join(', ')}.`
        );
    }

    lines.push('Do not add any other section.');
    return lines.join('\n');
}
