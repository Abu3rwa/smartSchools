import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { estimateSpeechSeconds, refusalReason, synthesizeSpeech, synthesizeSpeechSegments, transcribeAudio, transcribeWithWordTimes } from '../services/voiceSpeech.js';

const withEnv = async (values, run) => {
    const previous = {};
    for (const [key, value] of Object.entries(values)) {
        previous[key] = process.env[key];
        process.env[key] = value;
    }
    try {
        return await run();
    } finally {
        for (const [key, value] of Object.entries(previous)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    }
};

const withFetch = async (fake, run) => {
    const original = globalThis.fetch;
    globalThis.fetch = fake;
    try {
        return await run();
    } finally {
        globalThis.fetch = original;
    }
};

test('a spoken reply is priced from about 2.5 words a second', () => {
    assert.equal(estimateSpeechSeconds(''), 0);
    assert.equal(estimateSpeechSeconds('one two three four five'), 2);
    assert.equal(estimateSpeechSeconds('word '.repeat(50)), 20);
});

test('an empty recording is rejected before any provider is contacted', async () => {
    await withEnv({ OPENAI_API_KEY: 'test-key' }, async () => {
        await withFetch(() => { throw new Error('fetch must not run'); }, async () => {
            await assert.rejects(
                transcribeAudio({ buffer: Buffer.alloc(0) }),
                (error) => error.statusCode === 422
            );
        });
    });
});

test('a missing provider key tells the student the tutor is not set up', async () => {
    await withEnv({ OPENAI_API_KEY: '' }, async () => {
        await withFetch(() => { throw new Error('fetch must not run'); }, async () => {
            await assert.rejects(
                transcribeAudio({ buffer: Buffer.from('audio') }),
                (error) => error.code === 'VOICE_NOT_CONFIGURED'
                    && error.statusCode === 422
                    && /not set up yet/.test(error.message)
            );
        });
    });
});

test('a transcript comes back trimmed', async () => {
    await withEnv({ OPENAI_API_KEY: 'test-key' }, async () => {
        await withFetch(async (url) => {
            assert.match(String(url), /\/audio\/transcriptions$/);
            return new globalThis.Response(JSON.stringify({ text: '  the nile flooded  ' }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' }
            });
        }, async () => {
            const result = await transcribeAudio({ buffer: Buffer.from('audio'), mimeType: 'audio/webm' });
            assert.deepEqual(result, { text: 'the nile flooded' });
        });
    });
});

test('a failed transcription never returns a guess', async () => {
    await withEnv({ OPENAI_API_KEY: 'test-key' }, async () => {
        await withFetch(async () => new globalThis.Response(JSON.stringify({ error: { message: 'bad' } }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' }
        }), async () => {
            await assert.rejects(
                transcribeAudio({ buffer: Buffer.from('audio') }),
                (error) => error.statusCode === 502
            );
        });
    });
});

test('speech is fetched once and then served from the cache', async () => {
    let calls = 0;
    await withEnv({ OPENAI_API_KEY: 'test-key' }, async () => {
        await withFetch(async () => {
            calls += 1;
            return new globalThis.Response(new Uint8Array([1, 2, 3]), { status: 200 });
        }, async () => {
            const first = await synthesizeSpeech({ text: 'A sentence read aloud once.' });
            const second = await synthesizeSpeech({ text: 'A sentence read aloud once.' });
            assert.equal(calls, 1);
            assert.equal(first.contentType, 'audio/mpeg');
            assert.deepEqual([...second.buffer], [1, 2, 3]);
        });
    });
});

test('nothing to read is a 400, not an empty audio file', async () => {
    await withEnv({ OPENAI_API_KEY: 'test-key' }, async () => {
        await withFetch(() => { throw new Error('fetch must not run'); }, async () => {
            await assert.rejects(
                synthesizeSpeech({ text: '   ' }),
                (error) => error.statusCode === 400
            );
        });
    });
});

test('pronunciation instructions are sent, and a different instruction is a different clip', async () => {
    const bodies = [];
    await withEnv({ OPENAI_API_KEY: 'test-key' }, async () => {
        await withFetch(async (_url, options) => {
            bodies.push(JSON.parse(options.body));
            return new globalThis.Response(new Uint8Array([1]), { status: 200 });
        }, async () => {
            await synthesizeSpeech({ text: 'Instruction cache probe.', voice: 'fable', instructions: 'Say only the word.' });
            await synthesizeSpeech({ text: 'Instruction cache probe.', voice: 'fable', instructions: 'Say only the word.' });
            await synthesizeSpeech({ text: 'Instruction cache probe.', voice: 'fable', instructions: 'Say it slowly.' });
        });
    });
    assert.equal(bodies.length, 2);
    assert.equal(bodies[0].instructions, 'Say only the word.');
    assert.equal(bodies[0].response_format, 'mp3');
});

test('every board part gets its own clip, synthesized together', async () => {
    let calls = 0;
    await withEnv({ OPENAI_API_KEY: 'test-key' }, async () => {
        await withFetch(async (_url, options) => {
            calls += 1;
            const input = JSON.parse(options.body).input;
            return new globalThis.Response(new Uint8Array([input.length]), { status: 200 });
        }, async () => {
            const clips = await synthesizeSpeechSegments({
                segments: [
                    { kind: 'lead', text: 'Segment lead clip.' },
                    { kind: 'block', index: 0, text: 'Segment block clip.' },
                    { kind: 'followUp', text: 'Segment follow-up clip?' }
                ]
            });
            assert.deepEqual(clips.map((clip) => clip.kind), ['lead', 'block', 'followUp']);
            assert.equal(clips[1].index, 0);
            assert.equal(calls, 3);
            assert.ok(clips.every((clip) => clip.audio.startsWith('data:audio/mpeg;base64,')));
        });
    });
});

test('a segment is retried once before the batch gives up', async () => {
    let attempts = 0;
    await withEnv({ OPENAI_API_KEY: 'test-key' }, async () => {
        await withFetch(async (_url, options) => {
            const input = JSON.parse(options.body).input;
            if (input.includes('retry this segment')) {
                attempts += 1;
                if (attempts === 1) {
                    return new globalThis.Response(JSON.stringify({ error: { message: 'busy' } }), {
                        status: 500,
                        headers: { 'Content-Type': 'application/json' }
                    });
                }
            }
            return new globalThis.Response(new Uint8Array([1]), { status: 200 });
        }, async () => {
            const clips = await synthesizeSpeechSegments({
                segments: [{ kind: 'lead', text: 'Please retry this segment now.' }]
            });
            assert.equal(attempts, 2);
            assert.equal(clips.length, 1);
        });
    });
});

test('a batch that never succeeds rejects so the caller can fall back', async () => {
    await withEnv({ OPENAI_API_KEY: 'test-key' }, async () => {
        await withFetch(async () => new globalThis.Response(JSON.stringify({ error: { message: 'down' } }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' }
        }), async () => {
            await assert.rejects(
                synthesizeSpeechSegments({ segments: [{ kind: 'lead', text: 'This batch always fails loudly.' }] }),
                (error) => error.statusCode === 502
            );
        });
    });
});

test('an MP3 is sent for checking as an MP3, not as a webm recording', async () => {
    let sent;
    await withEnv({ OPENAI_API_KEY: 'test-key' }, () => withFetch(async (url, options) => {
        sent = options.body.get('file');
        return new Response(JSON.stringify({ text: 'Hello', words: [], duration: 1 }), { status: 200 });
    }, () => transcribeWithWordTimes({ buffer: Buffer.from('mp3'), mimeType: 'audio/mpeg' })));
    assert.equal(sent.name, 'reading.mp3');
});

test('a refusal says why in one safe word, and never in the company\'s own words', async () => {
    assert.equal(refusalReason(429, { code: 'insufficient_quota' }), 'no_money');
    assert.equal(refusalReason(429, { code: 'rate_limit_exceeded' }), 'busy');
    assert.equal(refusalReason(401), 'bad_key');
    assert.equal(refusalReason(404, { code: 'model_not_found' }), 'no_model');
    assert.equal(refusalReason(400), 'refused');
    const refuse = async () => new Response(JSON.stringify({ error: { code: 'model_not_found', message: 'secret detail' } }), { status: 404 });
    await withEnv({ OPENAI_API_KEY: 'test-key' }, () => withFetch(refuse, async () => {
        await assert.rejects(synthesizeSpeech({ text: 'A refused voice' }), (error) => error.reason === 'no_model' && !error.message.includes('secret'));
    }));
});
