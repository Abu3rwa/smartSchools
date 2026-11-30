import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';

import HomeworkHelpSession from '../models/HomeworkHelpSession.js';
import HomeworkHelperPreference from '../models/HomeworkHelperPreference.js';
import TutorSettings from '../models/TutorSettings.js';
import TutorClassAccess from '../models/TutorClassAccess.js';
import Class from '../models/Class.js';
import Student from '../models/Student.js';
import Teacher from '../models/Teacher.js';
import {
    getChildHomeworkSession,
    listChildHomework,
    setChildHomeworkPreference,
    setHomeworkExplainBlock
} from '../services/homeworkHelperService.js';

const schoolId = new mongoose.Types.ObjectId();
const classId = new mongoose.Types.ObjectId();
const teacherId = new mongoose.Types.ObjectId();
const parentUser = {
    _id: new mongoose.Types.ObjectId(),
    email: 'parent@example.com',
    role: 'parent'
};

const chain = (value) => {
    const query = {
        select: () => query,
        sort: () => query,
        limit: () => query,
        populate: () => query,
        lean: async () => value
    };
    return query;
};

const stub = (target, key, replacement) => {
    const original = target[key];
    target[key] = replacement;
    return () => {
        target[key] = original;
    };
};

const settingsOf = (overrides = {}) => ({
    enabled: true,
    practiceEnabled: true,
    defaultCredits: 30,
    homeworkEnabled: true,
    homeworkExplainAllowed: true,
    homeworkReadCost: 2,
    homeworkDailyUploadLimit: 5,
    homeworkSchoolDailyReadLimit: 300,
    timezone: 'Africa/Tripoli',
    ...overrides
});

const childOf = () => ({
    _id: new mongoose.Types.ObjectId(),
    firstName: 'Mariam',
    lastName: 'Salem',
    currentClass: { _id: classId, name: '5A', grade: 5, section: '' }
});

const sessionOf = (studentId) => ({
    _id: new mongoose.Types.ObjectId(),
    school: schoolId,
    student: studentId,
    class: classId,
    subject: null,
    subjectGuess: 'math',
    grade: 5,
    academicYear: '2026-2027',
    language: 'en',
    languageLevel: 'on_level',
    problems: [
        { index: 0, label: '1', text: '{{student}}, solve 3/4 + 1/8 = ?', status: 'solved', maxTriesReached: true },
        { index: 1, label: '2', text: 'Name a fraction equal to 1/2.', status: 'open', maxTriesReached: false }
    ],
    messages: [
        { _id: new mongoose.Types.ObjectId(), role: 'student', problemIndex: 0, mode: 'guide', text: 'I added 3 + 1', stage: null, verdict: null, safetyFlag: null, at: new Date() },
        { _id: new mongoose.Types.ObjectId(), role: 'tutor', problemIndex: 0, mode: 'explain', text: 'Step 1: use eighths.', stage: 'solution', verdict: 'none', safetyFlag: null, at: new Date() }
    ],
    creditsSpent: 3,
    status: 'active',
    lastMessageAt: new Date(),
    uploadRequestId: '11111111-1111-4111-8111-111111111111',
    messageCount: 2,
    safetyFlagCount: 0,
    createdAt: new Date(),
    purgedAt: null
});

const withParentWorld = async (config, run) => {
    const {
        settings = settingsOf(),
        preference = null,
        classAccess = null,
        child = childOf(),
        sessions = [],
        teacher = null,
        classes = [classId]
    } = config;
    const state = {
        preference: preference ? { ...preference } : null,
        classRow: classAccess ? { ...classAccess } : null,
        preferenceUpdates: [],
        classUpdates: []
    };
    const restores = [];

    restores.push(stub(TutorSettings, 'findOne', () => chain(settings)));
    restores.push(stub(TutorClassAccess, 'findOne', () => chain(state.classRow)));
    restores.push(stub(HomeworkHelperPreference, 'findOne', () => chain(state.preference)));
    restores.push(stub(HomeworkHelperPreference, 'findOneAndUpdate', (filter, update) => {
        state.preferenceUpdates.push({ filter, update });
        const current = state.preference || { allowedModes: ['guide'], history: [] };
        const next = {
            ...current,
            ...(update.$set || {}),
            history: [...(current.history || []), ...((update.$push && update.$push.history) ? [update.$push.history] : [])]
        };
        state.preference = next;
        return chain(next);
    }));
    restores.push(stub(TutorClassAccess, 'findOneAndUpdate', (filter, update) => {
        state.classUpdates.push({ filter, update });
        state.classRow = { ...(state.classRow || {}), ...(update.$set || {}) };
        return chain(state.classRow);
    }));
    restores.push(stub(Student, 'findOne', () => chain(child)));
    restores.push(stub(Teacher, 'findOne', () => chain(teacher)));
    restores.push(stub(Class, 'find', () => chain(classes)));
    restores.push(stub(HomeworkHelpSession, 'find', () => chain(sessions)));
    restores.push(stub(HomeworkHelpSession, 'findOne', () => chain(sessions[0] || null)));

    const originalFlag = process.env.HOMEWORK_HELPER;
    process.env.HOMEWORK_HELPER = 'on';
    restores.push(() => {
        if (originalFlag === undefined) delete process.env.HOMEWORK_HELPER;
        else process.env.HOMEWORK_HELPER = originalFlag;
    });

    try {
        await run(state);
    } finally {
        restores.forEach((restore) => restore());
    }
};

