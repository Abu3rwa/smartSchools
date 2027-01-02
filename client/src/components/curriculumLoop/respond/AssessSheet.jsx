import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import curriculumLoopService from '../../../services/curriculumLoopService';
import Sheet from './Sheet';
import QuestionsEditor from './QuestionsEditor';
import StudentPicker from './StudentPicker';
import usePracticeDraft from './usePracticeDraft';
import { sendErrorKey, toQuestions } from './respondModel';
import { CountsNote, NotifyTick, SheetLoadError, SheetLoading, SkillLine } from './SheetParts';

/** A quiz for students with no score on this skill yet. It starts no support. */
const AssessSheet = ({ target, onClose, onSent, onSeeDetails }) => {
    const { t, i18n } = useTranslation('respond');
    const draft = usePracticeDraft({
        scope: target.scope, students: target.students, wantsCheck: false, checkOnly: true
    });
    const [sending, setSending] = useState(false);
    const [failure, setFailure] = useState('');
    const [notify, setNotify] = useState(true);
    const nobody = Boolean(draft.preview) && draft.choices.length === 0;
    const sentCount = draft.choices.filter((student) => student.openCheckSince).length;
    const isReady = Boolean(draft.preview) && !nobody;
    const canSend = isReady && sentCount < draft.choices.length;

    const send = async () => {
        setSending(true);
        setFailure('');
        try {
            const { assignmentId, studentCount } = await curriculumLoopService.assessStudents({
                scope: target.scope,
                payload: {
                    sendKey: draft.sendKey,
                    studentIds: draft.tickedIds,
                    questions: toQuestions(draft.practice),
                    title: t('options.quizTitle', { skill: target.title }),
                    notifyStudents: notify
                }
            });
            onSent({ kind: 'check', assignmentId, studentCount, rounds: [] });
        } catch (error) {
            setFailure(sendErrorKey(error));
            setSending(false);
        }
    };

    let label = t('send', { count: draft.ticked.length });
    if (sending) label = t('sending');
    else if (draft.problem) label = t(`wait.${draft.problem}`);

    return (
        <Sheet
            title={t('assess.title')}
            subtitle={<SkillLine target={target} onSeeDetails={onSeeDetails} need={t('assess.need', { count: target.students.length })} />}
            changed={draft.changed}
            busy={sending}
            onClose={onClose}
            testId="assess"
            actions={canSend && (
                <button type="button" className="rs-btn primary" onClick={send} disabled={sending || Boolean(draft.problem)}>{label}</button>
            )}
        >
            {draft.loading && <SheetLoading />}
            {draft.error && <SheetLoadError onRetry={draft.retry} />}
            {nobody && <div className="rs-box"><b>{t('practice.nobodyTitle')}</b>{t('practice.nobodyText')}</div>}
            {isReady && (
                <>
                    {canSend && (
                        <>
                            <p>{t('assess.text')}</p>
                            <CountsNote textKey="quiz.countsAssess" />
                        </>
                    )}
                    <StudentPicker
                        students={draft.choices}
                        onTick={draft.tick}
                        onTickAll={draft.tickAll}
                        locale={i18n.resolvedLanguage || i18n.language}
                        hint={sentCount > 0 ? t('assess.sentText') : t('assess.ticked')}
                    />
                </>
            )}
            {canSend && (
                <>
                    <QuestionsEditor
                        title={t('question.check')}
                        entries={draft.practice}
                        onChange={draft.setPractice}
                        onAdd={draft.addToPractice}
                        onBlocked={draft.setBlocked}
                        scope={target.scope}
                        studentIds={draft.tickedIds}
                        subject={draft.preview.subject}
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

export default AssessSheet;
