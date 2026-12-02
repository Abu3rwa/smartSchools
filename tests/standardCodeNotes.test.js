import assert from 'node:assert/strict';
import test from 'node:test';

import { parseStandardCodesFromNotes } from '../utils/standardCodeNotes.js';

test('reads a Standard: code from a note line', () => {
    assert.deepEqual(
        parseStandardCodesFromNotes('Warm up.\nStandard: ELA.5.L.1.C\nWrap up.'),
        ['ELA.5.L.1.C']
    );
});

test('is case-insensitive and accepts colon variants', () => {
    assert.deepEqual(parseStandardCodesFromNotes('standard: RL.5.2'), ['RL.5.2']);
    assert.deepEqual(parseStandardCodesFromNotes('STANDARD：5.NF.1'), ['5.NF.1']);
});

test('normalizes case and strips trailing punctuation', () => {
    assert.deepEqual(parseStandardCodesFromNotes('Standard: rl.5.2,'), ['RL.5.2']);
    assert.deepEqual(parseStandardCodesFromNotes('Standard: RL.5.2; '), ['RL.5.2']);
});

test('reads and de-duplicates multiple Standard lines in order', () => {
    assert.deepEqual(
        parseStandardCodesFromNotes('Standard: A.1\nStandard: B.2\nStandard: A.1'),
        ['A.1', 'B.2']
    );
});

test('ignores notes with no Standard line', () => {
    assert.deepEqual(parseStandardCodesFromNotes('Just a warm up.'), []);
    assert.deepEqual(parseStandardCodesFromNotes(''), []);
    assert.deepEqual(parseStandardCodesFromNotes(null), []);
});
