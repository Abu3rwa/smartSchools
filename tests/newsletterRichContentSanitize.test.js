import test from 'node:test';
import assert from 'node:assert/strict';

import { sanitizeRichContent } from '../services/newsletterTemplateRenderer.js';

test('newsletter rich content keeps formatting but loses anything that runs', () => {
    const html = sanitizeRichContent(
        '<p style="color:red">Hi <b>there</b><img src="x" onerror="alert(1)"><script>alert(2)</script>'
        + '<a href="javascript:alert(3)">link</a></p>'
    );

    assert.match(html, /<p style="color:red;">Hi <b>there<\/b>/);
    assert.doesNotMatch(html, /onerror|<script|alert\(2\)|javascript:/i);
});
