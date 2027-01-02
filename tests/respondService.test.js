import test from 'node:test';
import assert from 'node:assert/strict';

import { createRespondService } from '../services/curriculumLoop/respondService.js';
import { createReteachCycleService } from '../services/curriculumLoop/reteachCycleService.js';

const SCOPE = { classId: 'c1', subjectId: 'sub1', academicYear: '2026-2027', unitKey: 'u1', standardId: 'std1' };
const req = { schoolId: 'school1', user: { _id: 'user1', role: 'teacher' } };
const NOW = new Date('2026-12-22T08:00:00.000Z');

const question = (text) => ({
    questionText: text,
    questionType: 'multiple_choice',
    options: [{ label: 'A', text: 'one' }, { label: 'B', text: 'two' }],
    correctAnswer: 'A'
});

const chain = (value) => {
    const query = { select: () => query, sort: () => query, limit: () => query, lean: async () => value, then: (ok, fail) => Promise.resolve(value).then(ok, fail) };
    return query;
};

const harness = ({ failPractice = false, failLesson = false, failCheck = false, cap = false, started = [], finished = started, assignments = [], sessions = [], ready = null, practised = [], handedIn = [] } = {}) => {
    const roundDocs = [];
    const items = [];
    const notices = [];
    const removed = [];

    const rowMatches = (doc, filter) => String(doc.status) !== filter.status?.$ne && ['_id', 'sendKey', 'status', 'standard']
        .every((key) => filter[key] === undefined || filter[key].$ne || String(doc[key]) === String(filter[key]));
    const ReteachCycle = {
        create: async (data) => {
            if (data.sendKey && roundDocs.some((doc) => doc.sendKey === data.sendKey)) {
                throw Object.assign(new Error('duplicate'), { code: 11000 });
            }
            const doc = { _id: `round${roundDocs.length + 1}`, createdAt: NOW, sendResult: null, ...data, save: async () => doc };
            roundDocs.push(doc);
            return doc;
        },
        find: (filter) => chain(roundDocs.filter((doc) => rowMatches(doc, filter))),
        findOne: (filter) => chain(roundDocs.find((doc) => rowMatches(doc, filter)) || null),
        updateOne: async (filter, update) => {
            const doc = roundDocs.find((row) => rowMatches(row, filter));
            if (update.$push) doc.actions.push(update.$push.actions);
            Object.assign(doc, update.$set || {});
            return { modifiedCount: 1 };
        }
    };
    const StandardAssignment = {
        find: (filter) => chain(filter.sendKey
            ? items.filter((item) => item.isActive && item.sendKey && item.practiceConfig.sessionType === 'assessment')
            : assignments),
        findOne: ({ _id, sendKey }) => chain(items.find((item) => (
            sendKey ? item.sendKey === sendKey : item._id === _id && item.isActive
        )) || null),
        updateOne: async ({ _id }, update) => {
            const item = items.find((row) => row._id === _id);
            Object.assign(item, update.$set);
            Object.keys(update.$unset).forEach((key) => { delete item[key]; });
        },
        exists: async ({ _id }) => items.some((item) => item._id === _id && item.isActive),
        updateMany: async ({ _id }, update) => {
            for (const item of items.filter((row) => _id.$in.includes(row._id))) {
                Object.assign(item, update.$set || {});
                item.students.push(...(update.$addToSet?.students.$each || []));
            }
        }
    };
    const lessons = [];
    const lessonSessions = [];
    const models = {
        LiveLesson: {
            create: async (data) => {
                if (failLesson) throw new Error('could not save');
                const lesson = { _id: `lesson${lessons.length + 1}`, ...data };
                lessons.push(lesson);
                return lesson;
            },
            find: ({ _id }) => chain(lessons.filter((lesson) => _id.$in.includes(lesson._id))),
            deleteOne: async ({ _id }) => { lessons.splice(lessons.findIndex((lesson) => lesson._id === _id), 1); }
        },
        LiveSession: { exists: async ({ lessonId }) => lessonSessions.includes(lessonId) },
        ReteachCycle,
        StandardAssignment,
        PracticeSession: { find: () => chain(sessions), distinct: async (field, { status }) => (status === 'completed' ? finished : started) },
        StandardQuestionPool: {
            findOne: () => chain({ questions: practised }),
            find: ({ assignment }) => chain(items.filter((item) => assignment.$in.includes(item._id)).map((item) => ({ questions: item.importedQuestions }))),
            exists: async ({ assignment }) => items.some((item) => item._id === assignment && item.hasQuestions)
        },
        StandardsGradebookEntry: { distinct: async () => [], find: () => chain(handedIn) },
        Notification: { deleteMany: async (filter) => { removed.push(filter); } },
        Student: { find: ({ _id }) => chain(_id.$in.filter((id) => id !== 'left').map((id) => ({ _id: id, user: id === 's3' ? null : `u-${id}` }))) }
    };
    const loadUnit = async () => ({
        map: { academicYear: '2026-2027' },
        unit: { unitKey: 'u1', items: [{ standards: [{ standardId: 'std1', code: 'X.1', title: 'Skill' }] }] }
    });
    const rounds = createReteachCycleService({
        models,
        loadUnit,
        assertAccess: async () => {},
        now: () => NOW,
        policyLoader: async () => ({}),
        progressLoader: async () => ({}),
        resultsLoader: async () => ({
            students: ['s1', 's2', 's3', 's4'].map((id) => ({ id, name: id })),
            cells: [],
            standardSummaries: [{ standardId: 'std1', met: 1, notYet: 3, notYetStudentIds: ['s1', 's2', 's3'], decision: 'small_group' }]
        })
    });
    const service = createRespondService({
        models,
        rounds,
        loadUnit,
        assertAccess: async () => {},
        now: () => NOW,
        runInBackground: (task) => task(),
        buildTitle: ({ sessionType }) => `Skill (${sessionType})`,
        createAssignment: async (payload) => {
            const isCheck = payload.practiceConfig.sessionType === 'assessment';
            if (payload.sendKey && items.some((item) => item.sendKey === payload.sendKey)) {
                throw Object.assign(new Error('duplicate'), { code: 11000 });
            }
            if (isCheck ? failCheck : failPractice) {
                if (payload.sendKey) items.push({ ...payload, _id: 'half', class: 'c1', subject: 'sub1', createdAt: NOW, isActive: true });
                throw new Error('could not save');
            }
            const item = {
                ...payload, class: 'c1', subject: 'sub1', createdAt: NOW, hasQuestions: true, _id: `item${items.length + 1}`, students: [...payload.students], isActive: true, save: async () => {}
            };
            items.push(item);
            return { assignment: item };
        },
        materials: {
            listStudentsAtLimit: async ({ studentIds }) => (Array.isArray(cap) ? cap : cap ? studentIds : []),
            loadStandardContext: async () => ({ standard: { _id: 'std1', name: 'Skill', code: 'X.1.A' }, classDoc: { grade: 5 }, subjectName: 'English' }),
            resolvePackTeacher: async () => 't1',
            loadMissedTexts: async () => new Set(),
            loadReusableQuestions: ready || (async () => [question('Ready one')])
        },
        notifications: { sendStudentAssignmentPostedNotification: async (notice) => { notices.push(notice); } }
    });
    return { service, rounds, roundDocs, items, notices, removed, lessons, lessonSessions };
};

