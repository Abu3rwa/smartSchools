export const STANDARD_ASSIGN_DRAFT_VERSION = 1;
export const STANDARD_ASSIGN_DRAFT_MAX_AGE_DAYS = 7;
export const STANDARD_ASSIGN_DRAFT_MAX_BYTES = 250_000;

const DRAFT_PREFIX = 'classhope:standardAssignDraft:v1';
const MAX_AGE_MS = STANDARD_ASSIGN_DRAFT_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;

export const standardAssignDraftKey = (userId, scope = 'standard') =>
    `${DRAFT_PREFIX}:${userId || 'anon'}:${scope}`;

const isExpired = (savedAt, now) => {
    const timestamp = Number(savedAt);
    if (!Number.isFinite(timestamp) || timestamp <= 0) return true;
    return now - timestamp > MAX_AGE_MS;
};

// Time-dependent like formatRelativeTime, so the freshness check lives here
// instead of calling Date.now() directly during render.
export const isFreshlySaved = (savedAt, windowMs = 15 * 1000) => {
    const timestamp = Number(savedAt);
    if (!Number.isFinite(timestamp) || timestamp <= 0) return false;
    return Date.now() - timestamp < windowMs;
};

const parseJson = (raw) => {
    if (!raw) return null;
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
};

const byteLength = (value) => {
    if (typeof TextEncoder === 'undefined') return String(value).length;
    return new TextEncoder().encode(String(value)).length;
};

const readItem = (storage, key) => {
    try {
        return storage.getItem(key);
    } catch {
        return null;
    }
};

const writeItem = (storage, key, value) => {
    try {
        storage.setItem(key, value);
        return true;
    } catch {
        return false;
    }
};

const removeItem = (storage, key) => {
    try {
        storage.removeItem(key);
    } catch {
        // storage already unavailable
    }
};

const studentIdOf = (student) => {
    if (!student) return '';
    if (typeof student === 'string') return student;
    return String(student._id || student.id || '');
};

// Drafts keep student ids only. Names never leave the database for local storage.
export const sanitizeStandardAssignDraft = (formData = {}) => ({
    ...formData,
    students: Array.isArray(formData.students)
        ? Array.from(new Set(formData.students.map(studentIdOf).filter(Boolean)))
        : [],
    practiceConfig: {
        ...(formData.practiceConfig || {}),
        availability: { ...(formData.practiceConfig?.availability || {}) }
    },
    assessmentConfig: { ...(formData.assessmentConfig || {}) }
});

export const hasStandardAssignDraftContent = (formData) => {
    if (!formData) return false;
    if (String(formData.title || '').trim()) return true;
    if (String(formData.instructions || '').trim()) return true;
    if (formData.classId || formData.subjectId || formData.standardId) return true;
    if (Array.isArray(formData.students) && formData.students.length > 0) return true;
    if (Array.isArray(formData.importedQuestions) && formData.importedQuestions.length > 0) return true;
    const grammarLevels = formData.practiceConfig?.grammarLevels;
    return Array.isArray(grammarLevels) && grammarLevels.length > 0;
};

export const createStandardAssignDraftStore = ({ storage, userId, scope = 'standard' }) => {
    const key = standardAssignDraftKey(userId, scope);
    const now = () => Date.now();

    const read = () => {
        if (!storage) return null;
        const raw = readItem(storage, key);
        if (!raw) return null;
        if (byteLength(raw) > STANDARD_ASSIGN_DRAFT_MAX_BYTES) {
            removeItem(storage, key);
            return null;
        }
        const draft = parseJson(raw);
        if (!draft || draft.v !== STANDARD_ASSIGN_DRAFT_VERSION || isExpired(draft.savedAt, now())) {
            removeItem(storage, key);
            return null;
        }
        if (!draft.formData || !hasStandardAssignDraftContent(draft.formData)) return null;
        return draft;
    };

    const write = (formData) => {
        if (!storage) return { ok: false, reason: 'unavailable' };
        const sanitized = sanitizeStandardAssignDraft(formData);
        const base = {
            v: STANDARD_ASSIGN_DRAFT_VERSION,
            savedAt: now(),
            formData: sanitized,
            omittedImportedQuestions: false
        };

        let serialized;
        try {
            serialized = JSON.stringify(base);
        } catch {
            return { ok: false, reason: 'unserializable' };
        }

        if (byteLength(serialized) > STANDARD_ASSIGN_DRAFT_MAX_BYTES) {
            if (!Array.isArray(sanitized.importedQuestions) || sanitized.importedQuestions.length === 0) {
                return { ok: false, reason: 'too_large' };
            }
            const trimmed = {
                ...base,
                formData: { ...sanitized, importedQuestions: [] },
                omittedImportedQuestions: true
            };
            try {
                serialized = JSON.stringify(trimmed);
            } catch {
                return { ok: false, reason: 'unserializable' };
            }
            if (byteLength(serialized) > STANDARD_ASSIGN_DRAFT_MAX_BYTES) {
                return { ok: false, reason: 'too_large' };
            }
            if (!writeItem(storage, key, serialized)) {
                return { ok: false, reason: 'unavailable' };
            }
            return { ok: true, omittedImportedQuestions: true, savedAt: trimmed.savedAt };
        }

        if (!writeItem(storage, key, serialized)) {
            return { ok: false, reason: 'unavailable' };
        }
        return { ok: true, omittedImportedQuestions: false, savedAt: base.savedAt };
    };

    const remove = () => {
        if (!storage) return;
        removeItem(storage, key);
    };

    return { read, write, remove, key };
};