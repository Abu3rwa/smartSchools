import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Sheet from './Sheet';
import QuestionsEditor from './QuestionsEditor';
import StudentPicker from './StudentPicker';
import { MoreOptions, PracticeTypeAndDue, QuickCheckOption } from './PracticeOptions';
import usePracticeDraft from './usePracticeDraft';
import usePracticeOptions from './usePracticeOptions';
import { decisionFor, optionsSummary, sendErrorKey, toQuestions } from './respondModel';
import { SheetLoadError, SheetLoading, SkillLine } from './SheetParts';

/** Give practice: students, questions and options on one page, sent with one button. */
const PracticeSheet = ({ target, onClose, onSent, onSeeDetails }) => {
    const { t, i18n } = useTranslation('respond');
    const locale = i18n.resolvedLanguage || i18n.language;
    const { options, change, changed, remember } = usePracticeOptions();
    const draft = usePracticeDraft({ scope: target.scope, students: target.students, wantsCheck: options.wantsCheck });
    const [sending, setSending] = useState(false);
    const [failure, setFailure] = useState('');

    const autoTitle = t('options.autoTitle', { skill: target.title });
    const checkTitle = t('options.checkTitle', { skill: target.title });
    const send = async () => {
        setSending(true);
        setFailure('');
        try {
            const result = await draft.send({
                ...options,
                title: options.title.trim() || autoTitle,
                checkTitle,
                decision: decisionFor({ suggested: target.decision, studentCount: draft.ticked.length })
            });
            remember();
            onSent({ rounds: [{ ...result, checkTitle, check: toQuestions(draft.check) }], studentCount: result.studentCount });
        } catch (error) {
            setFailure(sendErrorKey(error));
            setSending(false);
        }
    };

    const nobody = Boolean(draft.preview) && draft.choices.length === 0;
    const isReady = Boolean(draft.preview) && !nobody;
    const soloName = draft.ticked.length === 1 ? draft.ticked[0].name : '';
    const forBoth = draft.usesCheck && draft.check.length < draft.checkTarget && draft.practice.length < draft.practiceTarget;
    const editor = {
        scope: target.scope, studentIds: draft.tickedIds, subject: draft.preview?.subject, soloName, avoid: draft.avoid,
        disabled: draft.ticked.length === 0
    };

    let sendLabel = t('send', { count: draft.ticked.length });
    if (sending) sendLabel = t('sending');
    else if (isReady && draft.problem) sendLabel = t(`wait.${draft.problem}`);
    else if (failure) sendLabel = t('retry');

    return (
        <Sheet
            title={t('practice.title')}
            subtitle={<SkillLine target={target} onSeeDetails={onSeeDetails} />}
            summary={isReady && optionsSummary({ options, usesCheck: draft.usesCheck, locale, t })}
            changed={changed || draft.changed}
            busy={sending}
            onClose={onClose}
            testId="give-practice"
            actions={isReady && (
                <button type="button" className="rs-btn primary" onClick={send} disabled={sending || Boolean(draft.problem)}>{sendLabel}</button>
            )}
        >
            {draft.loading && <SheetLoading />}
            {draft.error && <SheetLoadError onRetry={draft.retry} />}
            {nobody && <div className="rs-box"><b>{t('practice.nobodyTitle')}</b>{t('practice.nobodyText')}</div>}
            {isReady && (
                <>
                    <StudentPicker students={draft.choices} onTick={draft.tick} onTickAll={draft.tickAll} locale={locale} />
                    <QuestionsEditor
                        {...editor}
                        title={t('question.practice')}
                        entries={draft.practice}
                        onChange={draft.setPractice}
                        onAdd={draft.addToPractice}
                        onBlocked={draft.setBlocked}
                        missing={draft.missing}
                        writeNote={forBoth ? t('add.forBoth', { practice: draft.practiceTarget, check: draft.checkTarget }) : ''}
                        hint={draft.practice.some((entry) => entry.source === 'ready') ? t('question.readyHint') : t('question.hint')}
                    />
                    <PracticeTypeAndDue options={options} onChange={change} />
                    <QuickCheckOption
                        options={options}
                        onChange={change}
                        allowed={draft.checkAllowed}
                        limitText={t('options.checkLimit')}
                    >
                        <details className="rs-more" open={draft.check.length === 0 || undefined}>
                            <summary>{t('options.seeCheck', { count: draft.check.length })}</summary>
                            {draft.checkShortOfNew && <p className="rs-hint" role="note">{t('question.seenInSkillpath')}</p>}
                            <QuestionsEditor
                                {...editor}
                                title={t('question.check')}
                                entries={draft.check}
                                onChange={draft.setCheck}
                                onAdd={draft.addToCheck}
                                onBlocked={draft.setCheckBlocked}
                                missing={Math.max(0, draft.checkTarget - draft.check.length)}
                            />
                        </details>
                    </QuickCheckOption>
                    <MoreOptions options={options} onChange={change} titleHint={autoTitle} />
                    {failure && (
                        <div className="rs-box error" role="alert"><b>{t('failed.title')}</b>{t(`failed.${failure}`)}</div>
                    )}
                </>
            )}
        </Sheet>
    );
};

export default PracticeSheet;
