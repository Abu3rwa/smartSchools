import { normalizeStandardCode } from '../services/curriculumLoop/csvImport/curriculumCsvStandardMatcher.js';

// A builder or a legacy CSV often writes the standard as prose in the speaker
// notes, e.g. "Standard: ELA.5.L.1.C". Read those codes back so a lesson can be
// tagged without a dedicated column.
const STANDARD_LINE = /^\s*standard\s*[:：]\s*(.+?)\s*$/i;

export const parseStandardCodesFromNotes = (text = '') => {
    const notes = String(text || '');
    if (!notes.trim()) return [];

    const codes = [];
    const seen = new Set();
    for (const line of notes.split(/\r?\n/)) {
        const match = line.match(STANDARD_LINE);
        if (!match) continue;
        const code = normalizeStandardCode(match[1].replace(/[,;]+\s*$/, ''));
        if (!code || seen.has(code)) continue;
        seen.add(code);
        codes.push(code);
    }
    return codes;
};

export default parseStandardCodesFromNotes;
