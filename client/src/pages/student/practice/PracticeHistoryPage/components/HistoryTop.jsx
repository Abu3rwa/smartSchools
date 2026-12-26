import { useTranslation } from 'react-i18next';
import AssessmentKindBadge from '../../../../../components/shared/AssessmentKindBadge';
import StudentTop from '../../../../../components/student/answers/StudentTop';
import { IslandScene } from '../../../../../components/student/question/Scenes';
import { isHiddenStandardKind } from '../../../../../utils/assessmentKind';
import { formatSkillUnderTitle, formatStandardName, formatStudentTitle } from '../../../../../utils/standardLabel';
import { dayText } from '../../../../../utils/studentWork';
import { doneAt } from '../utils/practiceAnswers';

const MARKS = {
    right: <path d="M4 13l5 5L20 6" />,
    partly: <path d="M5 12h14" />,
    again: <path d="M12 3v11M12 20.500v.01" />,
    none: <path d="M12 3v11M12 20.500v.01" />,
    waiting: <path d="M4 12h.01M12 12h.01M20 12h.01" />
};

/** The standard stays out of the title for the kinds that hide it from students. */
const namesOf = (assignment, t) => {
    if (!assignment) return { title: t('history.title') };
    if (isHiddenStandardKind(assignment.assessmentKind)) {
        return { title: assignment.title || t('common:assessmentKinds.unknown'), kind: assignment.assessmentKind };
    }
    const title = formatStudentTitle(assignment.title, assignment.standard) || formatStandardName(assignment.standard);
    return { title: title || t('history.title'), skill: formatSkillUnderTitle(title, assignment.standard) };
};

const Steps = ({ answers, onGo }) => {
    const { t } = useTranslation('studentPractice');
    return (
        <nav className="pah-steps" aria-label={t('history.go')}>
            {answers.map((answer) => (
                <button key={answer.id} type="button" className={`is-${answer.state}`} aria-label={t(`history.state.${answer.state}`, { number: answer.number })} onClick={() => onGo(answer)}>
                    <span>{answer.number}</span>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{MARKS[answer.state]}</svg>
                </button>
            ))}
        </nav>
    );
};

/** The island with the white card: the way back, what this practice was, and a circle for each question. */
const HistoryTop = ({ assignment, isFinished, groups, history, onGo }) => {
    const { t, i18n } = useTranslation(['studentPractice', 'common']);
    const { title, skill, kind } = namesOf(assignment, t);
    const type = assignment?.isQuiz ? 'quiz' : 'practice';
    const day = doneAt(history);
    let about = t(`history.${type}.name`);
    if (assignment && groups && !isFinished) about = t(`history.${type}.open`);
    else if (groups && day) about = t(`history.${type}.done`, { date: dayText(day, i18n.language) });
    return (
        <StudentTop scene={<IslandScene flag="#f59e0b" />}>
            <h1 dir="auto">{title}</h1>
            {kind ? <AssessmentKindBadge kind={kind} /> : null}
            {skill ? <p dir="auto">{skill}</p> : null}
            <p>{about}</p>
            {groups?.marked ? (
                <p className="pah-score">
                    <strong>{groups.right.length}</strong> {t('history.ofRight', { total: groups.marked })}
                </p>
            ) : null}
            {groups ? <Steps answers={groups.answers} onGo={onGo} /> : null}
        </StudentTop>
    );
};

export default HistoryTop;