const body = (overrides = {}) => ({
    sendKey: 'key-1',
    studentIds: ['s1', 's2'],
    practice: [question('One'), question('Two')],
    check: [question('Three')],
    sessionType: 'classwork',
    decision: 'small_group',
    ...overrides
});

test('Send creates the practice, the quick check and one started round', async () => {
    const { service, roundDocs, items, notices } = harness();

    const result = await service.send({ req, ...SCOPE, body: body() });

    assert.deepEqual(result, {
        roundId: 'round1', studentCount: 2, practiceCount: 2, checkAsked: true, checkSent: true, checkCount: 1
    });
    assert.deepEqual(roundDocs[0].actions.map((action) => action.type), ['practice', 'recheck']);
    const [practice, check] = items;
    assert.equal(practice.questionWorkflow.status, 'published', 'students can open it straight away');
    assert.equal(practice.notifyParents, false);
    assert.deepEqual(check.supportLink, { reteachCycle: 'round1', unlockAfter: practice._id });
    assert.deepEqual(notices.map((notice) => notice.studentId), ['s1', 's2']);
});

test('the quick check is optional', async () => {
    const { service, items } = harness();
    const result = await service.send({ req, ...SCOPE, body: body({ check: [] }) });
    assert.equal(result.checkAsked, false);
    assert.equal(items.length, 1);
});

