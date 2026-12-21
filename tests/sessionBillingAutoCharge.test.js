import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import LiveSession from '../models/LiveSession.js';
import LiveSessionEvent from '../models/LiveSessionEvent.js';
import School from '../models/School.js';
import Subscription from '../models/Subscription.js';
import Student from '../models/Student.js';
import Class from '../models/Class.js';
import Teacher from '../models/Teacher.js';
import SessionBillingSettings from '../models/SessionBillingSettings.js';
import SessionBillingEntry from '../models/SessionBillingEntry.js';
import SessionBillingIssue from '../models/SessionBillingIssue.js';
import SessionBillingAudit from '../models/SessionBillingAudit.js';
import SessionBillingPackagePurchase from '../models/SessionBillingPackagePurchase.js';
import { autoChargeAllowed } from '../services/sessionBillingMath.js';
import {
    chargeEndedLiveLesson,
    generateChargesForSession,
    getBillingSwitches,
    recordManualCharge,
    setSchoolBillingSwitch
} from '../services/sessionBillingService.js';

// A Mongoose-like query: chainable, and awaitable to the given value.
const query = (value) => {
    const target = {
        then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
        catch: (reject) => Promise.resolve(value).catch(reject)
    };
    const proxy = new Proxy(target, {
        get: (object, key) => (key in object ? object[key] : () => proxy)
    });
    return proxy;
};

const id = () => new mongoose.Types.ObjectId();

// Each test gets its own school, so the feature cache never leaks between them.
const setup = (t, settingsDoc = {}) => {
    const schoolId = id();
    const classId = id();
    const teacherUserId = id();
    const studentUserId = id();
    const studentId = id();
    const sessionId = id();
    const calls = { bulkWrite: 0, issues: 0, settingsUpdates: [], audits: [], liveSessionLookups: 0, manualCreates: 0 };

    t.mock.method(SessionBillingSettings, 'findOne', () => query(settingsDoc === null ? null : {
        school: schoolId,
        currency: 'USD',
        defaultHourlyRate: 40,
        roundingMinutes: 1,
        minimumBillableMinutes: 0,
        ...settingsDoc
    }));
    t.mock.method(SessionBillingSettings, 'findOneAndUpdate', (filter, update) => {
        calls.settingsUpdates.push({ filter, update });
        return query({});
    });
    t.mock.method(School, 'findById', () => query({
        _id: schoolId,
        timezone: 'Africa/Tripoli',
        subscription: { plan: 'starter' },
        settings: { features: { liveSessionBilling: true } }
    }));
    t.mock.method(Subscription, 'findOne', () => query(null));
    t.mock.method(Subscription, 'getPlanConfig', async () => ({ features: {} }));
    t.mock.method(LiveSession, 'findOne', () => {
        calls.liveSessionLookups += 1;
        return query({
            _id: sessionId,
            school: schoolId,
            classId,
            teacherId: teacherUserId,
            startedAt: new Date('2026-12-21T10:00:00Z'),
            endedAt: new Date('2026-12-21T11:00:00Z'),
            lessonSnapshot: { title: 'Fractions' },
            rosterSnapshot: [{ studentId: studentUserId, name: 'Baheej Alhaj' }]
        });
    });
    t.mock.method(LiveSessionEvent, 'find', () => query([
        { type: 'presence:joined', at: new Date('2026-12-21T10:00:00Z'), payload: { studentId: String(studentUserId) } },
        { type: 'presence:left', at: new Date('2026-12-21T11:00:00Z'), payload: { studentId: String(studentUserId) } }
    ]));
    t.mock.method(Student, 'find', () => query([
        { _id: studentId, user: studentUserId, firstName: 'Baheej', lastName: 'Alhaj' }
    ]));
    t.mock.method(Student, 'findOne', () => query({
        _id: studentId, user: studentUserId, firstName: 'Baheej', lastName: 'Alhaj'
    }));
    t.mock.method(Class, 'findOne', () => query({ _id: classId, name: 'Grade 6-R' }));
    t.mock.method(Class, 'find', () => query([{ _id: classId, name: 'Grade 6-R' }]));
    t.mock.method(Teacher, 'findOne', () => query({ _id: id() }));
    t.mock.method(SessionBillingPackagePurchase, 'find', () => query([]));
    t.mock.method(SessionBillingEntry, 'find', () => query([]));
    t.mock.method(SessionBillingEntry, 'findOne', () => query(null));
    t.mock.method(SessionBillingEntry, 'exists', () => query(null));
    t.mock.method(SessionBillingEntry, 'bulkWrite', async (operations) => {
        calls.bulkWrite += 1;
        const upsertedIds = {};
        operations.forEach((_operation, index) => { upsertedIds[index] = id(); });
        return { upsertedCount: operations.length, upsertedIds };
    });
    t.mock.method(SessionBillingEntry, 'create', async (doc) => {
        calls.manualCreates += 1;
        return { ...doc, _id: id(), toObject() { return { ...doc, _id: this._id }; } };
    });
    t.mock.method(SessionBillingIssue, 'updateOne', () => { calls.issues += 1; return query({}); });
    t.mock.method(SessionBillingIssue, 'updateMany', () => query({}));
    t.mock.method(SessionBillingAudit, 'create', async (doc) => { calls.audits.push(doc); return doc; });

    return { schoolId, classId, studentId, sessionId, teacherUserId, calls };
};

