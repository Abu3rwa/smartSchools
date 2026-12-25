import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Sheet from './Sheet';
import QuestionsEditor from './QuestionsEditor';
import { MoreOptions, PracticeTypeAndDue, QuickCheckOption } from './PracticeOptions';
import usePracticeDraft from './usePracticeDraft';
import usePracticeOptions from './usePracticeOptions';
import { optionsSummary, sendErrorKey, toQuestions } from './respondModel';
import { SheetLoadError, SheetLoading } from './SheetParts';

const MAX_SKILLS = 3;
const SHORT_PRACTICE = { practiceCount: 4, recheckCount: 4 };

/** One skill of the student: its own questions, sent together with the other skills. */
const SkillPractice = ({ need, scope, students, wantsCheck, isOnlySkill, onState, senders, t }) => {
    const skillScope = useMemo(() => ({
        ...scope,
        standardId: need.standardId,
        ...(need.unitKey ? { unitKey: need.unitKey } : {})
    }), [scope, need.standardId, need.unitKey]);
    const [sizes] = useState(isOnlySkill ? null : SHORT_PRACTICE);
    const draft = usePracticeDraft({ scope: skillScope, students, wantsCheck, sizes, tickAll: true });
    const { standardId, title } = need;
    const isLoading = draft.loading;
    const openPractice = draft.choices[0]?.openPracticeSince || null;
    const gone = Boolean(draft.preview) && draft.choices.length === 0;
    let { problem } = draft;
    if (isLoading) problem = 'loading';
    else if (draft.error) problem = 'loadFailed';

    useEffect(() => {
        onState(standardId, { problem, changed: draft.changed });
        return () => onState(standardId, null);
    }, [onState, standardId, problem, draft.changed]);

    const { send, check } = draft;
    useEffect(() => {
        const registry = senders.current;
        registry.set(standardId, async (options) => ({
            ...await send({
                ...options,
                title: t('options.autoTitle', { skill: title }),
                checkTitle: t('options.checkTitle', { skill: title }),
                decision: 'individual'
            }),
            check: toQuestions(check),
            checkTitle: t('options.checkTitle', { skill: title })
        }));
        return () => registry.delete(standardId);
    }, [senders, standardId, title, send, check, t]);

    if (isLoading) return <SheetLoading />;
    if (draft.error) return <SheetLoadError onRetry={draft.retry} />;
    if (gone) return <p className="rs-problem">{t('student.gone')}</p>;

    const editor = {
        scope: skillScope, studentIds: students.map((student) => student.id), subject: draft.preview.subject,
        soloName: students[0].name, avoid: draft.avoid
    };
    const forBoth = draft.usesCheck && draft.check.length < draft.checkTarget && draft.practice.length < draft.practiceTarget;
    const needsQuestions = draft.practice.length === 0 || (draft.usesCheck && draft.check.length === 0);
    return (
        <>
            {openPractice && <p className="rs-note">{t('student.openPractice')}</p>}
            <details className="rs-more" open={needsQuestions || undefined}>
                <summary>
                    {t('student.questions', { practice: draft.practice.length, check: draft.usesCheck ? draft.check.length : 0 })}
                </summary>
                <QuestionsEditor
                    {...editor}
                    title={t('question.practice')}
                    entries={draft.practice}
                    onChange={draft.setPractice}
                    onAdd={draft.addToPractice}
                    onBlocked={draft.setBlocked}
                    missing={draft.missing}
                    writeNote={forBoth ? t('add.forBoth', { practice: draft.practiceTarget, check: draft.checkTarget }) : ''}
                    hint={t('question.hint')}
                />
                {draft.usesCheck && (draft.practice.length > 0 || draft.check.length > 0) && (
                    <QuestionsEditor
                        {...editor}
                        title={t('question.check')}
                        entries={draft.check}
                        onChange={draft.setCheck}
                        onAdd={draft.addToCheck}
                        onBlocked={draft.setCheckBlocked}
                        missing={Math.max(0, draft.checkTarget - draft.check.length)}
                    />
                )}
            </details>
            {wantsCheck && !draft.checkAllowed && <p className="rs-hint">{t('options.checkLimit')}</p>}
        </>
    );
};

// A skill can name its own unit. '' means it is in none, so there is nowhere to save its practice.
const canPractise = (need) => need.unitKey !== '';

