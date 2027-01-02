import { useCallback, useEffect, useMemo, useState } from 'react';
import curriculumLoopService from '../../../services/curriculumLoopService';
import {
    createKey,
    missingCount,
    sendProblem,
    shareOut,
    splitReady,
    toAssessChoices,
    toQuestions,
    toQuizChoices,
    toStudentChoices
} from './respondModel';

const NOTHING = [];

/** How many questions each part starts with. A quiz has enough that one mistake does not decide it. */
const sizesFrom = ({ practiceCount, quizCount }, checkOnly) => (checkOnly
    ? { practiceCount: quizCount, recheckCount: 0 }
    : { practiceCount, recheckCount: quizCount });

/**
 * One practice being prepared for one skill: who gets it and which questions.
 * Nothing is saved until `send`. The send key stays the same for this window, so
 * a second try can never create a second practice. With `checkOnly` the questions
 * are a quiz.
 */
const usePracticeDraft = ({ scope, students, wantsCheck, sizes = null, tickAll = false, roundId = '', purpose = '', checkOnly = false }) => {
    const [attempt, setAttempt] = useState(0);
    const [loaded, setLoaded] = useState({ attempt: -1, preview: null, error: false });
    const [choices, setChoices] = useState(NOTHING);
    const [practice, setPractice] = useState(NOTHING);
    const [check, setCheck] = useState(NOTHING);
    const [changed, setChanged] = useState(false);
    const [blocked, setBlocked] = useState('');
    const [checkBlocked, setCheckBlocked] = useState('');
    const [sendKey] = useState(createKey);

    useEffect(() => {
        let cancelled = false;
        curriculumLoopService.getRespondPreview({ scope, studentIds: students.map((student) => student.id), roundId, purpose })
            .then((preview) => {
                if (cancelled) return;
                const { practiceCount, recheckCount } = sizes || sizesFrom(preview.defaults, checkOnly);
                const ready = splitReady({
                    questions: preview.readyQuestions,
                    practiceTarget: practiceCount,
                    checkTarget: preview.checkLimitReached ? 0 : recheckCount,
                    checkOnly
                });
                const toChoices = checkOnly ? toAssessChoices : toStudentChoices;
                setChoices(purpose === 'quiz' ? toQuizChoices({ students, preview }) : toChoices({ students, preview, tickAll }));
                setPractice(ready.practice);
                setCheck(ready.check);
                setLoaded({ attempt, preview, error: false });
            })
            .catch(() => { if (!cancelled) setLoaded({ attempt, preview: null, error: true }); });
        return () => { cancelled = true; };
    }, [scope, students, attempt, sizes, tickAll, roundId, purpose, checkOnly]);

    const isCurrent = loaded.attempt === attempt;
    const preview = isCurrent ? loaded.preview : null;
    const checkAllowed = Boolean(preview) && !preview.checkLimitReached;
    const usesCheck = wantsCheck && checkAllowed;
    const targets = sizes || (preview && sizesFrom(preview.defaults, checkOnly));
    const practiceTarget = targets?.practiceCount || 0;
    const checkTarget = usesCheck ? targets.recheckCount : 0;

    const ticked = useMemo(() => choices.filter((student) => student.ticked), [choices]);
    const tickedIds = useMemo(() => ticked.map((student) => student.id), [ticked]);
    const avoid = useMemo(
        () => [...practice, ...check].map((entry) => entry.question.questionText),
        [practice, check]
    );

    const change = (apply) => (value) => {
        setChanged(true);
        apply(value);
    };

    const addToPractice = (added, { replace = false } = {}) => {
        const shared = shareOut({ added, practice: replace ? [] : practice, check, practiceTarget, checkTarget });
        setChanged(true);
        setPractice(shared.practice);
        setCheck(shared.check);
    };
    const addToCheck = (added, { replace = false } = {}) => {
        setChanged(true);
        setCheck(replace ? added : [...check, ...added]);
    };

    const send = useCallback(({ decision, sessionType, dueDate, title, checkTitle, notifyStudents }) => curriculumLoopService.sendPractice({
        scope,
        payload: {
            sendKey,
            studentIds: tickedIds,
            decision,
            practice: toQuestions(practice),
            check: usesCheck ? toQuestions(check) : [],
            sessionType,
            dueDate: dueDate || null,
            title,
            checkTitle,
            notifyStudents
        }
    }), [scope, sendKey, tickedIds, practice, check, usesCheck]);

    return {
        sendKey,
        loading: !isCurrent,
        error: isCurrent && loaded.error,
        retry: useCallback(() => setAttempt((value) => value + 1), []),
        preview,
        choices,
        ticked,
        tickedIds,
        practice,
        check,
        avoid,
        checkAllowed,
        usesCheck,
        practiceTarget,
        checkTarget,
        missing: missingCount({ practice, check, practiceTarget, checkTarget }),
        changed: changed || Boolean(blocked) || Boolean(checkBlocked),
        problem: sendProblem({
            tickedCount: ticked.length, practice, check, wantsCheck: usesCheck, blocked, checkBlocked
        }),
        setPractice: change(setPractice),
        setCheck: change(setCheck),
        addToPractice,
        addToCheck,
        setBlocked,
        setCheckBlocked,
        tick: (studentId, isTicked) => {
            setChanged(true);
            setChoices((list) => list.map((student) => (student.id === studentId ? { ...student, ticked: isTicked } : student)));
        },
        tickAll: (isTicked) => {
            setChanged(true);
            setChoices((list) => list.map((student) => ({ ...student, ticked: isTicked && !student.openCheckSince })));
        },
        send
    };
};

export default usePracticeDraft;
