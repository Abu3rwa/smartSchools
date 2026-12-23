import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStandardsCsv, buildStandardsExportFileName, buildStandardsPrintHtml } from './standardsExport.js';
import { parseStandardsImportText } from './standardsPagePresentation.js';
import { paginateStandards } from './standardsPaging.js';

const standard = {
    code: 'ELA.5.L.2.C',
    name: 'Commas, "yes/no" and address',
    description: 'Use a comma (e.g., Yes, thank you).\nAlso\tdirect address.',
    gradeLevel: 5,
    category: 'Language',
    masteryThreshold: 80,
    masteryMinQuestions: 5,
    subject: { _id: 's1', name: 'English Language Arts 5' },
    isActive: false
};

test('an exported CSV can be imported again without losing values', () => {
    const [imported, ...rest] = parseStandardsImportText(buildStandardsCsv([standard]), '', 's1');
    assert.equal(rest.length, 0);
    assert.deepEqual(imported, {
        code: standard.code,
        name: standard.name,
        description: 'Use a comma (e.g., Yes, thank you). Also direct address.',
        gradeLevel: 5,
        category: 'Language',
        masteryThreshold: 80,
        masteryMinQuestions: 5,
        isActive: false,
        subject: 's1'
    });
});

test('the export file name carries the local date', () => {
    assert.equal(buildStandardsExportFileName(new Date(2026, 0, 5)), 'standards-2026-01-05.csv');
});

test('the printed sheet escapes standard text', () => {
    const html = buildStandardsPrintHtml({
        standards: [{ name: '<script>x</script>' }],
        title: 'Standards',
        summary: '1',
        columns: [{ label: 'Name', value: (item) => item.name }]
    });
    assert.ok(html.includes('&lt;script&gt;'));
    assert.ok(!html.includes('<script>'));
});

test('paging splits the list and clamps a page that no longer exists', () => {
    const items = Array.from({ length: 86 }, (_, index) => index);
    assert.deepEqual(paginateStandards(items, 5, 20), { page: 5, totalPages: 5, items: [80, 81, 82, 83, 84, 85] });
    assert.equal(paginateStandards(items.slice(0, 80), 5, 20).page, 4);
    assert.deepEqual(paginateStandards([], 3, 20), { page: 1, totalPages: 1, items: [] });
});
