import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import curriculumLoopService from '../../../services/curriculumLoopService';
import Sheet from './Sheet';
import QuestionsEditor from './QuestionsEditor';
import usePracticeDraft from './usePracticeDraft';
import { sendErrorKey, toQuestions } from './respondModel';
import { SheetLoadError, SheetLoading, SkillLine } from './SheetParts';

const CHECK_ONLY = { practiceCount: 4, recheckCount: 0 };

/** A quick check for students who already finished their practice. */
const CheckSheet = ({ target, onClose, onSent, onSeeDetails }) => {
    const { t } = useTranslation('respond');
    const draft = usePracticeDraft({
        scope: target.scope, students: target.students, wantsCheck: false, sizes: CHECK_ONLY, tickAll: true,
        roundId: target.roundId, checkOnly: true
    });
    const [sending, setSending] = useState(false);
    const [failure, setFailure] = useState('');
    const isReady = Boolean(draft.preview) && draft.checkAllowed;

    const send = async () => {
        setSending(true);
        setFailure('');
        try {
            await curriculumLoopService.addQuickCheck({
                roundId: target.roundId,
                questions: toQuestions(draft.practice),
                title: t('options.checkTitle', { skill: target.title })
            });
            onSent({ kind: 'check', studentCount: draft.ticked.length, rounds: [{ roundId: target.roundId }] });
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
            title={t('check.title')}
            subtitle={<SkillLine target={target} onSeeDetails={onSeeDetails} need={t('check.round', { count: target.students.length })} />}
            changed={draft.changed}
            busy={sending}
            onClose={onClose}
            testId="quick-check"
            actions={isReady && (
                <button type="button" className="rs-btn primary" onClick={send} disabled={sending || Boolean(draft.problem)}>{label}</button>
            )}
        >
            {draft.loading && <SheetLoading />}
            {draft.error && <SheetLoadError onRetry={draft.retry} />}
            {draft.preview && !draft.checkAllowed && <div className="rs-box"><b>{t('check.limitTitle')}</b>{t('options.checkLimit')}</div>}
            {isReady && (
                <>
                    <p>{t('check.text')}</p>
                    {draft.checkShortOfNew && <p className="rs-hint" role="note">{t('question.seenInSkillpath')}</p>}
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
                        missing={draft.missing}
                        hint={t('question.hint')}
                    />
                    {failure && <div className="rs-box error" role="alert"><b>{t('failed.title')}</b>{t(`failed.${failure}`)}</div>}
                </>
            )}
        </Sheet>
    );
};

export default CheckSheet;