const admin = () => ({ _id: id(), role: 'admin', name: 'Abdulhafeez' });

test('old settings with no auto-charge value keep charging automatically', () => {
    assert.equal(autoChargeAllowed({}), true);
    assert.equal(autoChargeAllowed({ autoChargeLiveLessons: true }), true);
    assert.equal(autoChargeAllowed({ autoChargeLiveLessons: false }), false);
});

test('with automatic charging off, an ended live lesson creates no charges and no issues', async (t) => {
    const { schoolId, sessionId, calls } = setup(t, { autoChargeLiveLessons: false });
    const result = await chargeEndedLiveLesson(sessionId, schoolId);
    assert.deepEqual(result, { created: 0, skipped: 'auto-charge-off' });
    assert.equal(calls.liveSessionLookups, 0);
    assert.equal(calls.bulkWrite, 0);
    assert.equal(calls.issues, 0);
});

test('with automatic charging on, an ended live lesson is charged as before', async (t) => {
    const { schoolId, sessionId, calls } = setup(t, { autoChargeLiveLessons: true });
    const result = await chargeEndedLiveLesson(sessionId, schoolId);
    assert.equal(result.created, 1);
    assert.equal(calls.bulkWrite, 1);
});

test('a school that never saved the setting is charged automatically', async (t) => {
    const { schoolId, sessionId, calls } = setup(t, {});
    const result = await chargeEndedLiveLesson(sessionId, schoolId);
    assert.equal(result.created, 1);
    assert.equal(calls.bulkWrite, 1);
});

test('with automatic charging off, "Bill this session" still charges', async (t) => {
    const { schoolId, sessionId, calls } = setup(t, { autoChargeLiveLessons: false });
    const result = await generateChargesForSession(sessionId, schoolId);
    assert.equal(result.created, 1);
    assert.equal(calls.bulkWrite, 1);
});

test('with automatic charging off, logged lesson time is still charged', async (t) => {
    const { schoolId, classId, studentId, calls } = setup(t, { autoChargeLiveLessons: false });
    const entry = await recordManualCharge(schoolId, admin(), {
        classId: String(classId),
        studentId: String(studentId),
        minutes: 60,
        occurredAt: '2026-12-20'
    });
    assert.equal(calls.manualCreates, 1);
    assert.equal(entry.kind, 'charge');
    assert.equal(entry.amount, 40);
});

test('with session billing off, both automatic and logged charges stay blocked', async (t) => {
    const { schoolId, classId, studentId, sessionId, calls } = setup(t, { billingEnabled: false, autoChargeLiveLessons: true });
    const result = await chargeEndedLiveLesson(sessionId, schoolId);
    assert.equal(result.created, 0);
    assert.equal(result.skipped, 'billing-off');
    await assert.rejects(
        recordManualCharge(schoolId, admin(), {
            classId: String(classId),
            studentId: String(studentId),
            minutes: 60,
            occurredAt: '2026-12-20'
        }),
        /turned off for the school/
    );
    assert.equal(calls.bulkWrite, 0);
    assert.equal(calls.manualCreates, 0);
});

test('admins can switch automatic charging off; the change is school-scoped and audited', async (t) => {
    const { schoolId, calls } = setup(t, {});
    const switches = await setSchoolBillingSwitch(schoolId, admin(), { autoChargeLiveLessons: false });
    assert.equal(calls.settingsUpdates.length, 1);
    assert.deepEqual(calls.settingsUpdates[0].filter, { school: schoolId });
    assert.equal(calls.settingsUpdates[0].update.$set.autoChargeLiveLessons, false);
    assert.equal(calls.audits.length, 1);
    assert.match(calls.audits[0].summary, /Automatic live-lesson charges turned off for the school/);
    assert.equal(String(calls.audits[0].school), String(schoolId));
    assert.equal(typeof switches.autoChargeLiveLessons, 'boolean');
});

test('teachers cannot change the school switches', async (t) => {
    const { schoolId, calls } = setup(t, {});
    await assert.rejects(
        setSchoolBillingSwitch(schoolId, { _id: id(), role: 'teacher' }, { autoChargeLiveLessons: false }),
        (error) => error.statusCode === 403
    );
    assert.equal(calls.settingsUpdates.length, 0);
});

test('a value that is not true or false is refused', async (t) => {
    const { schoolId, calls } = setup(t, {});
    for (const value of ['false', 0, null, 'yes']) {
        await assert.rejects(
            setSchoolBillingSwitch(schoolId, admin(), { autoChargeLiveLessons: value }),
            (error) => error.statusCode === 400
        );
    }
    assert.equal(calls.settingsUpdates.length, 0);
});

test('the switches report automatic charging, defaulting to on', async (t) => {
    const { schoolId } = setup(t, {});
    const switches = await getBillingSwitches(schoolId, admin());
    assert.equal(switches.autoChargeLiveLessons, true);
    assert.equal(switches.canManageSchool, true);
});
