import assert from 'node:assert/strict';
import test from 'node:test';
import {
    createStandardAssignDraftStore,
    standardAssignDraftKey,
    sanitizeStandardAssignDraft,
    hasStandardAssignDraftContent,
    isFreshlySaved,
    STANDARD_ASSIGN_DRAFT_VERSION,
    STANDARD_ASSIGN_DRAFT_MAX_AGE_DAYS,
    STANDARD_ASSIGN_DRAFT_MAX_BYTES
} from './standardAssignDraft.js';

const createFakeStorage = ({ failWrites = false } = {}) => {
    const map = new Map();
    return {
        map,
        getItem: (key) => (map.has(key) ? map.get(key) : null),
        setItem: (key, value) => {
            if (failWrites) throw new Error('QuotaExceededError');
            map.set(key, String(value));
        },
        removeItem: (key) => {
            map.delete(key);
        }
    };
};

const baseFormData = () => ({
    title: 'Fractions exit ticket',
    standardId: 'std-1',
    classId: 'class-1',
    subjectId: 'subject-1',
    students: ['student-1', 'student-2'],
    instructions: 'Show your working.',
    importedQuestions: [],
    practiceConfig: {
        sessionType: 'practice',
        questionLimit: '10',
        availability: { startAt: '', endAt: '' }
    },
    assessmentConfig: { maxMarks: '100', passMarks: '50', resultsVisibility: 'immediate' }
});

test('draft key is versioned and scoped to the signed-in user', () => {
    assert.equal(
        standardAssignDraftKey('user-9', 'standard'),
        'classhope:standardAssignDraft:v1:user-9:standard'
    );
    assert.notEqual(
        standardAssignDraftKey('user-9', 'standard'),
        standardAssignDraftKey('user-9', 'grammar')
    );
    assert.match(standardAssignDraftKey(null), /:anon:/);
});

test('a saved draft round-trips through the store', () => {
    const storage = createFakeStorage();
    const store = createStandardAssignDraftStore({ storage, userId: 'user-1' });

    const result = store.write(baseFormData());
    assert.equal(result.ok, true);
    assert.equal(result.omittedImportedQuestions, false);

    const draft = store.read();
    assert.ok(draft);
    assert.equal(draft.v, STANDARD_ASSIGN_DRAFT_VERSION);
    assert.equal(draft.formData.title, 'Fractions exit ticket');
    assert.deepEqual(draft.formData.students, ['student-1', 'student-2']);
});

test('a draft older than the max age is discarded and removed', () => {
    const storage = createFakeStorage();
    const store = createStandardAssignDraftStore({ storage, userId: 'user-1' });
    const staleSavedAt = Date.now() - (STANDARD_ASSIGN_DRAFT_MAX_AGE_DAYS + 1) * 24 * 60 * 60 * 1000;
    storage.setItem(
        store.key,
        JSON.stringify({ v: STANDARD_ASSIGN_DRAFT_VERSION, savedAt: staleSavedAt, formData: baseFormData() })
    );

    assert.equal(store.read(), null);
    assert.equal(storage.getItem(store.key), null);
});

test('a draft from another version is discarded', () => {
    const storage = createFakeStorage();
    const store = createStandardAssignDraftStore({ storage, userId: 'user-1' });
    storage.setItem(
        store.key,
        JSON.stringify({ v: STANDARD_ASSIGN_DRAFT_VERSION + 1, savedAt: Date.now(), formData: baseFormData() })
    );

    assert.equal(store.read(), null);
});

test('an empty form is not treated as a resumable draft', () => {
    const storage = createFakeStorage();
    const store = createStandardAssignDraftStore({ storage, userId: 'user-1' });
    store.write({
        title: '',
        classId: '',
        subjectId: '',
        standardId: '',
        students: [],
        importedQuestions: [],
        practiceConfig: { grammarLevels: [] }
    });

    assert.equal(store.read(), null);
});

test('student names are never written to local storage', () => {
    const sanitized = sanitizeStandardAssignDraft({
        ...baseFormData(),
        students: [
            { _id: 'student-1', firstName: 'Amina', lastName: 'Saleh' },
            { id: 'student-2', firstName: 'Omar' },
            'student-1'
        ]
    });

    assert.deepEqual(sanitized.students, ['student-1', 'student-2']);
    assert.equal(JSON.stringify(sanitized).includes('Amina'), false);
    assert.equal(JSON.stringify(sanitized).includes('Omar'), false);
});

test('content detection ignores a fresh untouched form', () => {
    assert.equal(hasStandardAssignDraftContent(null), false);
    assert.equal(
        hasStandardAssignDraftContent({ title: '  ', classId: '', students: [], practiceConfig: { grammarLevels: [] } }),
        false
    );
    assert.equal(hasStandardAssignDraftContent({ title: 'Quiz' }), true);
    assert.equal(hasStandardAssignDraftContent({ classId: 'class-1' }), true);
});

test('oversized drafts keep the form and drop imported questions', () => {
    const storage = createFakeStorage();
    const store = createStandardAssignDraftStore({ storage, userId: 'user-1' });
    const formData = baseFormData();
    const filler = 'x'.repeat(STANDARD_ASSIGN_DRAFT_MAX_BYTES);
    formData.importedQuestions = [{ questionText: filler }];

    const result = store.write(formData);
    assert.equal(result.ok, true);
    assert.equal(result.omittedImportedQuestions, true);

    const draft = store.read();
    assert.deepEqual(draft.formData.importedQuestions, []);
    assert.equal(draft.formData.title, 'Fractions exit ticket');
    assert.equal(draft.omittedImportedQuestions, true);
});

test('oversized drafts without imported questions report too_large', () => {
    const storage = createFakeStorage();
    const store = createStandardAssignDraftStore({ storage, userId: 'user-1' });
    const formData = baseFormData();
    formData.instructions = 'y'.repeat(STANDARD_ASSIGN_DRAFT_MAX_BYTES);

    const result = store.write(formData);
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'too_large');
    assert.equal(storage.getItem(store.key), null);
});

test('freshness only covers the last few seconds', () => {
    assert.equal(isFreshlySaved(Date.now()), true);
    assert.equal(isFreshlySaved(Date.now() - 60 * 1000), false);
    assert.equal(isFreshlySaved(null), false);
    assert.equal(isFreshlySaved('not-a-time'), false);
});

test('writes fail soft when storage throws (private mode)', () => {
    const storage = createFakeStorage({ failWrites: true });
    const store = createStandardAssignDraftStore({ storage, userId: 'user-1' });

    const result = store.write(baseFormData());
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'unavailable');
    assert.equal(store.read(), null);
});