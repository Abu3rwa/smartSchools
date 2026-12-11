import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReportGeneratorUrl } from './reportGeneratorHandoff.js';

test('the gradebook handoff carries the student, month and academic year', () => {
    const url = buildReportGeneratorUrl({
        studentId: 'student-1',
        selectedMonth: 11,
        academicYear: '2025-2026'
    });
    assert.equal(
        url,
        '/portal/reports/generator?student=student-1&month=11&academicYear=2025-2026'
    );
});

test('an invalid month is omitted instead of guessing a range', () => {
    for (const month of [0, 13, null, undefined, '11', 2.5]) {
        const url = buildReportGeneratorUrl({ studentId: 's', selectedMonth: month });
        assert.ok(!url.includes('month='), `month ${month} must not be sent`);
    }
    assert.equal(buildReportGeneratorUrl({ studentId: 's', selectedMonth: 12 }),
        '/portal/reports/generator?student=s&month=12');
});

test('the handoff is a path on the current origin, not an absolute URL', () => {
    assert.ok(buildReportGeneratorUrl({}).startsWith('/portal/'));
    assert.equal(buildReportGeneratorUrl({}), '/portal/reports/generator');
});
