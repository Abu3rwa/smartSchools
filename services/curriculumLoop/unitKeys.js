import crypto from 'node:crypto';

const defaultGenerateKey = () => crypto.randomUUID();

const assignUniqueKey = ({ incomingKey, usedKeys, generateKey }) => {
    const trimmed = typeof incomingKey === 'string' ? incomingKey.trim() : '';
    if (trimmed && !usedKeys.has(trimmed)) {
        usedKeys.add(trimmed);
        return trimmed;
    }

    let nextKey = generateKey();
    while (usedKeys.has(nextKey)) {
        nextKey = generateKey();
    }
    usedKeys.add(nextKey);
    return nextKey;
};

// Keys must survive every save, new version and year clone, so callers pass the
// stored keys back in and only missing or duplicate ones are replaced.
export const ensureSectionKeys = (sections = [], { generateKey = defaultGenerateKey } = {}) => {
    const usedSectionKeys = new Set();
    const usedItemKeys = new Set();
    const usedLessonKeys = new Set();

    return (Array.isArray(sections) ? sections : []).map((section) => ({
        ...section,
        unitKey: assignUniqueKey({ incomingKey: section?.unitKey, usedKeys: usedSectionKeys, generateKey }),
        items: (Array.isArray(section?.items) ? section.items : []).map((item) => ({
            ...item,
            itemKey: assignUniqueKey({ incomingKey: item?.itemKey, usedKeys: usedItemKeys, generateKey }),
            plannedLessons: (Array.isArray(item?.plannedLessons) ? item.plannedLessons : []).map((lesson) => ({
                ...lesson,
                lessonKey: assignUniqueKey({ incomingKey: lesson?.lessonKey, usedKeys: usedLessonKeys, generateKey })
            }))
        }))
    }));
};
