import { useCallback, useEffect, useRef, useState } from 'react';
import {
    accentPlaybackKey,
    getAccentPlayback,
    playUrl,
    playWithFallback,
    resolvePlaybackVoice
} from '../../../utils/voicePlayback';

/**
 * Sound for the spelling pages. A generated clip plays first; the browser's
 * own voice is the only fallback, and a message says when it was used.
 */
const useSpellingAudio = (t) => {
    const [audioPlaying, setAudioPlaying] = useState(false);
    const [playingKey, setPlayingKey] = useState(null);
    const [voiceNotice, setVoiceNotice] = useState('');
    const activeAudioRef = useRef(null);

    const finishPlayback = useCallback(() => {
        activeAudioRef.current = null;
        setAudioPlaying(false);
        setPlayingKey(null);
    }, []);

    const stop = useCallback(() => {
        const active = activeAudioRef.current;
        activeAudioRef.current = null;
        active?.pause?.();
        setAudioPlaying(false);
        setPlayingKey(null);
    }, []);

    useEffect(() => () => activeAudioRef.current?.pause?.(), []);

    // The accent picks the browser voice language ("en-GB" by default).
    const speakWithBrowser = useCallback((word, lang = 'en-GB', accent = null) => {
        const text = String(word || '').trim();
        const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
        if (activeAudioRef.current) {
            const active = activeAudioRef.current;
            activeAudioRef.current = null;
            active.pause();
        }
        if (!text) {
            finishPlayback();
            return;
        }
        if (!synth || typeof window.SpeechSynthesisUtterance !== 'function') {
            finishPlayback();
            setVoiceNotice(t('browserVoiceUnavailable'));
            return;
        }
        synth.cancel();
        const utterance = new window.SpeechSynthesisUtterance(text);
        utterance.lang = lang;
        utterance.rate = 0.9;
        utterance.onend = finishPlayback;
        utterance.onerror = finishPlayback;
        activeAudioRef.current = { pause: () => synth.cancel() };
        setPlayingKey(accent ? accentPlaybackKey(word, accent) : null);
        setAudioPlaying(true);
        synth.speak(utterance);
    }, [finishPlayback, t]);

    // The chosen voice (or a generated clip) first; the browser voice if it fails.
    const speakWord = useCallback((word, audio, voiceId) => {
        const voice = resolvePlaybackVoice(audio, voiceId);
        if (!voice) {
            speakWithBrowser(word);
            return;
        }
        activeAudioRef.current?.pause?.();
        setPlayingKey(null);
        setAudioPlaying(true);
        const { handle } = playWithFallback({
            url: voice.url,
            playDefault: () => speakWithBrowser(word),
            onFallback: () => setVoiceNotice(t('browserVoiceFallback')),
            onEnded: finishPlayback
        });
        activeAudioRef.current = { pause: handle.cancel };
    }, [finishPlayback, speakWithBrowser, t]);

    // US or UK for one word: its stored clip when there is one, else the browser voice.
    const playWordAccent = useCallback((word, accent, audio = null) => {
        const target = getAccentPlayback(audio, accent);
        if (!target.url) {
            speakWithBrowser(word, target.lang, target.accent);
            return;
        }
        activeAudioRef.current?.pause?.();
        setPlayingKey(accentPlaybackKey(word, target.accent));
        setAudioPlaying(true);
        const { handle } = playWithFallback({
            url: target.url,
            playDefault: () => speakWithBrowser(word, target.lang, target.accent),
            onFallback: () => setVoiceNotice(t('browserVoiceFallback')),
            onEnded: finishPlayback
        });
        activeAudioRef.current = { pause: handle.cancel };
    }, [finishPlayback, speakWithBrowser, t]);

    const playExample = useCallback((url) => {
        activeAudioRef.current?.pause?.();
        setPlayingKey(null);
        setAudioPlaying(true);
        const handle = playUrl(url, {
            onEnded: finishPlayback,
            onFail: () => {
                finishPlayback();
                setVoiceNotice(t('exampleUnavailable'));
            }
        });
        activeAudioRef.current = { pause: handle.cancel };
    }, [finishPlayback, t]);

    return { audioPlaying, playingKey, voiceNotice, setVoiceNotice, speakWord, playWordAccent, playExample, stop };
};

export default useSpellingAudio;
