/**
 * Speech in and out. Audio is used once and discarded: the transcript is stored
 * on the session, the recording never is.
 */
import logger from '../utils/logger.js';

const timeoutMs = () => Number(process.env.OPENAI_TIMEOUT_MS) || 120000;
// One hung clip must not freeze a whole turn, so speech has its own shorter ceiling.
const speechTimeoutMs = () => Number(process.env.VOICE_TTS_TIMEOUT_MS) || 25000;
const baseUrl = () => String(process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
const apiKey = () => process.env.OPENAI_API_KEY;

const fail = (message, statusCode = 502, code = 'VOICE_SPEECH_FAILED', reason = '') =>
    Object.assign(new Error(message), { statusCode, code, ...(reason ? { reason } : {}) });

/** Why the AI company said no, in one word that is safe to show. Its own message stays in the log. */
export const refusalReason = (status, error = {}) => {
    const detail = `${error?.code || ''} ${error?.type || ''}`;
    if (/insufficient_quota|billing/i.test(detail)) return 'no_money';
    if (status === 401) return 'bad_key';
    if (status === 403 || status === 404 || /model_not_found/i.test(detail)) return 'no_model';
    if (status === 429 || status >= 500) return 'busy';
    return 'refused';
};
const connectionReason = (error) => (error?.name === 'TimeoutError' ? 'too_slow' : 'no_connection');

const extensionFor = (mimeType = '') => {
    if (/wav/i.test(mimeType)) return 'wav';
    if (/mpeg|mp3/i.test(mimeType)) return 'mp3';
    if (/mp4|m4a|aac/i.test(mimeType)) return 'm4a';
    if (/ogg/i.test(mimeType)) return 'ogg';
    return 'webm';
};

/** One recording in, one transcript out. An empty or missed recording is a 422, not a silent pass. */
export const transcribeAudio = async ({
    buffer,
    mimeType = 'audio/webm',
    model = 'gpt-4o-mini-transcribe',
    language = 'en',
    timeoutMs: requestedTimeoutMs = timeoutMs()
} = {}) => {
    const key = apiKey();
    if (!key) {
        logger.error('voice_speech_not_configured', { model });
        throw fail('The voice tutor is not set up yet. Ask your teacher or the school office.', 422, 'VOICE_NOT_CONFIGURED');
    }
    if (!Buffer.isBuffer(buffer) || !buffer.length) {
        throw fail('The recording was empty. Hold the button and say it again.', 422);
    }

    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mimeType }), `answer.${extensionFor(mimeType)}`);
    form.append('model', model);
    form.append('language', language);

    let response;
    try {
        response = await fetch(`${baseUrl()}/audio/transcriptions`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}` },
            body: form,
            signal: AbortSignal.timeout(requestedTimeoutMs)
        });
    } catch (error) {
        logger.warn('voice_transcribe_failed', { message: error?.message });
        throw fail('The tutor could not hear that. Try again.');
    }

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        logger.warn('voice_transcribe_rejected', { status: response.status, message: payload?.error?.message });
        throw fail('The tutor could not hear that. Try again.');
    }
    const text = String(payload?.text || '').trim();
    if (!text) throw fail("I didn't catch that. Hold the button and say it again.", 422);
    return { text };
};

const transcriptWords = (payload) => (Array.isArray(payload?.words) ? payload.words : [])
    .map((word) => ({
        word: String(word?.word || '').trim(),
        start: Number(word?.start),
        end: Number(word?.end)
    }))
    .filter((word) => word.word && Number.isFinite(word.start) && Number.isFinite(word.end));

const transcriptSegments = (payload) => (Array.isArray(payload?.segments) ? payload.segments : [])
    .map((segment) => ({
        text: String(segment?.text || '').trim(),
        start: Number(segment?.start),
        end: Number(segment?.end),
        no_speech_prob: Number(segment?.no_speech_prob)
    }));

/**
 * Fluency needs word timings for pauses and karaoke highlighting, so it pins
 * whisper-1 (`verbose_json` is the only response with `words`). No prompt: the
 * passage as a prompt makes the model hear words the student did not say.
 */
export const transcribeWithWordTimes = async ({
    buffer,
    mimeType = 'audio/webm',
    language = 'en'
} = {}) => {
    const model = 'whisper-1';
    const key = apiKey();
    if (!key) {
        logger.error('voice_speech_not_configured', { model });
        throw fail('Reading practice is not set up yet. Ask your teacher or the school office.', 422, 'VOICE_NOT_CONFIGURED');
    }
    if (!Buffer.isBuffer(buffer) || !buffer.length) {
        throw fail('The recording was empty. Try again.', 422);
    }

    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mimeType }), `reading.${extensionFor(mimeType)}`);
    form.append('model', model);
    form.append('language', language);
    form.append('response_format', 'verbose_json');
    form.append('timestamp_granularities[]', 'word');
    form.append('timestamp_granularities[]', 'segment');
    form.append('temperature', '0');

    let response;
    try {
        response = await fetch(`${baseUrl()}/audio/transcriptions`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}` },
            body: form,
            signal: AbortSignal.timeout(timeoutMs())
        });
    } catch (error) {
        logger.warn('voice_transcribe_failed', { message: error?.message, model });
        throw fail('The reading could not be checked just now. Try again.', 502, 'VOICE_SPEECH_FAILED', connectionReason(error));
    }

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        logger.warn('voice_transcribe_rejected', { status: response.status, message: payload?.error?.message, model });
        throw fail('The reading could not be checked just now. Try again.', 502, 'VOICE_SPEECH_FAILED', refusalReason(response.status, payload?.error));
    }

    return {
        text: String(payload?.text || '').trim(),
        words: transcriptWords(payload),
        segments: transcriptSegments(payload),
        duration: Number(payload?.duration) || 0,
        model
    };
};