test('pressing Send twice sends once', async () => {
    const { service, items, roundDocs } = harness();
    const first = await service.send({ req, ...SCOPE, body: body() });
    const second = await service.send({ req, ...SCOPE, body: body() });
    assert.deepEqual(second, first);
    assert.equal(items.length, 2);
    assert.equal(roundDocs.length, 1);
});

test('two Sends at the same moment never create a second practice', async () => {
    const { service, items } = harness();
    const outcomes = await Promise.allSettled([
        service.send({ req, ...SCOPE, body: body({ check: [] }) }),
        service.send({ req, ...SCOPE, body: body({ check: [] }) })
    ]);
    assert.equal(items.length, 1);
    const refused = outcomes.filter((outcome) => outcome.status === 'rejected');
    assert.ok(refused.every((outcome) => outcome.reason.code === 'RESPOND_IN_PROGRESS'));
});

test('a failed Send leaves no running round and can be tried again', async () => {
    const failing = harness({ failPractice: true });
    await assert.rejects(failing.service.send({ req, ...SCOPE, body: body() }), /could not save/);
    assert.equal(failing.roundDocs[0].status, 'undone');
    assert.equal(failing.roundDocs[0].sendKey, undefined);
    assert.equal(failing.notices.length, 0);
});

test('a quick check that fails is reported, and the practice stays', async () => {
    const { service, roundDocs, notices } = harness({ failCheck: true });
    const result = await service.send({ req, ...SCOPE, body: body() });
    assert.equal(result.checkAsked, true);
    assert.equal(result.checkSent, false);
    assert.deepEqual(roundDocs[0].actions.map((action) => action.type), ['practice']);
    assert.equal(notices.length, 2);
});

test('nothing is sent when the re-check limit is reached or there are no questions', async () => {
    const limited = harness({ cap: true });
    await assert.rejects(limited.service.send({ req, ...SCOPE, body: body() }), { code: 'REASSESSMENT_CAP_REACHED' });
    await assert.rejects(limited.service.send({ req, ...SCOPE, body: body({ practice: [] }) }), { code: 'RESPOND_NO_QUESTIONS' });
    assert.equal(limited.roundDocs.length, 0);
});

test('filler, codes and a check that repeats the practice are never sent', async () => {
    const { service, roundDocs, items } = harness();
    const refuse = (overrides, code) => assert.rejects(
        service.send({ req, ...SCOPE, body: body(overrides) }),
        (error) => error.code === code || error.details?.code === code
    );

    await refuse({ practice: [question('Which option best matches the key idea in Conjunctions?')] }, 'RESPOND_WEAK_QUESTION');
    await refuse({ check: [question('Which sentence shows X.1.A?')] }, 'RESPOND_WEAK_QUESTION');
    await refuse({ check: [question('Read the following sentences carefully.')] }, 'RESPOND_WEAK_QUESTION');
    await refuse({ check: [question('  one ')] }, 'RESPOND_REPEATED_QUESTION');
    assert.equal(items.length, 0);
    assert.equal(roundDocs.length, 0);
});

test('a quick check added later cannot repeat the practice, and is not offered its questions', async () => {
    let asked = null;
    const { service, items } = harness({
        practised: [question('One'), question('Two')],
        ready: async (payload) => { asked = payload; return []; }
    });
    await service.send({ req, ...SCOPE, body: body({ check: [] }) });

    await assert.rejects(service.addQuickCheck({ req, id: 'round1', questions: [question('Two')] }), /repeats a question/);
    assert.equal(items.length, 1);

    await service.getPreview({ req, ...SCOPE, studentIds: ['s1'], roundId: 'round1' });
    assert.deepEqual([...asked.missedTexts], ['one', 'two']);
    assert.equal(asked.standardCode, 'X.1.A');
});

test('Undo hides everything, removes the notices and gives students back to their earlier round', async () => {
    const { service, rounds, roundDocs, items, removed } = harness();
    await rounds.createCycle({ req, ...SCOPE, decision: 'small_group', studentIds: ['s1', 's3'] });
    const { roundId } = await service.send({ req, ...SCOPE, body: body() });
    assert.deepEqual(roundDocs[0].students, ['s3']);

    const result = await service.withdraw({ req, id: roundId });

    assert.deepEqual(result, { undone: true, startedCount: 0 });
    assert.ok(items.every((item) => item.isActive === false));
    assert.equal(removed.length, 1);
    assert.equal(roundDocs[1].status, 'undone');
    assert.deepEqual(roundDocs[1].actions, [], 'the undone check does not use up the limit');
    assert.deepEqual([...roundDocs[0].students].sort(), ['s1', 's3']);
    assert.equal(roundDocs[0].status, 'open');
});

