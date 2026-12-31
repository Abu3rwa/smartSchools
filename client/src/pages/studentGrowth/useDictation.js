import { useCallback, useEffect, useRef, useState } from 'react';
import { privateSpeechSupport } from '../behavior/BehaviorManagementPage/privateDictation';

const browserSpeech = () => window.SpeechRecognition || window.webkitSpeechRecognition;

/**
 * Speech for the note box. A note already marked as a problem keeps Behavior's
 * rule: speech stays on the device, or the teacher types.
 */
export const useDictation = ({ language, onText, onEnd }) => {
    const [listening, setListening] = useState(false);
    const [problem, setProblem] = useState('');
    const speech = useRef(null);
    const handlers = useRef({ onText, onEnd });
    useEffect(() => { handlers.current = { onText, onEnd }; }, [onText, onEnd]);
    const drop = useCallback(() => {
        const current = speech.current;
        speech.current = null;
        if (!current) return;
        current.onend = null;
        current.onresult = null;
        current.onerror = null;
        current.abort();
    }, []);
    useEffect(() => drop, [drop]);

    const start = async ({ onDevice = false } = {}) => {
        setProblem('');
        const code = language.startsWith('ar') ? 'ar-EG' : 'en-US';
        let Recognition = browserSpeech();
        if (onDevice) {
            const support = await privateSpeechSupport(code);
            if (!support.available) return setProblem('private');
            Recognition = support.Recognition;
        }
        if (!Recognition) return setProblem('unsupported');
        const recognition = new Recognition();
        if (onDevice) recognition.processLocally = true;
        recognition.lang = code;
        recognition.continuous = true;
        recognition.interimResults = false;
        let heard = '';
        recognition.onresult = (event) => {
            for (let index = event.resultIndex; index < event.results.length; index += 1) {
                if (!event.results[index].isFinal) continue;
                const words = event.results[index][0].transcript.trim();
                heard = `${heard} ${words}`.trim();
                handlers.current.onText(words);
            }
        };
        recognition.onerror = (event) => setProblem(event.error === 'not-allowed' ? 'denied' : 'failed');
        recognition.onend = () => {
            speech.current = null;
            setListening(false);
            if (heard) handlers.current.onEnd();
        };
        try {
            recognition.start();
            speech.current = recognition;
            setListening(true);
        } catch {
            setProblem('failed');
        }
    };
    const stop = () => speech.current?.stop();
    return { listening, problem, start, stop };
};
