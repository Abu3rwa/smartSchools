import { useCallback, useEffect, useRef, useState } from 'react';
import curriculumLoopService from '../../../services/curriculumLoopService';
import { defaultLanguage, pickAloud, seenTexts, toEntries } from './respondModel';

const WRITE_COUNT = 4;
const NOTHING = [];

/**
 * A few questions to ask one student aloud, from the ready ones. AI writes new
 * ones only when the teacher asks for it.
 */
const useAloudQuestions = ({ scope, studentIds, roundId = '' }) => {
    const [attempt, setAttempt] = useState(0);
    const [loaded, setLoaded] = useState({ attempt: -1, preview: null, error: false });
    const [entries, setEntries] = useState(NOTHING);
    const [writing, setWriting] = useState(false);
    const [writeFailed, setWriteFailed] = useState(false);
    const alive = useRef(true);

    useEffect(() => {
        alive.current = true;
        return () => { alive.current = false; };
    }, []);

    useEffect(() => {
        let cancelled = false;
        curriculumLoopService.getRespondPreview({ scope, studentIds, roundId, purpose: 'in_person' })
            .then((preview) => {
                if (cancelled) return;
                setEntries(pickAloud({
                    questions: preview.readyQuestions,
                    quizCount: preview.defaults.quizCount,
                    seen: seenTexts(preview.seenInSkillpath)
                }));
                setLoaded({ attempt, preview, error: false });
            })
            .catch(() => { if (!cancelled) setLoaded({ attempt, preview: null, error: true }); });
        return () => { cancelled = true; };
    }, [scope, studentIds, roundId, attempt]);

    const isCurrent = loaded.attempt === attempt;
    const preview = isCurrent ? loaded.preview : null;

    const write = async () => {
        setWriting(true);
        setWriteFailed(false);
        try {
            const { questions } = await curriculumLoopService.writeQuestions({
                scope,
                studentIds,
                count: WRITE_COUNT,
                language: defaultLanguage(preview.subject),
                avoid: preview.readyQuestions.map((question) => question.questionText)
            });
            if (alive.current) setEntries(toEntries(questions, 'ai'));
        } catch {
            if (alive.current) setWriteFailed(true);
        } finally {
            if (alive.current) setWriting(false);
        }
    };

    return {
        entries: isCurrent ? entries : NOTHING,
        loading: !isCurrent,
        error: isCurrent && loaded.error,
        retry: useCallback(() => setAttempt((value) => value + 1), []),
        isReady: Boolean(preview),
        write,
        writing,
        writeFailed
    };
};

export default useAloudQuestions;
