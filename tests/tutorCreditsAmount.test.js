import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';

import TutorWallet from '../models/TutorWallet.js';
import TutorCreditEntry from '../models/TutorCreditEntry.js';
import TutorClassAccess from '../models/TutorClassAccess.js';
import { assertStudentCanAsk, claimCredit, refundCredit } from '../services/tutorService.js';

const schoolId = new mongoose.Types.ObjectId();
const studentId = new mongoose.Types.ObjectId();
const homeworkId = new mongoose.Types.ObjectId();
const student = { _id: studentId, currentClass: new mongoose.Types.ObjectId() };

const chain = (value) => {
    const query = {
        select: () => query,
        sort: () => query,
        limit: () => query,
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

/** The wallet is a plain balance the stub mutates, so the assertion reads real arithmetic. */
const withWallet = async ({ credits = 10, paused = false } = {}, run) => {
    let balance = credits;
    let spent = 0;
    const entries = [];
    const calls = [];
    const restores = [
        stub(TutorWallet, 'findOneAndUpdate', (filter, update) => {
            calls.push({ filter, update });
            if (filter.paused && paused) return chain(null);
            if (filter.credits && balance < filter.credits.$gte) return chain(null);
            balance += update.$inc.credits;
            spent += update.$inc.spent;
            return chain({ school: schoolId, student: studentId, credits: balance, spent, paused });
        }),
        stub(TutorCreditEntry, 'create', async (entry) => {
            entries.push(entry);
            return entry;
        })
    ];
    try {
        await run({ entries, calls, balance: () => balance, spent: () => spent });
    } finally {
        restores.forEach((restore) => restore());
    }
};

test('a voice question with no amount still moves exactly one credit', async () => {
    await withWallet({ credits: 10 }, async ({ entries, calls, balance }) => {
        const wallet = await claimCredit({ schoolId, student });
        assert.equal(balance(), 9);
        assert.equal(wallet.credits, 9);
        assert.deepEqual(calls[0].update.$inc, { credits: -1, spent: 1 });
        assert.deepEqual(calls[0].filter.credits, { $gte: 1 });
        assert.equal(entries[0].type, 'spend');
        assert.equal(entries[0].credits, -1);
        assert.equal(entries[0].homework, null);
    });
});

test('a homework read claims its own cost and records the session', async () => {
    await withWallet({ credits: 10 }, async ({ entries, calls, balance }) => {
        await claimCredit({
            schoolId,
            student,
            homeworkId,
            amount: 2,
            note: 'Homework read'
        });
        assert.equal(balance(), 8);
        assert.deepEqual(calls[0].update.$inc, { credits: -2, spent: 2 });
        assert.deepEqual(calls[0].filter.credits, { $gte: 2 });
        assert.equal(entries[0].credits, -2);
        assert.equal(String(entries[0].homework), String(homeworkId));
        assert.equal(entries[0].note, 'Homework read');
    });
});

test('a wallet holding one credit cannot buy a two-credit read', async () => {
    await withWallet({ credits: 1 }, async ({ entries }) => {
        const wallet = await claimCredit({ schoolId, student, homeworkId, amount: 2 });
        assert.equal(wallet, null);
        assert.equal(entries.length, 0, 'nothing is written when the claim misses');
    });
});

test('a refund mirrors the amount it took', async () => {
    await withWallet({ credits: 5 }, async ({ entries, balance }) => {
        await refundCredit({ schoolId, student, homeworkId, amount: 2 });
        assert.equal(balance(), 7);
        assert.equal(entries[0].type, 'refund');
        assert.equal(entries[0].credits, 2);
        assert.equal(String(entries[0].homework), String(homeworkId));
    });
});

test('a refund with no amount returns exactly one credit', async () => {
    await withWallet({ credits: 5 }, async ({ entries, balance }) => {
        await refundCredit({ schoolId, student });
        assert.equal(balance(), 6);
        assert.equal(entries[0].credits, 1);
    });
});

/* ---------------- the gate reads each surface's own switch ---------------- */

const withAccess = async ({ status = null } = {}, run) => {
    const restores = [
        stub(TutorClassAccess, 'findOne', () => chain(status ? { status } : null))
    ];
    try {
        await run();
    } finally {
        restores.forEach((restore) => restore());
    }
};

const homeworkSettings = (overrides = {}) => ({
    enabled: true,
    homeworkEnabled: true,
    ...overrides
});

test('the homework gate ignores the voice switch and reads its own', async () => {
    await withAccess({ status: null }, async () => {
        await assertStudentCanAsk({
            schoolId,
            student,
            settings: homeworkSettings({ enabled: false }),
            wallet: { credits: 5 },
            cost: 2,
            homework: true
        });
    });
    await withAccess({ status: null }, async () => {
        await assert.rejects(
            assertStudentCanAsk({
                schoolId,
                student,
                settings: homeworkSettings({ homeworkEnabled: false }),
                wallet: { credits: 5 },
                cost: 2,
                homework: true
            }),
            { statusCode: 403, code: 'HOMEWORK_OFF' }
        );
    });
});

test('the homework gate keeps the class lock and pause', async () => {
    await withAccess({ status: 'locked' }, async () => {
        await assert.rejects(
            assertStudentCanAsk({
                schoolId,
                student,
                settings: homeworkSettings(),
                wallet: { credits: 5 },
                homework: true
            }),
            { statusCode: 403, code: 'TUTOR_CLASS_LOCKED' }
        );
    });
    await withAccess({ status: 'paused' }, async () => {
        await assert.rejects(
            assertStudentCanAsk({
                schoolId,
                student,
                settings: homeworkSettings(),
                wallet: { credits: 5 },
                homework: true
            }),
            { statusCode: 403, code: 'TUTOR_CLASS_PAUSED' }
        );
    });
});

test('the homework gate needs the full read cost, not one credit', async () => {
    await withAccess({ status: null }, async () => {
        await assert.rejects(
            assertStudentCanAsk({
                schoolId,
                student,
                settings: homeworkSettings(),
                wallet: { credits: 1 },
                cost: 2,
                homework: true
            }),
            { statusCode: 402, code: 'TUTOR_NO_CREDIT' }
        );
    });
    await withAccess({ status: null }, async () => {
        await assertStudentCanAsk({
            schoolId,
            student,
            settings: homeworkSettings(),
            wallet: { credits: 2 },
            cost: 2,
            homework: true
        });
    });
});

test('the voice gate keeps its exact old message', async () => {
    await withAccess({ status: null }, async () => {
        await assert.rejects(
            assertStudentCanAsk({
                schoolId,
                student,
                settings: { enabled: true },
                wallet: { credits: 0 }
            }),
            { statusCode: 402, message: 'You have used all your tutor questions. Ask your teacher or the school office for more.' }
        );
    });
});