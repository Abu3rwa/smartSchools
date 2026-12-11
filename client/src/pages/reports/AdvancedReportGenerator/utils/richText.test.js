import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeDraftHtml, isDraftHtmlEmpty, DRAFT_CONTENT_TAGS } from './richText.js';

test('the editor whitelist matches the eight tags the server stores', () => {
    assert.deepEqual([...DRAFT_CONTENT_TAGS].sort(), ['em', 'h2', 'h3', 'li', 'ol', 'p', 'strong', 'ul']);
});

test('bold and italic survive, including the tags Chrome emits', () => {
    assert.equal(
        sanitizeDraftHtml('<p>Hello <b>world</b> and <i>friends</i></p>'),
        '<p>Hello <strong>world</strong> and <em>friends</em></p>'
    );
});

test('line breaks and pasted blocks become separate paragraphs', () => {
    assert.equal(sanitizeDraftHtml('One<br>Two'), '<p>One</p><p>Two</p>');
    assert.equal(
        sanitizeDraftHtml('<div>Line A</div><div>Line B</div>'),
        '<p>Line A</p><p>Line B</p>'
    );
});

test('scripts are removed with their body, and styles or handlers never survive', () => {
    assert.equal(
        sanitizeDraftHtml('<p>Keep</p><script>alert(1)</script><p>Safe</p>'),
        '<p>Keep</p><p>Safe</p>'
    );
    assert.equal(
        sanitizeDraftHtml('<p style="color:red" onclick="x()">Styled</p><a href="https://evil.test">link</a>'),
        '<p>Styled</p><p>link</p>'
    );
});

test('lists and headings keep one level of structure', () => {
    assert.equal(
        sanitizeDraftHtml('<ul><li>One</li><li><strong>Two</strong></li></ul>'),
        '<ul><li>One</li><li><strong>Two</strong></li></ul>'
    );
    assert.equal(
        sanitizeDraftHtml('<ol><li></li><li>Real</li></ol>'),
        '<ol><li>Real</li></ol>'
    );
    assert.equal(
        sanitizeDraftHtml('<h2>Head <em>note</em></h2><p>Body</p>'),
        '<h2>Head <em>note</em></h2><p>Body</p>'
    );
});

test('bare text is wrapped in a paragraph and escaped', () => {
    assert.equal(sanitizeDraftHtml('Plain & < text'), '<p>Plain &amp; &lt; text</p>');
});

test('empty input and blank blocks are refused instead of saved', () => {
    assert.equal(sanitizeDraftHtml(''), '');
    assert.equal(sanitizeDraftHtml('<p>   </p><p></p>'), '');
    assert.equal(isDraftHtmlEmpty('<p><strong></strong></p>'), true);
    assert.equal(isDraftHtmlEmpty('<p>Words</p>'), false);
});
