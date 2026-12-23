const MAX_TERMS = 6;
const SEARCH_FIELDS = ['firstName', 'lastName', 'studentId'];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** What a student picker shows. The full record is about ten times larger. */
export const STUDENT_PICKER_FIELDS = 'firstName lastName studentId currentClass';

/**
 * One condition per word, so "Test Student" and "Student Test" both find a
 * first name plus a last name. Every word has to match somewhere.
 */
export const studentSearchConditions = (search) => String(search ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, MAX_TERMS)
    .map((term) => ({
        $or: SEARCH_FIELDS.map((field) => ({ [field]: { $regex: escapeRegex(term), $options: 'i' } }))
    }));
