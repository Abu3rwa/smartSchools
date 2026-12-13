import test from 'node:test';
import assert from 'node:assert/strict';
import { collectAssignmentResources, dueDayEndsAt, formatNumber, getSafeUrl } from './assignmentDetailPresentation.js';

const DAY_MS = 24 * 60 * 60 * 1000;

test('a due date stays open for its whole day, not until it begins', () => {
  const end = dueDayEndsAt('2026-11-20T00:00:00.000Z');
  assert.equal(end, Date.parse('2026-11-20T00:00:00.000Z') + DAY_MS - 1);
  assert.ok(end > Date.parse('2026-11-20T12:00:00.000Z'), 'still open at noon');
  assert.ok(end < Date.parse('2026-11-21T00:00:00.000Z'), 'closed at the next day');
  assert.equal(dueDayEndsAt(null), null);
  assert.equal(dueDayEndsAt('not-a-date'), null);
});

test('resources combine external links, Drive files and uploaded files', () => {
  const resources = collectAssignmentResources({
    links: [
      { _id: 'l1', type: 'external_url', title: 'Study guide', url: 'https://example.com/guide' },
      { _id: 'l2', type: 'practice_objective', title: 'Objective', url: '' },
      { _id: 'l3', type: 'external_url', title: 'Unsafe', url: 'javascript:alert(1)' }
    ],
    driveAttachments: [
      { fileId: 'f1', fileName: 'Slides', webViewLink: 'https://drive.google.com/file/d/f1/view' }
    ],
    attachments: [
      { _id: 'a1', fileName: 'worksheet.pdf', url: 'https://files.example.com/w.pdf' }
    ]
  });

  assert.deepEqual(resources.map((resource) => resource.title), [
    'Study guide',
    'Objective',
    'Slides',
    'worksheet.pdf'
  ]);
  assert.equal(resources[1].url, '', 'an in-app reference has no URL to open');
  assert.ok(resources.filter((resource) => resource.url).every((resource) => resource.url.startsWith('https://')));
});

test('the same URL is listed once and credentialed URLs are rejected', () => {
  const resources = collectAssignmentResources({
    links: [
      { _id: 'l1', type: 'external_url', title: 'Guide', url: 'https://example.com/guide' },
      { _id: 'l2', type: 'external_url', title: 'Same guide', url: 'https://example.com/guide' }
    ],
    driveAttachments: [
      { fileId: 'f1', fileName: 'Private', webViewLink: 'https://user:pass@example.com/doc' }
    ]
  });

  assert.equal(resources.length, 1);
  assert.equal(getSafeUrl('https://user:pass@example.com/doc'), null);
});

test('formatNumber shows scores in the page locale and blanks empty values', () => {
  assert.equal(formatNumber(10, 'en-GB'), '10');
  assert.equal(formatNumber(2.5, 'en-GB'), '2.5');
  assert.equal(formatNumber('', 'en-GB'), '');
  assert.equal(formatNumber(null, 'en-GB'), '');
  assert.equal(formatNumber(undefined, 'en-GB'), '');
  // Arabic reads Arabic-Indic digits, matching the results page.
  assert.equal(formatNumber(3, 'ar-EG'), '٣');
});
