import { useState } from 'react';
import curriculumLoopService from '../../../services/curriculumLoopService';

/**
 * Undo for practice that was sent. Once a student has started, the teacher is
 * asked first. Answers are kept, and students who finished keep the practice.
 */
const useSentActions = ({ sent, onChanged }) => {
    const [step, setStep] = useState('sent');
    const [startedCount, setStartedCount] = useState(0);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState('');

    const run = async (name, task) => {
        setBusy(true);
        setFailed('');
        try {
            await task();
            onChanged();
        } catch (error) {
            setFailed(error?.response?.data?.code === 'RESPOND_LESSON_USED' ? 'lessonUsed' : name);
        } finally {
            setBusy(false);
        }
    };
    const withdraw = (closeForOthers) => run('undo', async () => {
        const results = [];
        for (const { roundId } of sent.rounds) {
            results.push(await curriculumLoopService.withdrawPractice({ roundId, closeForOthers }));
        }
        const kept = results.filter((result) => !result.undone);
        setStartedCount(Math.max(0, ...kept.map((result) => result.startedCount)));
        if (closeForOthers) setStep('closed');
        else if (kept.length === 0) setStep('undone');
        else setStep(kept.some((result) => result.othersCount > 0) ? 'started' : 'allStarted');
    });
    const addCheck = () => run('check', async () => {
        for (const round of sent.rounds.filter((entry) => entry.checkAsked && !entry.checkSent)) {
            await curriculumLoopService.addQuickCheck({ roundId: round.roundId, questions: round.check, title: round.checkTitle });
        }
        setStep('checkAdded');
    });

    return { step, startedCount, busy, failed, withdraw, addCheck };
};

export default useSentActions;