test('a linked child lists summaries, the preference and the effective modes', async () => {
    const child = childOf();
    const session = sessionOf(child._id);
    await withParentWorld(
        {
            child,
            sessions: [session],
            preference: { allowedModes: ['guide', 'explain'], defaultLanguage: 'ar' }
        },
        async () => {
            const data = await listChildHomework({ schoolId, parentUser, childId: String(child._id) });
            assert.equal(data.childId, String(child._id));
            assert.equal(data.childName, 'Mariam Salem');
            assert.deepEqual(data.allowedModes, ['guide', 'explain']);
            assert.equal(data.enabled, true);
            assert.deepEqual(data.preference.allowedModes, ['guide', 'explain']);
            assert.equal(data.preference.defaultLanguage, 'ar');
            assert.equal(data.sessions.length, 1);
            assert.equal(data.sessions[0].problemCount, 2);
            assert.equal(data.sessions[0].solved, 1);
            assert.equal(data.sessions[0].usedExplainMode, true);
            assert.deepEqual(data.sessions[0].struggled, ['1']);
        }
    );
});

test('an unlinked child is a 404, not another family', async () => {
    await withParentWorld({ child: null }, async () => {
        await assert.rejects(
            listChildHomework({ schoolId, parentUser, childId: String(new mongoose.Types.ObjectId()) }),
            { statusCode: 404, code: 'HOMEWORK_NOT_FOUND' }
        );
        await assert.rejects(
            getChildHomeworkSession({
                schoolId,
                parentUser,
                childId: String(new mongoose.Types.ObjectId()),
                sessionId: String(new mongoose.Types.ObjectId())
            }),
            { statusCode: 404, code: 'HOMEWORK_NOT_FOUND' }
        );
    });
});

test('the school switch off hides explain even when the parent asked for it', async () => {
    const child = childOf();
    await withParentWorld(
        {
            child,
            settings: settingsOf({ homeworkExplainAllowed: false }),
            preference: { allowedModes: ['guide', 'explain'] }
        },
        async () => {
            const data = await listChildHomework({ schoolId, parentUser, childId: String(child._id) });
            assert.deepEqual(data.allowedModes, ['guide']);
            assert.equal(data.schoolExplainAllowed, false);
            assert.deepEqual(data.preference.allowedModes, ['guide', 'explain']);
        }
    );
});

test('a class exam pause is reported to the parent with its date', async () => {
    const child = childOf();
    const until = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    await withParentWorld(
        {
            child,
            preference: { allowedModes: ['guide', 'explain'] },
            classAccess: { homeworkExplainBlockedUntil: until }
        },
        async () => {
            const data = await listChildHomework({ schoolId, parentUser, childId: String(child._id) });
            assert.deepEqual(data.allowedModes, ['guide']);
            assert.equal(data.explainBlockedUntil.toISOString(), until.toISOString());
        }
    );
});

