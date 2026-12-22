const OBJECT_ID = /^[a-fA-F0-9]{24}$/;

const toId = (value) => {
    const text = String(value ?? '').trim();
    return OBJECT_ID.test(text) ? text : '';
};

/**
 * Student ids travel through the URL as a comma-separated list. Anything that
 * is not an object id is dropped, and duplicates collapse to one entry.
 */
export const parseStudentIds = (value) => {
    const list = Array.isArray(value) ? value : String(value ?? '').split(',');
    const seen = new Set();
    const ids = [];
    for (const item of list) {
        const id = toId(item);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        ids.push(id);
    }
    return ids;
};

const SESSION_MODES = ['practice', 'assessment'];
const ROUND_DECISIONS = ['individual', 'small_group', 'whole_class'];

const PORTAL_PATH = /^\/portal(\/[\w\-/]*)?(\?[\w\-=&%.:+]*)?$/;

/** Where to go back to after saving; only pages of this portal are accepted. */
const readReturnTo = (get) => {
    const path = String(get('returnTo') || '');
    return PORTAL_PATH.test(path) ? path : '';
};

/**
 * The support round to open once the practice or lesson is really saved. Until
 * then nothing exists, so leaving the form never looks like help was given.
 */
const readPlannedRound = (get) => {
    const round = {
        classId: toId(get('classId')),
        subjectId: toId(get('subjectId')),
        standardId: toId(get('standardId')),
        unitKey: String(get('unitKey') || '').trim().slice(0, 64),
        decision: get('roundDecision'),
        studentIds: parseStudentIds(get('studentIds'))
    };
    const complete = round.classId && round.subjectId && round.standardId && round.unitKey
        && ROUND_DECISIONS.includes(round.decision) && round.studentIds.length > 0;
    return complete ? round : null;
};

const roundQuery = ({ cycleId, decision, returnTo }) => ({
    ...(cycleId ? { reteachCycleId: String(cycleId) } : { roundDecision: String(decision || '') }),
    ...(returnTo ? { returnTo } : {})
});

/**
 * Reads the reteach hand-off from the standards assign page URL. The page
 * opens its existing create-assignment modal with these values when a cycle
 * and standard are present.
 */
export const readReteachAssignParams = (searchParams) => {
    const get = (key) => (searchParams?.get ? searchParams.get(key) : '');
    const cycleId = toId(get('reteachCycleId'));
    const standardId = toId(get('standardId'));
    const classId = toId(get('classId'));
    const subjectId = toId(get('subjectId'));
    const studentIds = parseStudentIds(get('studentIds'));
    const mode = SESSION_MODES.includes(get('mode')) ? get('mode') : 'practice';
    const actionType = get('reteachAction') === 'recheck' ? 'recheck' : 'practice';
    const plannedRound = cycleId ? null : readPlannedRound(get);

    return {
        active: Boolean((cycleId || plannedRound) && standardId),
        cycleId,
        plannedRound,
        returnTo: readReturnTo(get),
        actionType,
        formData: {
            classId,
            subjectId,
            standardId,
            students: studentIds,
            practiceConfig: {
                sessionType: mode === 'assessment' ? 'assessment' : 'practice'
            }
        }
    };
};

/**
 * Reads the reteach hand-off from the lesson plans page URL. The lesson modal
 * opens prefilled with the unit link and the standard being retaught.
 */
export const readReteachLessonParams = (searchParams) => {
    const get = (key) => (searchParams?.get ? searchParams.get(key) : '');
    const cycleId = toId(get('reteachCycleId'));
    const standardId = toId(get('standardId'));
    const classId = toId(get('classId'));
    const subjectId = toId(get('subjectId'));
    const unitKey = String(get('unitKey') || '').trim().slice(0, 64);
    const title = String(get('title') || '').trim().slice(0, 200);

    const formData = {
        classId,
        subjectId,
        title
    };
    if (standardId) formData.standardIds = [standardId];
    if (unitKey) formData.curriculumLink = { unitKey, itemKey: null, lessonKey: null };
    const plannedRound = cycleId ? null : readPlannedRound(get);

    return {
        active: Boolean((cycleId || plannedRound) && standardId && classId && subjectId),
        cycleId,
        plannedRound,
        returnTo: readReturnTo(get),
        formData
    };
};

export const buildReteachAssignQuery = ({
    cycleId,
    actionType,
    classId,
    subjectId,
    standardId,
    studentIds,
    mode,
    unitKey,
    decision,
    returnTo
}) => {
    const query = {
        ...roundQuery({ cycleId, decision, returnTo }),
        reteachAction: actionType === 'recheck' ? 'recheck' : 'practice',
        classId: String(classId || ''),
        subjectId: String(subjectId || ''),
        standardId: String(standardId || ''),
        mode: mode === 'assessment' ? 'assessment' : 'practice'
    };
    if (unitKey) query.unitKey = String(unitKey);
    const ids = parseStudentIds(studentIds);
    if (ids.length > 0) query.studentIds = ids.join(',');
    return query;
};

export const buildReteachLessonQuery = ({
    cycleId,
    classId,
    subjectId,
    standardId,
    unitKey,
    title,
    decision,
    studentIds,
    returnTo
}) => ({
    ...roundQuery({ cycleId, decision, returnTo }),
    studentIds: parseStudentIds(studentIds).join(','),
    classId: String(classId || ''),
    subjectId: String(subjectId || ''),
    standardId: String(standardId || ''),
    unitKey: String(unitKey || ''),
    title: String(title || '').slice(0, 200)
});
