import test from 'node:test';
import assert from 'node:assert/strict';

import TutorVoiceSession from '../models/TutorVoiceSession.js';
import AiCreditSetting from '../models/AiCreditSetting.js';
import { askVoice, clearVoiceSessionCaches } from '../services/voiceTutorService.js';
import { VOICE_MAX_TURNS_PER_SESSION } from '../services/tutorSourceCore.js';

const schoolId = '507f1f77bcf86cd799439012';
const sessionId = '507f1f77bcf86cd799439016';
const studentId = '507f1f77bcf86cd799439017';
const userId = '507f1f77bcf86cd799439018';

const student = { _id: studentId, user: userId };

const query = (value) => {
    const chain = {
        select() {
            return chain;
        },
        slice() {
            return chain;
        },
        lean: async () => value
    };
    return chain;
};

const sessionAt = (messageCount) => ({
    _id: sessionId,
    status: 'active',
    messageCount,
    language: 'en',
    subject: '507f1f77bcf86cd799439013',
    lesson: '507f1f77bcf86cd799439015'
});

test('a session at its turn limit refuses without config, wallet or AI', async (t) => {
    clearVoiceSessionCaches();
    const updates = [];
    t.mock.method(TutorVoiceSession, 'findOne', () =>
        query(sessionAt(VOICE_MAX_TURNS_PER_SESSION))
    );
    t.mock.method(TutorVoiceSession, 'updateOne', async (filter, update) => {
        updates.push({ filter, update });
        return { matchedCount: 1 };
    });
    t.mock.method(AiCreditSetting, 'findOne', () => {
        throw new Error('must not read the voice config');
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => {
        throw new Error('must not call the provider');
    };
    try {
        await assert.rejects(
            () => askVoice({ schoolId, student, sessionId, text: 'hello' }),
            (error) => {
                assert.equal(error.code, 'VOICE_SESSION_FULL');
                assert.equal(error.statusCode, 409);
                return true;
            }
        );
    } finally {
        globalThis.fetch = originalFetch;
    }

    assert.equal(updates.length, 1);
    assert.equal(updates[0].filter.status, 'active');
    assert.equal(updates[0].update.$set.status, 'ended');
});

test('one turn below the limit passes the cap', async (t) => {
    clearVoiceSessionCaches();
    t.mock.method(TutorVoiceSession, 'findOne', () =>
        query(sessionAt(VOICE_MAX_TURNS_PER_SESSION - 1))
    );
    t.mock.method(AiCreditSetting, 'findOne', () => {
        throw new Error('config reached');
    });

    // The read of the voice config is the next step, which proves the cap let this turn through.
    await assert.rejects(
        () => askVoice({ schoolId, student, sessionId, text: 'hello' }),
        (error) => {
            assert.equal(error.message, 'The voice tutor is not set up yet. Ask your teacher or the school office.');
            assert.notEqual(error.code, 'VOICE_SESSION_FULL');
            return true;
        }
    );
});