const CACHE_LIMIT = 40;
const CACHE_TTL_MS = 60 * 60 * 1000;
// The cache holds MP3 bytes, so entries alone are not enough: cap the total memory too.
const cacheMaxBytes = () => Number(process.env.VOICE_SPEECH_CACHE_BYTES) || 64 * 1024 * 1024;
const speechCache = new Map();
let cachedBytes = 0;

const cacheGet = (key) => {
    const hit = speechCache.get(key);
    if (!hit) return null;
    if (Date.now() - hit.at > CACHE_TTL_MS) {
        speechCache.delete(key);
        cachedBytes -= hit.bytes;
        return null;
    }
    return hit.value;
};

const cacheDrop = (key) => {
    const hit = speechCache.get(key);
    if (!hit) return;
    speechCache.delete(key);
    cachedBytes -= hit.bytes;
};

const cacheSet = (key, value) => {
    cacheDrop(key);
    const bytes = value.buffer.length;
    // A single clip larger than the budget is returned but never cached.
    if (bytes > cacheMaxBytes()) return;
    speechCache.set(key, { at: Date.now(), value, bytes });
    cachedBytes += bytes;
    while (speechCache.size > CACHE_LIMIT || cachedBytes > cacheMaxBytes()) {
        const oldest = speechCache.keys().next().value;
        if (oldest === undefined) break;
        cacheDrop(oldest);
    }
};

/** Test seam: the cache is process-wide, so a test can read and reset it. */
export const speechCacheStats = () => ({ entries: speechCache.size, bytes: cachedBytes, maxBytes: cacheMaxBytes() });
export const clearSpeechCache = () => {
    speechCache.clear();
    cachedBytes = 0;
};

/** The spoken reply as MP3 bytes. Repeated text costs nothing the second time. */
export const synthesizeSpeech = async ({
    text,
    model = 'gpt-4o-mini-tts',
    voice = 'alloy',
    instructions = ''
} = {}) => {
    const spoken = String(text || '').trim();
    const direction = String(instructions || '').trim();
    const key = `speech|${model}|${voice}|${direction}|${spoken}`;
    const cached = cacheGet(key);
    if (cached) return cached;
    if (!apiKey()) {
        logger.error('voice_speech_not_configured', { model });
        throw fail('The voice tutor is not set up yet. Ask your teacher or the school office.', 422, 'VOICE_NOT_CONFIGURED');
    }
    if (!spoken) throw fail('There is nothing to read.', 400);

    let response;
    try {
        response = await fetch(`${baseUrl()}/audio/speech`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${apiKey()}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model,
                voice,
                input: spoken,
                response_format: 'mp3',
                ...(direction ? { instructions: direction } : {})
            }),
            signal: AbortSignal.timeout(speechTimeoutMs())
        });
    } catch (error) {
        logger.warn('voice_speech_failed', { message: error?.message });
        throw fail('The tutor could not speak just now. Try again.', 502, 'VOICE_SPEECH_FAILED', connectionReason(error));
    }

    if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        logger.warn('voice_speech_rejected', { status: response.status, message: payload?.error?.message });
        throw fail('The tutor could not speak just now. Try again.', 502, 'VOICE_SPEECH_FAILED', refusalReason(response.status, payload?.error));
    }

    const value = {
        buffer: Buffer.from(await response.arrayBuffer()),
        contentType: 'audio/mpeg'
    };
    cacheSet(key, value);
    return value;
};

const toDataUri = ({ contentType, buffer }) => `data:${contentType};base64,${buffer.toString('base64')}`;

/** A provider hiccup gets one retry; missing config or empty text never will. */
export const synthesizeWithRetry = async (options) => {
    try {
        return await synthesizeSpeech(options);
    } catch (error) {
        if (error?.statusCode === 400 || error?.statusCode === 422) throw error;
        return synthesizeSpeech(options);
    }
};

/**
 * One clip per board part. Clips are synthesized in parallel, so a four-part
 * turn costs one provider round-trip of latency rather than four. If the batch
 * still fails after the retry, the caller falls back to a single full clip.
 */
export const synthesizeSpeechSegments = async ({ segments = [], model, voice } = {}) => {
    return Promise.all(segments.map(async (segment) => {
        const speech = await synthesizeWithRetry({ text: segment.text, model, voice });
        return {
            kind: segment.kind,
            ...(Number.isInteger(segment.index) ? { index: segment.index } : {}),
            audio: toDataUri(speech)
        };
    }));
};

/** Speech runs about 2.5 words a second; used to price a spoken reply. */
export const estimateSpeechSeconds = (text) => {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
    return Math.round((words / 2.5) * 10) / 10;
};
