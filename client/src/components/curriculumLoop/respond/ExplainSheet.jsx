import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import curriculumLoopService from '../../../services/curriculumLoopService';
import Sheet from './Sheet';
import ReportQuizSheet from './ReportQuizSheet';
import useAloudQuestions from './useAloudQuestions';
import useMistakes from './useMistakes';
import { answerView, createKey, sendErrorKey } from './respondModel';
import { SheetLoadError, SheetLoading, SkillLine } from './SheetParts';

const MISTAKES_SHOWN = 3;
const NOTE_LENGTH = 300;

const MistakeLines = ({ mistakes, name, t }) => {
    if (mistakes.error) {
        return (
            <p className="rs-problem">
                {t('mistakes.failed')} <button type="button" className="rs-link" onClick={mistakes.retry}>{t('retry')}</button>
            </p>
        );
    }
    if (!mistakes.data) return <p className="rs-hint" role="status">{t('mistakes.loading')}</p>;
    if (mistakes.data.mistakes.length === 0) return <p className="rs-hint">{t('explain.onlyTotals')}</p>;
    return (
        <ul className="rs-mistakes">
            {mistakes.data.mistakes.slice(0, MISTAKES_SHOWN).map((mistake) => (
                <li key={mistake.ref}>
                    <bdi>{mistake.question}</bdi>
                    {mistake.choices.map((choice) => (
                        <span key={choice.text}>{t('question.soloChose', { name, text: choice.text })}</span>
                    ))}
                    {mistake.correctAnswer && <span className="right">{t('explain.rightAnswer', { text: mistake.correctAnswer })}</span>}
                </li>
            ))}
        </ul>
    );
};

/** The choices to read out, and the right one behind "Show the answer". */
const AloudAnswer = ({ question, t }) => {
    const { choices, answers } = answerView(question);
    const inWords = (choice) => (choice.isWord ? t(`words.${choice.text}`) : choice.text);
    const right = choices.length > 0 ? choices.filter((choice) => choice.right).map(inWords) : answers;
    return (
        <>
            {choices.length > 0 && <p className="rs-hint"><bdi>{choices.map(inWords).join(' · ')}</bdi></p>}
            <details className="rs-more">
                <summary>{t('explain.showAnswer')}</summary>
                <p className="rs-answer">{t('question.answer')} <b><bdi>{right.join('; ')}</bdi></b></p>
            </details>
        </>
    );
};

const AloudQuestions = ({ aloud, name, t }) => (
    <section className="rs-section" aria-label={t('explain.ask')}>
        <h3><span>{t('explain.ask')}</span></h3>
        {aloud.loading && <SheetLoading />}
        {aloud.error && <SheetLoadError onRetry={aloud.retry} />}
        {aloud.entries.length > 0 && (
            <>
                <ol className="rs-aloud">
                    {aloud.entries.map(({ key, question }) => (
                        <li key={key}>
                            {question.passageText && <details className="rs-more"><summary>{t('explain.seeText')}</summary><p><bdi>{question.passageText}</bdi></p></details>}
                            <p><bdi>{question.questionText}</bdi></p>
                            <AloudAnswer question={question} t={t} />
                        </li>
                    ))}
                </ol>
                <p className="rs-hint">{t('explain.notInQuiz')}</p>
            </>
        )}
        {aloud.isReady && aloud.entries.length === 0 && (
            <>
                <p className="rs-hint">{t('explain.noQuestions')}</p>
                <button type="button" className="rs-btn small" onClick={aloud.write} disabled={aloud.writing}>
                    {aloud.writing ? t('wait.writing') : t('explain.write', { name })}
                </button>
                {aloud.writeFailed && <p className="rs-problem" role="alert">{t('explain.writeFailed')}</p>}
            </>
        )}
    </section>
);

/**
 * Help given in person, for one student and one skill. Nothing is saved until
 * Got it or Not yet; closing the window before that leaves no trace.
 */
