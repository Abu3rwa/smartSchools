import test from 'node:test';
import assert from 'node:assert/strict';
import emailService from '../services/emailService.js';
import { calculateReportDateRange } from '../utils/reportDateRange.js';
import { plannedRecipients } from '../client/src/pages/reports/AdvancedReportGenerator/utils/recipientList.js';
import { plannedRange } from '../client/src/pages/reports/AdvancedReportGenerator/utils/reportDates.js';

// The review step tells the teacher who will be emailed before a draft exists.
// It must name exactly the addresses the server would use.
const teacher = { firstName: 'Test', lastName: 'Teacher', email: 'Teacher@example.test' };
const all = { student: true, mother: true, father: true, guardian: true, teacher: true };
const students = {
  shared: {
    firstName: 'Test', lastName: 'Student A', studentEmail: 'family@example.test',
    parentInfo: { motherName: 'M', motherEmail: ' Family@example.test', fatherName: 'F', fatherEmail: 'family@example.test' }
  },
  separate: {
    firstName: 'Test', lastName: 'Student A', studentEmail: 's@example.test', email: 's2@example.test',
    parentInfo: { motherName: 'M', motherEmail: 'm@example.test', guardianName: 'G', guardianEmail: 'g@example.test' }
  },
  none: { firstName: 'Test', lastName: 'Student A' }
};
const choices = [all, { ...all, mother: false }, { ...all, teacher: false, father: false }, { ...all, student: false, guardian: false }];

test('the review step lists the same people the server would email', () => {
  for (const [name, student] of Object.entries(students)) {
    for (const recipients of choices) {
      const server = emailService.prepareRecipientList({ studentData: student, recipients, teacher });
      const client = plannedRecipients({ student, recipients, teacher }).list;
      const short = (list) => list.map(({ email, type }) => ({ email, type }));
      assert.deepEqual(short(client), short(server), `${name} ${JSON.stringify(recipients)}`);
    }
  }
});

test('ticked roles without an address are named as missing', () => {
  assert.deepEqual(plannedRecipients({ student: students.separate, recipients: all }).missing, ['father']);
});

test('the review step shows the same first and last day the server uses', () => {
  const now = new Date(2026, 10, 24, 9, 30);
  for (const type of ['weekly', 'monthly', 'quarterly', 'yearly']) {
    const server = calculateReportDateRange(type, null, { now });
    const client = plannedRange(type, null, now);
    assert.equal(client.start.toDateString(), server.startDate.toDateString(), type);
    assert.equal(client.end.toDateString(), server.endDate.toDateString(), type);
  }
});