test('once a student has finished, Undo asks first and then closes it for the others only', async () => {
    const { service, items, roundDocs } = harness({ started: ['s1'] });
    const { roundId } = await service.send({ req, ...SCOPE, body: body() });

    assert.deepEqual(
        await service.withdraw({ req, id: roundId }),
        { undone: false, startedCount: 1, othersCount: 1 }
    );
    assert.ok(items.every((item) => item.isActive));

    const result = await service.withdraw({ req, id: roundId, closeForOthers: true });
    assert.deepEqual(result, { undone: false, startedCount: 1, closedCount: 1 });
    assert.deepEqual(items[0].students, ['s1']);
    assert.deepEqual(roundDocs[0].students, ['s1']);
});

test('Undo also closes a half-finished practice, after asking', async () => {
    const { service, items, roundDocs, removed } = harness({ started: ['s1', 's2'], finished: ['s2'] });
    const { roundId } = await service.send({ req, ...SCOPE, body: body() });
    assert.deepEqual(await service.withdraw({ req, id: roundId }), { undone: false, startedCount: 2, othersCount: 1 });

    const result = await service.withdraw({ req, id: roundId, closeForOthers: true });

    assert.deepEqual(result, { undone: false, startedCount: 2, closedCount: 1 });
    assert.deepEqual(items.map((item) => [item.isActive, item.students]), [[true, ['s2']], [true, ['s2']]]);
    assert.deepEqual(roundDocs[0].students, ['s2']);
    assert.deepEqual(removed[0].student.$nin, ['s2']);
});

test('when nobody finished, closing hides the practice and ends the round', async () => {
    const { service, items, roundDocs } = harness({ started: ['s1'], finished: [] });
    const { roundId } = await service.send({ req, ...SCOPE, body: body() });
    assert.equal((await service.withdraw({ req, id: roundId })).undone, false);
    assert.ok(items.every((item) => item.isActive), 'nothing closes before the teacher says so');

    assert.deepEqual(await service.withdraw({ req, id: roundId, closeForOthers: true }), { undone: true, startedCount: 1 });
    assert.ok(items.every((item) => !item.isActive));
    assert.equal(roundDocs[0].status, 'undone');
});

test('students added later get the practice and a notice', async () => {
    const { service, items, notices } = harness();
    const { roundId } = await service.send({ req, ...SCOPE, body: body({ check: [] }) });
    const result = await service.addStudents({ req, id: roundId, studentIds: ['s2', 's3'] });
    assert.equal(result.addedCount, 1);
    assert.deepEqual(items[0].students, ['s1', 's2', 's3']);
    assert.equal(notices.at(-1).studentId, 's3');
});

test('the preview shows ready questions, open practice and missing accounts', async () => {
    const sentAt = new Date('2026-12-20T08:00:00.000Z');
    const { service } = harness({
        assignments: [{ _id: 'old', students: ['s1', 's2'], createdAt: sentAt }],
        sessions: [{ assignment: 'old', student: 's2' }]
    });
    const preview = await service.getPreview({ req, ...SCOPE, studentIds: ['s1', 's2', 's3'] });
    assert.equal(preview.readyQuestions.length, 1);
    assert.equal(preview.checkLimitReached, false);
    assert.deepEqual(preview.students, [
        { id: 's1', hasAccount: true, quizLimitReached: false, openPracticeSince: sentAt },
        { id: 's2', hasAccount: true, quizLimitReached: false, openPracticeSince: null },
        { id: 's3', hasAccount: false, quizLimitReached: false, openPracticeSince: null }
    ]);
});

test('at the limit a student still gets the practice, and the others get the quiz too', async () => {
    const { service, items, roundDocs } = harness({ cap: ['s1'] });
    await service.send({ req, ...SCOPE, body: body() });
    const [practice, check] = items;
    assert.deepEqual(practice.students, ['s1', 's2']);
    assert.deepEqual(check.students, ['s2']);
    assert.deepEqual(roundDocs[0].actions[1].students, ['s2'], 'the round knows who the quiz is for');
});

