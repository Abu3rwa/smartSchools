// One place for what a note's kind means: who can read it and whether it can
// add points. The words on the Write page follow the same rules.

export const PROBLEM_NOTE_TYPE = 'incident';
export const FAMILY_NOTE_TYPES = Object.freeze(['observation', 'positive_example', 'reflection']);
export const NOTE_VISIBILITIES = Object.freeze(['staff', 'family']);

export const noteAddsPoints = (type) => type !== PROBLEM_NOTE_TYPE;

/** A problem is always for staff; good news is shared unless the teacher says no. */
export const noteVisibility = ({ type, requested }) => {
    if (type === PROBLEM_NOTE_TYPE) return 'staff';
    if (NOTE_VISIBILITIES.includes(requested)) return requested;
    return type === 'positive_example' ? 'family' : 'staff';
};

/**
 * The notes a student or a parent may read. A note saved before this choice
 * existed has no visibility and keeps the rule it was written under: every
 * kind except a problem.
 */
export const familyNoteFilter = () => ({
    type: { $in: [...FAMILY_NOTE_TYPES] },
    visibility: { $ne: 'staff' },
});

export const isFamilyNote = (note = {}) => FAMILY_NOTE_TYPES.includes(note.type) && note.visibility !== 'staff';