/** Everything one student is not there yet on, and one button to help with it. */
const StudentSheet = ({ target, onClose, onSent, onSeeDetails }) => {
    const { t, i18n } = useTranslation('respond');
    const locale = i18n.resolvedLanguage || i18n.language;
    const { options, change, changed, remember } = usePracticeOptions();
    const open = useMemo(() => target.needs.filter((need) => !need.inSupport), [target.needs]);
    const helped = target.needs.filter((need) => need.inSupport);
    const [ticked, setTicked] = useState(() => open.filter(canPractise).slice(0, MAX_SKILLS).map((need) => need.standardId));
    // A skill that was ticked once stays loaded, so unticking it never loses its questions.
    const [opened, setOpened] = useState(ticked);
    const [states, setStates] = useState({});
    const [sent, setSent] = useState([]);
    const [touched, setTouched] = useState(false);
    const [sending, setSending] = useState(false);
    const [failure, setFailure] = useState('');
    const senders = useRef(new Map());
    const students = useMemo(() => [target.student], [target.student]);
    const { name } = target.student;

    const onState = useCallback((standardId, state) => {
        setStates((current) => ({ ...current, [standardId]: state }));
    }, []);
    const toggle = (standardId, isTicked) => {
        setTouched(true);
        if (isTicked && !opened.includes(standardId)) setOpened([...opened, standardId]);
        setTicked((list) => (isTicked ? [...list, standardId] : list.filter((id) => id !== standardId)));
    };

    const finish = (rounds) => {
        remember();
        onSent({ rounds, studentCount: 1, studentName: name });
    };
    const send = async () => {
        setSending(true);
        setFailure('');
        const done = [...sent];
        for (const standardId of ticked) {
            if (done.some((round) => round.standardId === standardId)) continue;
            try {
                done.push({ standardId, ...await senders.current.get(standardId)(options) });
            } catch (error) {
                setSent(done);
                setFailure(sendErrorKey(error));
                setSending(false);
                return;
            }
        }
        finish(done);
    };

    const isSent = (standardId) => sent.some((round) => round.standardId === standardId);
    const waiting = ticked.filter((standardId) => !isSent(standardId));
    const problem = waiting.length === 0
        ? 'chooseSkill'
        : waiting.map((standardId) => (states[standardId] ? states[standardId].problem : 'loading')).find(Boolean) || '';
    const isFull = ticked.length >= MAX_SKILLS;

    let sendLabel = t('student.send', { count: waiting.length, name });
    if (sending) sendLabel = t('sending');
    else if (problem) sendLabel = t(`wait.${problem}`);

    return (
        <Sheet
            title={<bdi>{name}</bdi>}
            subtitle={(
                <>
                    <p>
                        <bdi>{target.className}</bdi>{' · '}<bdi>{target.subjectName}</bdi>{' · '}
                        {t('student.behind', { count: target.needs.length })}
                    </p>
                    {onSeeDetails && <button type="button" className="rs-link" onClick={onSeeDetails}>{t('seeDetails')}</button>}
                </>
            )}
            summary={open.length > 0 && optionsSummary({ options, usesCheck: options.wantsCheck, locale, t })}
            changed={changed || touched || Object.values(states).some((state) => state?.changed)}
            busy={sending}
            onClose={sent.length > 0 ? () => finish(sent) : onClose}
            testId="student-support"
            actions={open.length > 0 && (
                <button type="button" className="rs-btn primary" onClick={send} disabled={sending || Boolean(problem)}>{sendLabel}</button>
            )}
        >
            {target.needs.length === 0 && (
                <div className="rs-box"><b>{t('student.noneTitle')}</b>{t('student.noneText', { name })}</div>
            )}
            {open.length > 0 && (
                <section className="rs-section" aria-label={t('student.needs', { name })}>
                    <h3><span>{t('student.needs', { name })}</span></h3>
                    {open.map((need) => {
                        const isTicked = ticked.includes(need.standardId);
                        return (
                            <div className="rs-card" key={need.standardId}>
                                <label className="rs-tick">
                                    <input
                                        type="checkbox"
                                        checked={isTicked}
                                        disabled={isSent(need.standardId) || sending || !canPractise(need) || (!isTicked && isFull)}
                                        onChange={(event) => toggle(need.standardId, event.target.checked)}
                                    />
                                    <span>
                                        <b><bdi>{need.title}</bdi></b>
                                        {need.again && <small>{t('student.again')}</small>}
                                        {!canPractise(need) && <small>{t('student.noUnit')}</small>}
                                        {isSent(need.standardId) && <small>{t('student.sent')}</small>}
                                    </span>
                                </label>
                                {opened.includes(need.standardId) && !isSent(need.standardId) && (
                                    <div hidden={!isTicked}><SkillPractice
                                        need={need}
                                        scope={target.scope}
                                        students={students}
                                        wantsCheck={options.wantsCheck}
                                        isOnlySkill={open.length === 1}
                                        onState={onState}
                                        senders={senders}
                                        t={t}
                                    /></div>
                                )}
                            </div>
                        );
                    })}
                    <p className="rs-hint">{open.length > MAX_SKILLS ? t('student.limit', { max: MAX_SKILLS }) : t('student.each')}</p>
                </section>
            )}
            {helped.length > 0 && (
                <section className="rs-section" aria-label={t('student.helped')}>
                    <h3><span>{t('student.helped')}</span></h3>
                    <ul className="rs-plain">{helped.map((need) => <li key={need.standardId}><bdi>{need.title}</bdi></li>)}</ul>
                </section>
            )}
            {open.length > 0 && (
                <>
                    <PracticeTypeAndDue options={options} onChange={change} />
                    <QuickCheckOption options={options} onChange={change} allowed />
                    <MoreOptions options={options} onChange={change} />
                    {failure && (
                        <div className="rs-box error" role="alert">
                            <b>{sent.length > 0 ? t('failed.some', { count: sent.length }) : t('failed.title')}</b>
                            {t(`failed.${failure}`)}
                        </div>
                    )}
                </>
            )}
        </Sheet>
    );
};

export default StudentSheet;
