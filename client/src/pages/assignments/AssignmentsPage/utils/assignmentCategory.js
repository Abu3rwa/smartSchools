export const normalizeCategoryKey = (value) =>
    String(value ?? '')
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, '_');

/**
 * The in-app quiz records under the gradebook category mapped on its assignment
 * type. A draft saved before the mapping existed keeps its own stored category,
 * so that value wins when present.
 */
export const resolveInAppCategory = ({ typeCategory = '', storedCategory = '', categories = [] } = {}) => {
    const key = normalizeCategoryKey(storedCategory || typeCategory);
    // An un-mapped type keeps the legacy behavior: the server records the quiz
    // under the school default. Only a declared key that no longer exists is
    // a real configuration error.
    if (!key) return { key: '', label: '', labelAr: '', isActive: false, declared: false };

    const match = (categories || []).find(
        (category) => normalizeCategoryKey(category?.key) === key
    );
    return {
        key,
        label: match?.label || '',
        labelAr: match?.labelAr || match?.label || '',
        isActive: Boolean(match),
        declared: true
    };
};
