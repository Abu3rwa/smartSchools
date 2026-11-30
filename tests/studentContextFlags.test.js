import assert from 'node:assert/strict';
import test from 'node:test';

import { createStudentContextFlags } from '../services/curriculumLoop/decisions/studentContextFlags.js';

const chain = (value) => {
    const wrapper = {
        select: () => wrapper,
        lean: async () => value
    };
    return wrapper;
};

const build = ({ attendance = [], cases = [], onAttendance = null } = {}) => ({
    models: {
        Attendance: {
            find: (query) => {
                if (onAttendance) onAttendance(query);
                return chain(attendance);
            }
        },
        SupportCase: {
            find: () => chain(cases)
        }
    }
});

const range = {
    startDate: new Date('2026-09-01T00:00:00.000Z'),
    endDate: new Date('2026-09-30T23:59:59.999Z')
};

test('counts absences and marks active support cases, ignoring other statuses', async () => {
    const { models } = build({
        attendance: [
            { studentAttendance: [
                { student: 'stu-1', status: 'absent' },
                { student: 'stu-2', status: 'present' }
            ] },
            { studentAttendance: [
                { student: 'stu-1', status: 'absent_excused' },
                { student: 'stu-2', status: 'tardy' },
                { student: 'stu-9', status: 'absent' }
            ] }
        ],
        cases: [{ student: 'stu-2' }]
    });
    const service = createStudentContextFlags({ models });

    const flags = await service.getFlags({
        schoolId: 'school-1',
        classId: 'class-1',
        academicYear: '2026-2027',
        studentIds: ['stu-1', 'stu-2'],
        dateRange: range
    });

    assert.deepEqual(flags.get('stu-1'), { absences: 2, hasSupportCase: false });
    assert.deepEqual(flags.get('stu-2'), { absences: 0, hasSupportCase: true });
});

test('without a date range no attendance is read, but support cases still are', async () => {
    let attendanceQueried = false;
    const { models } = build({
        onAttendance: () => { attendanceQueried = true; },
        cases: [{ student: 'stu-1' }]
    });
    const service = createStudentContextFlags({ models });

    const flags = await service.getFlags({
        schoolId: 'school-1',
        classId: 'class-1',
        academicYear: '2026-2027',
        studentIds: ['stu-1'],
        dateRange: { startDate: null, endDate: null }
    });

    assert.equal(attendanceQueried, false);
    assert.equal(flags.get('stu-1').hasSupportCase, true);
});

test('an empty roster returns an empty map', async () => {
    const { models } = build();
    const service = createStudentContextFlags({ models });
    const flags = await service.getFlags({ schoolId: 'school-1', classId: 'class-1', studentIds: [] });
    assert.equal(flags.size, 0);
});