const ExplainSheet = ({ target, onClose, onSent, onSaved, onSeeDetails, onGivePractice }) => {
    const { t } = useTranslation('respond');
    const { scope, student } = target;
    const { name } = student;
    const studentIds = useMemo(() => [student.id], [student.id]);
    const mistakes = useMistakes({ scope, studentIds });
    const aloud = useAloudQuestions({ scope, studentIds, roundId: target.roundId });
    const [note, setNote] = useState('');
    // One key for each answer, so a second press never records the same help twice.
    const [keys] = useState(() => ({ got_it: createKey(), not_yet: createKey() }));
    const [saving, setSaving] = useState('');
    const [failure, setFailure] = useState('');
    const [saved, setSaved] = useState(null);

    const { load } = mistakes;
    useEffect(() => load(), [load]);

    const save = async (result) => {
        setSaving(result);
        setFailure('');
        try {
            setSaved(await curriculumLoopService.recordInPersonHelp({
                scope,
                payload: {
                    sendKey: keys[result],
                    studentId: student.id,
                    result,
                    asked: aloud.entries.map((entry) => entry.question.questionText),
                    ...(note.trim() ? { note: note.trim() } : {})
                }
            }));
            onSaved();
        } catch (error) {
            setFailure(sendErrorKey(error));
        } finally {
            setSaving('');
        }
    };

    if (saved?.result === 'got_it') {
        return (
            <ReportQuizSheet
                target={{ ...target, students: [student], roundId: saved.roundId }}
                saved={t('explain.gotItSaved', { name })}
                cancelLabel={t('explain.later')}
                onClose={onClose}
                onSent={onSent}
                onSeeDetails={onSeeDetails}
            />
        );
    }

    const subtitle = <SkillLine target={target} onSeeDetails={onSeeDetails} need={<bdi>{name}</bdi>} />;
    if (saved) {
        return (
            <Sheet
                title={t('explain.notYetTitle')}
                subtitle={subtitle}
                cancelLabel={t('explain.doneForNow')}
                onClose={onClose}
                testId="explain-not-yet"
                actions={<button type="button" className="rs-btn primary" onClick={() => onGivePractice()}>{t('practice.title')}</button>}
            >
                <p className="rs-saved" role="status">{t('explain.notYetSaved', { name })}</p>
                <p>{t('explain.notYetText')}</p>
            </Sheet>
        );
    }

    return (
        <Sheet
            title={t('explain.title')}
            subtitle={subtitle}
            summary={t('explain.summary')}
            changed={Boolean(note.trim())}
            busy={Boolean(saving)}
            onClose={onClose}
            testId="explain-in-person"
            actions={(
                <div className="rs-answers-two">
                    <button type="button" className="rs-btn big" onClick={() => save('not_yet')} disabled={Boolean(saving)}>
                        {saving === 'not_yet' ? t('explain.saving') : t('explain.notYet')}
                    </button>
                    <button type="button" className="rs-btn big primary" onClick={() => save('got_it')} disabled={Boolean(saving)}>
                        {saving === 'got_it' ? t('explain.saving') : t('explain.gotIt')}
                    </button>
                </div>
            )}
        >
            <section className="rs-section" aria-label={t('explain.wrong', { name })}>
                <h3><span>{t('explain.wrong', { name })}</span></h3>
                <MistakeLines mistakes={mistakes} name={name} t={t} />
            </section>
            <AloudQuestions aloud={aloud} name={name} t={t} />
            <details className="rs-more">
                <summary>{t('explain.addNote')}</summary>
                <label>
                    <span className="rs-hint">{t('explain.noteHint')}</span>
                    <textarea className="rs-input" rows={2} dir="auto" maxLength={NOTE_LENGTH} value={note} onChange={(event) => setNote(event.target.value)} />
                </label>
            </details>
            {failure && <div className="rs-box error" role="alert"><b>{t('explain.notSaved')}</b>{t(`failed.${failure}`)}</div>}
        </Sheet>
    );
};

export default ExplainSheet;
