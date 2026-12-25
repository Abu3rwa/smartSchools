/** The words for a grade's type and category, shared by the grade pages. */
export const formatDisplayText = (value, fallback = 'Other') => {
    const normalized = String(value || '').replace(/_/g, ' ').trim();
    if (!normalized) return fallback;
    return normalized.replace(/\b\w/g, (character) => character.toUpperCase());
};

const keyOf = (value) => String(value || '').trim().toLowerCase();

export const gradeTypeLabel = (t, value) => {
    const key = keyOf(value);
    if (!key) return t('studentGrades:common.notAvailable');
    return t(`studentGrades:types.${key}`, {
        defaultValue: formatDisplayText(key, t('studentGrades:common.notAvailable'))
    });
};

export const gradeCategoryLabel = (t, value) => {
    const key = keyOf(value);
    return t(`studentGrades:categories.${key}`, {
        defaultValue: formatDisplayText(key, t('studentGrades:categories.other'))
    });
};
