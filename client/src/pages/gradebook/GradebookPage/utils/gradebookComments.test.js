import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCommentsText, cleanComment, formatAssessmentDate } from './gradebookComments.js';

const partsOfSpeech = { title: 'Parts of speech', date: '2026-12-14T10:00:00', marks: 8.5, maxMarks: 10, remarks: 'Good work. Check your adverbs.' };
const commaPower = { title: 'Comma Power', date: '2026-12-15T10:00:00', marks: 7, maxMarks: 10, remarks: 'Remember the comma after "yes" and "no".' };

test('comments are copied oldest first, one per line, with no marks', () => {
    assert.equal(
        buildCommentsText({ assessments: [commaPower, partsOfSpeech] }),
        '14 Dec 2026 – Parts of speech: Good work. Check your adverbs.\n'
        + '15 Dec 2026 – Comma Power: Remember the comma after "yes" and "no".'
    );
});

test('assessments without a comment add nothing', () => {
    const silent = [{ ...partsOfSpeech, remarks: undefined }, { ...commaPower, remarks: ' <p>&nbsp;</p> ' }];
    assert.equal(buildCommentsText({ assessments: silent }), '');
    assert.equal(buildCommentsText({ assessments: [] }), '');
    assert.equal(buildCommentsText({ assessments: [...silent, commaPower] }).split('\n').length, 1);
});

test('HTML, entities and stray spacing are cleaned out of a comment', () => {
    assert.equal(cleanComment('<p>Good&nbsp;<b>wor</b>k.</p>\n\n<p>Check   your adverbs.<br>Read &amp; revise.</p>'), 'Good work. Check your adverbs. Read & revise.');
    assert.equal(cleanComment('&lt;b&gt;Neat&lt;/b&gt; writing\u200b'), 'Neat writing');
    assert.equal(cleanComment('Well done<style>p{color:red}</style><script>alert(1)</script>'), 'Well done');
    assert.equal(cleanComment('Remember that 5 < 7 and 9 > 2'), 'Remember that 5 < 7 and 9 > 2');
    assert.equal(cleanComment(null), '');
});

test('behaviour points are not copied, other brackets are', () => {
    assert.equal(
        buildCommentsText({ assessments: [{ ...partsOfSpeech, remarks: 'Active participation (+2); Incomplete classwork (-1); See page 4 (part 2)' }] }),
        '14 Dec 2026 – Parts of speech: Active participation; Incomplete classwork; See page 4 (part 2)'
    );
});

test('a missing title or date still gives a readable line', () => {
    assert.equal(buildCommentsText({ assessments: [{ ...partsOfSpeech, title: '' }], untitledLabel: 'Untitled' }), '14 Dec 2026 – Untitled: Good work. Check your adverbs.');
    assert.equal(buildCommentsText({ assessments: [{ title: 'Quiz', remarks: 'Neat.' }] }), 'Quiz: Neat.');
    assert.equal(formatAssessmentDate('not a date'), '');
    assert.equal(formatAssessmentDate('2026-12-14T10:00:00', 'ar'), '14 ديسمبر 2026');
});
