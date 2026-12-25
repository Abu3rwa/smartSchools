import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useSelector } from 'react-redux';
import api from '../../../../../config/api';
import { selectUser } from '../../../../../store/slices/authSlice';
import { clearDraft, readDraft, writeDraft } from '../../../../../utils/answerDrafts';
import { createPracticeFlow, signatureOf } from '../utils/practiceFlow';

// The page shows its own message, so no second one pops up.
const post = async (url, body) => (await api.post(url, body, { skipErrorToast: true })).data.data;

/** The place of a draft. A question shown early has no attempt yet, so it is known by its words. */
const placeOf = (studentId, assignmentId, question) => (question.attemptId
    ? { studentId, attemptId: question.attemptId }
    : { studentId, attemptId: `next-${assignmentId}`, question: signatureOf(question) });

/** One practice or quiz, with the answer the student is working on. */
const usePracticeSession = (assignmentId) => {
    const user = useSelector(selectUser);
    const studentId = user?._id || user?.id || '';
    const [flow] = useState(() => createPracticeFlow({
        openQuestion: (options) => post('/practice/generate', { assignmentId, ...options }),
        sendAnswer: (body) => post('/practice/submit', body),
        handIn: () => post('/practice/assessment/finalize', { assignmentId }),
        onServed: (question) => {
            // What was typed before the question had its attempt now belongs to it.
            const early = placeOf(studentId, assignmentId, { ...question, attemptId: '' });
            const typed = readDraft(early);
            if (typed !== null) writeDraft(placeOf(studentId, assignmentId, question), typed);
            clearDraft({ studentId, attemptId: `next-${assignmentId}` });
        },
        onSaved: (attemptId) => clearDraft({ studentId, attemptId })
    }));
    const state = useSyncExternalStore(flow.subscribe, flow.getState);

    const started = useRef(false);
    useEffect(() => {
        if (started.current) return;
        started.current = true;
        flow.open();
    }, [flow]);

    const { question } = state;
    const [typed, setTyped] = useState({ key: null, value: null });
    if (question && typed.key !== question.key) {
        setTyped({ key: question.key, value: readDraft(placeOf(studentId, assignmentId, question)) });
    }
    const answer = question && typed.key === question.key ? typed.value : null;
    const setAnswer = useCallback((value) => {
        const current = flow.getState().question;
        if (!current) return;
        setTyped({ key: current.key, value });
        writeDraft(placeOf(studentId, assignmentId, current), value);
    }, [flow, studentId, assignmentId]);

    return { flow, state, answer, setAnswer };
};

export default usePracticeSession;