test('a quiz never shows a standard code in its title', async () => {
    const { service, items } = harness();
    await service.send({ req, ...SCOPE, body: body({ checkTitle: 'X.1.A check' }) });
    assert.equal(items[1].title, 'Quiz: Skill');
});

const assessBody = (overrides = {}) => ({
    sendKey: 'assess-1', studentIds: ['s1', 's4'], questions: [question('One')], title: 'Skill: quick check', ...overrides
});

test('Assess sends an open check to the chosen students and starts no round', async () => {
    const { service, items, roundDocs, notices } = harness({ cap: true });
    const result = await service.assess({ req, ...SCOPE, body: assessBody() });

    assert.deepEqual(result, { assignmentId: 'item1', studentCount: 2 });
    assert.equal(items[0].practiceConfig.sessionType, 'assessment');
    assert.equal(items[0].questionWorkflow.status, 'published');
    assert.equal(items[0].supportLink, undefined, 'nothing has to be finished first');
    assert.equal(roundDocs.length, 0);
    assert.deepEqual(notices.map((notice) => notice.studentId), ['s1', 's4']);
});

test('pressing Send twice in Assess sends one check', async () => {
    const { service, items, notices } = harness();
    const first = await service.assess({ req, ...SCOPE, body: assessBody() });
    assert.deepEqual(await service.assess({ req, ...SCOPE, body: assessBody() }), first);
    assert.equal(items.length, 1);
    assert.equal(notices.length, 2);
});

test('a check that fails to save is hidden and can be sent again with the same window', async () => {
    const { service, items, notices } = harness({ failCheck: true });
    await assert.rejects(service.assess({ req, ...SCOPE, body: assessBody() }), /could not save/);
    assert.equal(items[0].isActive, false);
    assert.equal(items[0].sendKey, undefined);
    assert.equal(notices.length, 0);
});

test('Assess refuses students of another class, weak questions and skills outside the unit', async () => {
    const { service, items } = harness();
    await assert.rejects(service.assess({ req, ...SCOPE, body: assessBody({ studentIds: ['s1', 'left'] }) }), { code: 'RETEACH_CYCLE_UNKNOWN_STUDENT' });
    await assert.rejects(service.assess({ req, ...SCOPE, body: assessBody({ questions: [question('Which sentence shows X.1.A?')] }) }), { code: 'RESPOND_WEAK_QUESTION' });
    await assert.rejects(service.assess({ req, ...SCOPE, standardId: 'std9', body: assessBody() }), { code: 'UNIT_STANDARD_NOT_FOUND' });
    assert.equal(items.length, 0);
});

test('a second check waits until the first is handed in, and the preview says so', async () => {
    const handedIn = [];
    const { service, items } = harness({ handedIn });
    await service.assess({ req, ...SCOPE, body: assessBody() });
    const again = assessBody({ sendKey: 'assess-2', studentIds: ['s1'] });

    await assert.rejects(service.assess({ req, ...SCOPE, body: again }), { code: 'RESPOND_QUIZ_OPEN', statusCode: 409 });
    const preview = await service.getPreview({ req, ...SCOPE, studentIds: ['s1', 's2'] });
    assert.deepEqual(preview.students.map((student) => student.openCheckSince || null), [NOW, null]);
    assert.equal(items.length, 1);

    handedIn.push({ assignment: 'item1', student: 's1' });
    await service.assess({ req, ...SCOPE, body: again });
    assert.equal(items.length, 2);
});

test('with Tell the students off, a send notifies nobody and remembers the choice', async () => {
    const check = harness();
    await check.service.assess({ req, ...SCOPE, body: assessBody({ notifyStudents: false }) });
    const practice = harness();
    await practice.service.send({ req, ...SCOPE, body: body({ notifyStudents: false }) });

    assert.equal(check.notices.length + practice.notices.length, 0);
    assert.ok([...check.items, ...practice.items].every((item) => item.notifyStudents === false));
});

const lessonBody = (overrides = {}) => ({
    sendKey: 'lesson-1', studentIds: ['s1', 's3'], onlyChosen: true, questions: [question('One')], title: 'Support lesson', ...overrides
});

