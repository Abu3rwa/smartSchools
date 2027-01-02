import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import curriculumLoopService from '../../../services/curriculumLoopService';
import Sheet from './Sheet';
import QuestionsEditor from './QuestionsEditor';
import StudentPicker from './StudentPicker';
import usePracticeDraft from './usePracticeDraft';
import { sendErrorKey, toQuestions } from './respondModel';
import { CountsNote, NotifyTick, SheetLoadError, SheetLoading, SkillLine } from './SheetParts';

/**
 * The quiz that finishes support. Questions are ready, so when they are fine it
 * takes one press. `saved` is the line above it right after "Got it".
 */
const ReportQuizSheet = ({ target, saved = '', cancelLabel = '', onClose, onSent, onSeeDetails }) => {
    const { t, i18n } = useTranslation('respond');
    const { students, roundId } = target;
    const draft = usePracticeDraft({ scope: target.scope, students, wantsCheck: false, roundId, purpose: 'quiz', checkOnly: true });
    const [sending, setSending] = useState(false);
    const [failure, setFailure] = useState('');
    const [notify, setNotify] = useState(true);
    const isLimited = Boolean(draft.preview) && draft.choices.length === 0;
    const isReady = Boolean(draft.preview) && !isLimited;
    const leftOut = isReady ? students.length - draft.choices.length : 0;

    const send = async () => {
        setSending(true);
        setFailure('');
        try {
            const { assignmentId, studentCount } = await curriculumLoopService.sendReportQuiz({
                roundId,
                payload: {
                    sendKey: draft.sendKey,
                    studentIds: draft.tickedIds,
                    questions: toQuestions(draft.practice),
                    title: t('options.quizTitle', { skill: target.title }),
                    notifyStudents: notify
                }
            });
            onSent({
                kind: 'check', assignmentId, studentCount, rounds: [],
                studentName: draft.ticked.length === 1 ? draft.ticked[0].name : ''
            });
        } catch (error) {
            setFailure(sendErrorKey(error));
            setSending(false);
        }
    };

    let label = t('quiz.send');
    if (sending) label = t('sending');
    else if (draft.problem) label = t(`wait.${draft.problem}`);

    return (
        <Sheet
            title={t('quiz.title')}
            subtitle={(
                <SkillLine
                    target={target}
                    onSeeDetails={onSeeDetails}
                    need={students.length === 1 ? <bdi>{students[0].name}</bdi> : t('quiz.canTake', { count: students.length })}
                />
            )}
            cancelLabel={cancelLabel}
            changed={draft.changed}
            busy={sending}
            onClose={onClose}
            testId="report-quiz"
            actions={isReady && (
                <button type="button" className="rs-btn primary" onClick={send} disabled={sending || Boolean(draft.problem)}>{label}</button>
            )}
        >
            {saved && <p className="rs-saved" role="status">{saved}</p>}
            {draft.loading && <SheetLoading />}
            {draft.error && <SheetLoadError onRetry={draft.retry} />}
            {isLimited && <div className="rs-box"><b>{t('quiz.limitTitle')}</b>{t('quiz.limitText')}</div>}
            {isReady && (
                <>
                    <CountsNote />
                    {students.length > 1 || draft.choices.some((student) => !student.hasAccount) ? (
                        <StudentPicker
                            students={draft.choices}
                            onTick={draft.tick}
                            onTickAll={draft.tickAll}
                            locale={i18n.resolvedLanguage || i18n.language}
                            hint={t('quiz.ticked')}
                            noAccountKey="noAccountQuiz"
                        />
                    ) : null}
                    {leftOut > 0 && <p className="rs-hint">{t('quiz.leftOut', { count: leftOut })}</p>}
                    <QuestionsEditor
                        title={t('question.practice')}
                        entries={draft.practice}
                        onChange={draft.setPractice}
                        onAdd={draft.addToPractice}
                        onBlocked={draft.setBlocked}
                        scope={target.scope}
                        studentIds={draft.tickedIds}
                        subject={draft.preview.subject}
                        soloName={draft.ticked.length === 1 ? draft.ticked[0].name : ''}
                        avoid={draft.avoid}
                        disabled={draft.ticked.length === 0}
                        missing={draft.missing}
                        hint={t('question.hint')}
                    />
                    <NotifyTick checked={notify} onChange={setNotify} />
                    {failure && <div className="rs-box error" role="alert"><b>{t('failed.title')}</b>{t(`failed.${failure}`)}</div>}
                </>
            )}
        </Sheet>
    );
};

export default ReportQuizSheet;
