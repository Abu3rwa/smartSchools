import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import curriculumLoopService from '../../../services/curriculumLoopService';
import Sheet from './Sheet';
import QuestionsEditor from './QuestionsEditor';
import StudentPicker from './StudentPicker';
import TeachingEditor from './TeachingEditor';
import WhoJoins from './WhoJoins';
import usePracticeDraft from './usePracticeDraft';
import { decisionFor, defaultLanguage, exampleText, sendErrorKey, toQuestions } from './respondModel';
import { SheetLoadError, SheetLoading, SkillLine } from './SheetParts';

const LESSON_SIZE = Object.freeze({ practiceCount: 5, recheckCount: 0 });

/** A live lesson for the students who need this skill. Saving tells nobody. */
const LiveSheet = ({ target, onClose, onSent, onSeeDetails }) => {
    const { t, i18n } = useTranslation('respond');
    const locale = i18n.resolvedLanguage || i18n.language;
    const draft = usePracticeDraft({
        scope: target.scope, students: target.students, wantsCheck: false, sizes: LESSON_SIZE, tickAll: true, purpose: 'lesson'
    });
    const [edited, setEdited] = useState(null);
    const [writing, setWriting] = useState(false);
    const example = draft.preview?.example;
    // The class reads the slides, so they follow the subject, not the teacher's screen.
    const language = defaultLanguage(draft.preview?.subject);
    const teaching = edited || { explanation: '', example: exampleText(example, i18n.getFixedT(language, 'respond')) };
    const [onlyChosen, setOnlyChosen] = useState(target.decision !== 'whole_class');
    const [saving, setSaving] = useState(false);
    const [failure, setFailure] = useState('');
    const [audienceChanged, setAudienceChanged] = useState(false);

    const save = async () => {
        setSaving(true);
        setFailure('');
        try {
            const result = await curriculumLoopService.saveSupportLesson({
                scope: target.scope,
                payload: {
                    sendKey: draft.sendKey,
                    studentIds: draft.tickedIds,
                    onlyChosen,
                    decision: onlyChosen ? decisionFor({ suggested: target.decision, studentCount: draft.ticked.length }) : 'whole_class',
                    explanation: teaching.explanation.trim(),
                    example: teaching.example.trim(),
                    questions: toQuestions(draft.practice),
                    title: t('teach.lessonTitle', { skill: target.title }),
                    language
                }
            });
            onSent({ kind: 'lesson', rounds: [result], studentCount: result.studentCount });
        } catch (error) {
            setFailure(sendErrorKey(error));
            setSaving(false);
        }
    };

    const nobody = Boolean(draft.preview) && draft.choices.length === 0;
    const isReady = Boolean(draft.preview) && !nobody;
    const canJoin = draft.ticked.filter((student) => student.hasAccount !== false);
    const problem = draft.problem
        || (onlyChosen && canJoin.length === 0 ? 'noAccounts' : '')
        || (writing ? 'writingTeaching' : '')
        || (teaching.explanation.trim() ? '' : 'addExplanation');
    let saveLabel = t('live.save');
    if (saving) saveLabel = t('live.saving');
    else if (problem) saveLabel = t(`wait.${problem}`);

    return (
        <Sheet
            title={t('live.title')}
            subtitle={<SkillLine target={target} onSeeDetails={onSeeDetails} />}
            summary={isReady && t('live.summary')}
            changed={draft.changed || audienceChanged || Boolean(edited) || writing}
            busy={saving}
            onClose={onClose}
            testId="live-lesson"
            actions={isReady && (
                <button type="button" className="rs-btn primary" onClick={save} disabled={saving || Boolean(problem)}>{saveLabel}</button>
            )}
        >
            {draft.loading && <SheetLoading />}
            {draft.error && <SheetLoadError onRetry={draft.retry} />}
            {nobody && <div className="rs-box"><b>{t('practice.nobodyTitle')}</b>{t('practice.nobodyText')}</div>}
            {isReady && (
                <>
                    <WhoJoins
                        onlyChosen={onlyChosen}
                        onChange={(value) => {
                            setAudienceChanged(true);
                            setOnlyChosen(value);
                        }}
                        chosen={canJoin}
                        chosenCount={draft.ticked.length}
                        classSize={target.classSize}
                    />
                    <StudentPicker students={draft.choices} onTick={draft.tick} onTickAll={draft.tickAll} locale={locale} forLesson />
                    <TeachingEditor
                        teaching={teaching}
                        onChange={setEdited}
                        writing={writing}
                        onWriting={setWriting}
                        scope={target.scope}
                        studentIds={draft.tickedIds}
                        language={language}
                    />
                    <QuestionsEditor
                        scope={target.scope}
                        studentIds={draft.tickedIds}
                        subject={draft.preview.subject}
                        soloName={draft.ticked.length === 1 ? draft.ticked[0].name : ''}
                        avoid={example ? [example.questionText, ...draft.avoid] : draft.avoid}
                        disabled={draft.ticked.length === 0}
                        title={t('live.questions')}
                        entries={draft.practice}
                        onChange={draft.setPractice}
                        onAdd={draft.addToPractice}
                        onBlocked={draft.setBlocked}
                        missing={draft.missing}
                        hint={t('question.hint')}
                    />
                    <p className="rs-hint">{t('live.slides')}</p>
                    {failure && (
                        <div className="rs-box error" role="alert"><b>{t('live.failed')}</b>{t(`failed.${failure}`)}</div>
                    )}
                </>
            )}
        </Sheet>
    );
};

export default LiveSheet;
