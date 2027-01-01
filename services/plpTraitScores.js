import { normalizeThemeCode, SCORE_SLOT_BY_ORDER } from './plpNoteScoreService.js';

// Where a record keeps its trait scores: one entry for each trait, or the
// numbered places of its theme on records from before that.

export const clampTraitScore = (value) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return null;
    const rounded = Math.round(parsed * 10) / 10;
    return Math.max(0, Math.min(5, rounded));
};

export const toPlainTraitScoreEntries = (entries) => {
    if (!entries) return {};
    if (entries instanceof Map) return Object.fromEntries(entries);
    if (typeof entries.toObject === 'function') return entries.toObject();
    return entries;
};

const buildThemeTraitList = (traits = []) => {
    const grouped = {};
    for (const trait of traits) {
        const key = String(trait.themeCode || '').trim().toLowerCase() || 'other';
        if (!grouped[key]) grouped[key] = [];
        grouped[key].push(trait);
    }
    for (const key of Object.keys(grouped)) {
        grouped[key].sort((a, b) => {
            const displayOrderDiff = Number(a.displayOrder || 0) - Number(b.displayOrder || 0);
            if (displayOrderDiff !== 0) return displayOrderDiff;
            return String(a.name || '').localeCompare(String(b.name || ''));
        });
    }
    return grouped;
};

export const buildRecordScoreFieldByTraitId = ({ record, activeTraits }) => {
    const byTheme = buildThemeTraitList(activeTraits);
    const themeTraits = byTheme[normalizeThemeCode(record?.theme)] || [];
    const map = new Map();
    themeTraits.forEach((trait, index) => {
        const scoreField = SCORE_SLOT_BY_ORDER[index] || null;
        if (!scoreField) return;
        map.set(String(trait._id), scoreField);
    });
    return map;
};

/** [name, score] for each trait that has a score on this record. `traits` need _id, name, themeCode and displayOrder. */
export const listTraitScores = ({ record, traits }) => {
    const stored = toPlainTraitScoreEntries(record.traitScoreEntries);
    const legacyFields = buildRecordScoreFieldByTraitId({ record, activeTraits: traits });
    return traits
        .map((trait) => [trait.name, clampTraitScore(stored?.[String(trait._id)]?.score)
            ?? clampTraitScore(record.scores?.[legacyFields.get(String(trait._id))])])
        .filter(([, score]) => score !== null);
};