test('a preference always keeps guide and only sets consent once', async () => {
    const child = childOf();
    await withParentWorld({ child }, async (state) => {
        const first = await setChildHomeworkPreference({
            schoolId,
            parentUser,
            childId: String(child._id),
            allowedModes: ['explain'],
            defaultLanguage: 'en_ar'
        });
        assert.deepEqual(first.preference.allowedModes, ['guide', 'explain']);
        assert.deepEqual(first.allowedModes, ['guide', 'explain']);
        assert.equal(first.preference.defaultLanguage, 'en_ar');
        assert.ok(first.preference.explainConsentAt, 'consent is stamped the first time');
        assert.equal(first.preference.explainConsentVersion, 'hw-explain-consent-2026-11-27.1');
        const consentAt = first.preference.explainConsentAt;

        const second = await setChildHomeworkPreference({
            schoolId,
            parentUser,
            childId: String(child._id),
            allowedModes: ['guide'],
            defaultLanguage: null
        });
        assert.deepEqual(second.preference.allowedModes, ['guide']);
        assert.deepEqual(second.allowedModes, ['guide']);
        assert.equal(second.preference.explainConsentAt, consentAt, 'the original consent time is kept');
        assert.equal(state.preferenceUpdates.length, 2);
        assert.equal(state.preference.history.length, 2, 'history is append-only');
        assert.equal(state.preference.history[0].consentVersion, 'hw-explain-consent-2026-11-27.1');
        assert.equal(String(state.preference.history[1].by), String(parentUser._id));
    });
});

test('a bad mode or language is refused before any write', async () => {
    const child = childOf();
    await withParentWorld({ child }, async (state) => {
        await assert.rejects(
            setChildHomeworkPreference({
                schoolId,
                parentUser,
                childId: String(child._id),
                allowedModes: ['answer_key'],
                defaultLanguage: 'en'
            }),
            { statusCode: 400 }
        );
        await assert.rejects(
            setChildHomeworkPreference({
                schoolId,
                parentUser,
                childId: String(child._id),
                allowedModes: ['guide'],
                defaultLanguage: 'fr'
            }),
            { statusCode: 400 }
        );
        assert.equal(state.preferenceUpdates.length, 0);
    });
});

test('the child transcript shows the child name, never the privacy token', async () => {
    const child = childOf();
    const session = sessionOf(child._id);
    await withParentWorld({ child, sessions: [session] }, async () => {
        const data = await getChildHomeworkSession({
            schoolId,
            parentUser,
            childId: String(child._id),
            sessionId: String(session._id)
        });
        assert.equal(data.session.problems[0].text.includes('{{student}}'), false);
        assert.equal(data.session.problems[0].text.startsWith('Mariam Salem'), true);
        assert.equal(data.session.messages[0].text, 'I added 3 + 1');
    });
});

test('an admin pauses step-by-step answers for a class, then clears it', async () => {
    const admin = { _id: new mongoose.Types.ObjectId(), role: 'admin' };
    await withParentWorld({}, async (state) => {
        const until = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        const data = await setHomeworkExplainBlock({
            schoolId,
            user: admin,
            classId: String(classId),
            until: until.toISOString()
        });
        assert.equal(new Date(data.homeworkExplainBlockedUntil).getTime(), until.getTime());
        assert.equal(state.classUpdates.length, 1);
        assert.equal(state.classUpdates[0].update.$set.homeworkExplainBlockedUntil.getTime(), until.getTime());

        const cleared = await setHomeworkExplainBlock({ schoolId, user: admin, classId: String(classId), until: null });
        assert.equal(cleared.homeworkExplainBlockedUntil, null);
    });
});

test('a teacher can pause only their own class, and not for longer than 30 days', async () => {
    const teacherUser = { _id: new mongoose.Types.ObjectId(), role: 'teacher' };
    const teacherDoc = { _id: teacherId };
    await withParentWorld({ teacher: teacherDoc, classes: [classId] }, async () => {
        const until = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
        const data = await setHomeworkExplainBlock({
            schoolId,
            user: teacherUser,
            classId: String(classId),
            until: until.toISOString()
        });
        assert.ok(data.homeworkExplainBlockedUntil);
    });
    await withParentWorld({ teacher: teacherDoc, classes: [] }, async () => {
        await assert.rejects(
            setHomeworkExplainBlock({
                schoolId,
                user: teacherUser,
                classId: String(classId),
                until: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
            }),
            { statusCode: 403, code: 'TUTOR_CLASS_OUT_OF_SCOPE' }
        );
    });
    const admin = { _id: new mongoose.Types.ObjectId(), role: 'admin' };
    await withParentWorld({}, async () => {
        await assert.rejects(
            setHomeworkExplainBlock({
                schoolId,
                user: admin,
                classId: String(classId),
                until: new Date(Date.now() + 31 * 24 * 60 * 60 * 1000).toISOString()
            }),
            { statusCode: 400 }
        );
        await assert.rejects(
            setHomeworkExplainBlock({ schoolId, user: admin, classId: String(classId), until: 'not-a-date' }),
            { statusCode: 400 }
        );
    });
});