import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeCategoryKey, resolveInAppCategory } from './assignmentCategory.js';

const categories = [
    { key: 'classwork', label: 'Classwork', labelAr: 'عمل صفي' },
    { key: 'quiz', label: 'Quiz', labelAr: 'اختبار قصير' }
];

test('normalizes category keys the same way the server does', () => {
    assert.equal(normalizeCategoryKey('  Midterm-Exam '), 'midterm_exam');
    assert.equal(normalizeCategoryKey(null), '');
});

test('the assignment type category is used when the draft has none', () => {
    assert.deepEqual(
        resolveInAppCategory({ typeCategory: 'quiz', storedCategory: '', categories }),
        { key: 'quiz', label: 'Quiz', labelAr: 'اختبار قصير', isActive: true, declared: true }
    );
});

test('an older draft keeps its stored category over the type category', () => {
    const resolved = resolveInAppCategory({
        typeCategory: 'quiz',
        storedCategory: 'Homework',
        categories
    });
    assert.equal(resolved.key, 'homework');
    assert.equal(resolved.isActive, false);
    assert.equal(resolved.declared, true);
});

test('a type without a mapped category resolves to no category', () => {
    const resolved = resolveInAppCategory({ typeCategory: '', storedCategory: '', categories });
    assert.equal(resolved.key, '');
    assert.equal(resolved.isActive, false);
    // Not declared means the server default still applies, so the form must not block.
    assert.equal(resolved.declared, false);
});
