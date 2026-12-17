import test from 'node:test';
import assert from 'node:assert/strict';

import { createSupportRoundService } from '../services/curriculumLoop/supportRoundService.js';

const req = { schoolId: 'school-1', user: { _id: 'user-1', role: 'teacher' } };
const scope = { classId: 'class-1', subjectId: 'subject-1', academicYear: '2026-2027', unitKey: 'u1', standardId: 'std-1' };

const makeHarness = ({ useNewScoring = true, draftFails = false, loaderFails = false } = {}) => {
    const calls = { createCycle: [], draftPack: [], addStudents: [] };
    const service = createSupportRoundService({
        teachingStatusLoader: async () => {
            if (loaderFails) throw new Error('settings down');
            return { useNewScoring };
        },
        cycles: {
            createCycle: async (payload) => {
                calls.createCycle.push(payload);
                return { id: 'cycle-1', status: 'open', studentIds: ['s1', 's2'], hasDraft: false };
            },
            findCycle: async () => ({ _id: 'cycle-1', class: 'class-1', subject: 'subject-1' }),
            addStudents: async (payload) => {
                calls.addStudents.push(payload);
                return { id: 'cycle-1', studentIds: ['s1', 's2', 's3'] };
            }
        },
        packs: {
            draftPack: async (payload) => {
                calls.draftPack.push(payload);
                if (draftFails) {
                    const error = new Error('Not enough');
                    error.code = 'AI_GENERATION_FAILED';
                    throw error;
                }
                return { practice: [{ index: 0 }], recheck: [{ index: 0 }] };
            }
        }
    });
    return { service, calls };
};

test('one tap starts a support round and drafts its questions for review', async () => {
    const { service, calls } = makeHarness();
    const result = await service.respond({ req, ...scope, practiceCount: 5, sessionType: 'homework' });

    assert.equal(calls.createCycle[0].requireSupport, true);
    assert.equal(calls.createCycle[0].decision, undefined);
    assert.equal(calls.draftPack[0].id, 'cycle-1');
    assert.equal(calls.draftPack[0].body.questionSource, 'draft_rest');
    assert.equal(calls.draftPack[0].body.practiceCount, 5);
    assert.equal(result.cycle.hasDraft, true);
    assert.equal(result.draftError, null);
});

test('the round stands when drafting fails, and the failure is reported', async () => {
    const { service } = makeHarness({ draftFails: true });
    const result = await service.respond({ req, ...scope });
    assert.equal(result.cycle.id, 'cycle-1');
    assert.equal(result.cycle.hasDraft, false);
    assert.equal(result.draft, null);
    assert.equal(result.draftError.code, 'AI_GENERATION_FAILED');
});

test('one tap, drafting and adding students need the new scoring switch', async () => {
    for (const options of [{ useNewScoring: false }, { loaderFails: true }]) {
        const { service, calls } = makeHarness(options);
        await assert.rejects(() => service.respond({ req, ...scope }), (error) => error.code === 'TEACHING_STATUS_OFF');
        await assert.rejects(() => service.draft({ req, id: 'cycle-1' }), (error) => error.code === 'TEACHING_STATUS_OFF');
        await assert.rejects(
            () => service.addStudents({ req, id: 'cycle-1', studentIds: ['s3'] }),
            (error) => error.code === 'TEACHING_STATUS_OFF'
        );
        assert.equal(calls.createCycle.length, 0);
        assert.equal(calls.draftPack.length, 0);
        assert.equal(calls.addStudents.length, 0);
    }
});

test('adding students passes through when the switch is on', async () => {
    const { service, calls } = makeHarness();
    const result = await service.addStudents({ req, id: 'cycle-1', studentIds: ['s3'] });
    assert.deepEqual(calls.addStudents[0].studentIds, ['s3']);
    assert.deepEqual(result.studentIds, ['s1', 's2', 's3']);
});