test('a support lesson is saved for the chosen students only, and nobody is told', async () => {
    const { service, roundDocs, lessons, notices, items } = harness();
    const result = await service.saveLesson({ req, ...SCOPE, body: lessonBody() });
    // s3 has no app account, so only s1 can join.
    assert.deepEqual(lessons[0].participantIds, ['u-s1']);
    assert.equal(lessons[0].ownerId, 'user1');
    assert.equal(lessons[0].slides[1].question.standardId, 'std1');
    assert.deepEqual(roundDocs[0].actions.map(({ type, refId }) => [type, refId]), [['live_lesson', 'lesson1']]);
    assert.equal(result.lessonId, 'lesson1');
    assert.equal(notices.length + items.length, 0);

    const again = await service.saveLesson({ req, ...SCOPE, body: lessonBody() });
    assert.equal(again.lessonId, 'lesson1');
    assert.equal(lessons.length, 1);
});

test('a support lesson for the whole class names no students', async () => {
    const { service, lessons } = harness();
    await service.saveLesson({ req, ...SCOPE, body: lessonBody({ onlyChosen: false }) });
    assert.equal('participantIds' in lessons[0], false);
});

test('a lesson nobody could join, or that fails to save, starts no round', async () => {
    const nobody = harness();
    await assert.rejects(nobody.service.saveLesson({ req, ...SCOPE, body: lessonBody({ studentIds: ['s3'] }) }), { code: 'RESPOND_NO_ACCOUNTS' });
    assert.equal(nobody.roundDocs.length, 0);
    const broken = harness({ failLesson: true });
    await assert.rejects(broken.service.saveLesson({ req, ...SCOPE, body: lessonBody() }));
    assert.equal(broken.roundDocs[0].status, 'undone');
});

test('Undo removes an unused lesson, but never one with a session', async () => {
    const { service, roundDocs, lessons, lessonSessions } = harness();
    const { roundId } = await service.saveLesson({ req, ...SCOPE, body: lessonBody() });
    lessonSessions.push('lesson1');
    await assert.rejects(service.withdraw({ req, id: roundId }), { code: 'RESPOND_LESSON_USED' });
    assert.equal(lessons.length, 1);
    lessonSessions.length = 0;
    assert.deepEqual(await service.withdraw({ req, id: roundId }), { undone: true, startedCount: 0 });
    assert.equal(lessons.length, 0);
    assert.equal(roundDocs[0].status, 'undone');
});

test('a support lesson teaches before it asks', async () => {
    const { service, lessons } = harness();
    await service.saveLesson({
        req, ...SCOPE, body: lessonBody({ explanation: 'A conjunction joins two ideas.', example: 'I ran ___ I was late.\nAnswer: but', language: 'en' })
    });
    assert.deepEqual(lessons[0].slides.map(({ order, type, title }) => [order, type, title]), [
        [0, 'goals', 'Skill'], [1, 'content', 'How it works'], [2, 'content', 'Worked example'], [3, 'question', '']
    ]);
    assert.equal(lessons[0].slides[2].body, 'I ran ___ I was late.\nAnswer: but');
});

test('a lesson never shows students a standard code', async () => {
    const { service, lessons } = harness();
    await assert.rejects(service.saveLesson({ req, ...SCOPE, body: lessonBody({ explanation: 'This is ELA.5.L.1.A.' }) }), { code: 'RESPOND_TEACHING_SHOWS_CODE' });
    assert.equal(lessons.length, 0);
});

test('a lesson and a practice on one skill offer different questions', async () => {
    const ready = ['One', 'Two', 'Three'].map((text) => ({ ...question(text), explanation: 'Because.' }));
    const texts = (preview) => preview.readyQuestions.map((entry) => entry.questionText);

    const afterPractice = harness({ ready: async () => ready });
    await afterPractice.service.send({ req, ...SCOPE, body: body({ practice: [ready[0]], check: [] }) });
    const lesson = await afterPractice.service.getPreview({ req, ...SCOPE, studentIds: ['s1'], purpose: 'lesson' });
    assert.equal(lesson.example.questionText, 'Two', 'one ready question becomes the worked example');
    assert.deepEqual(texts(lesson), ['Three']);

    const afterLesson = harness({ ready: async () => ready });
    await afterLesson.service.saveLesson({ req, ...SCOPE, body: lessonBody({ questions: [ready[0]] }) });
    const practice = await afterLesson.service.getPreview({ req, ...SCOPE, studentIds: ['s1'] });
    assert.deepEqual(texts(practice), ['Two', 'Three']);
    assert.equal('example' in practice, false);
});
