import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
    HiOutlineBell,
    HiOutlineClipboardCheck,
    HiOutlineDocumentText,
    HiOutlineQuestionMarkCircle,
    HiOutlineUserGroup,
    HiOutlineUsers
} from 'react-icons/hi';
import { toneVar } from '../../constants';
import { formatTime, getInitial } from '../../utils/teacherDashboardPresentation';
import { academicExcellenceLink } from '../../utils/improvementModel';

const AVATAR_LIMIT = 3;

const Panel = ({ icon: Icon, tone, label, children }) => (
    <div className="ti-prep" style={{ '--tone': toneVar(tone) }}>
        <span className="ti-prep-label"><Icon size={16} aria-hidden="true" />{label}</span>
        {children}
    </div>
);

const StudentsPanel = ({ students, onSeveralStandards, t }) => {
    const hidden = students.length - AVATAR_LIMIT;
    return (
        <Panel icon={HiOutlineUsers} tone="pink" label={t('sitWith')}>
            <ul className="ti-sit">
                {students.slice(0, AVATAR_LIMIT).map((student) => (
                    <li key={student.studentId}>
                        <i aria-hidden="true">{getInitial(student.name)}</i>
                        {student.name}
                    </li>
                ))}
            </ul>
            <span className="ti-prep-note">
                {t(onSeveralStandards ? 'severalStandards' : 'oneStandard')}
                {hidden > 0 && ` · ${t('more', { count: hidden })}`}
            </span>
        </Panel>
    );
};

const QuestionPanel = ({ question, t }) => (
    <Panel icon={HiOutlineQuestionMarkCircle} tone="amber" label={t('missedQuestion')}>
        <strong className="ti-prep-question" title={question.text}><bdi>{question.text}</bdi></strong>
        <span className="ti-prep-note strong">
            {t(question.group === 'not_yet' ? 'missedByNotYet' : 'missedByClass', {
                missed: question.missed,
                answered: question.answered
            })}
        </span>
    </Panel>
);

const PracticePanel = ({ practice, t }) => (
    <Panel icon={HiOutlineClipboardCheck} tone="emerald" label={t('practiceGiven')}>
        <strong className="ti-prep-big">
            {t('practiceDone', { done: practice.given - practice.waiting, given: practice.given })}
        </strong>
        <span className="ti-prep-note strong">
            {practice.waiting > 0 ? t('practiceWaiting', { count: practice.waiting }) : t('practiceAllDone')}
        </span>
    </Panel>
);

const PreparationPanels = ({ preparation, t }) => {
    const { students, onSeveralStandards, question, practice } = preparation;
    return (
        <div className="ti-preps">
            {students.length > 0 && (
                <StudentsPanel students={students} onSeveralStandards={onSeveralStandards} t={t} />
            )}
            {question && <QuestionPanel question={question} t={t} />}
            {practice && <PracticePanel practice={practice} t={t} />}
        </div>
    );
};

const statusText = (preparation, t) => {
    if (preparation?.entry.status === 'failed') return t('failed');
    if (preparation?.entry.status === 'no_results') return t('noResults');
    return '';
};

const NextClassCard = ({
    loading,
    next,
    hasClassesToday,
    chosenClass,
    locale,
    preparation,
    preparing,
    openingLesson,
    onOpenLesson,
    onMakeGroup,
    onRemind,
    sendingKey
}) => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.nextClass' });
    const { t: tSchedule } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.todaySchedule' });

    if (loading) {
        return (
            <section className="ti-hero" aria-busy="true">
                <div className="td-sk" style={{ height: 12, width: 160 }} />
                <div className="td-sk" style={{ height: 24, width: '60%', marginTop: 12 }} />
                <div className="td-sk" style={{ height: 12, width: '40%', marginTop: 12 }} />
            </section>
        );
    }

    if (!next) {
        return (
            <section className="ti-hero">
                <h3>{chosenClass ? t('noneForClass', { name: chosenClass }) : tSchedule(hasClassesToday ? 'dayDone' : 'noneToday')}</h3>
                <p className="ti-hero-meta">
                    {chosenClass ? t('noneForClassHint') : tSchedule(hasClassesToday ? 'dayDoneMeta' : 'empty')}
                </p>
                <div className="ti-hero-actions">
                    <Link className="ti-btn primary" to="/portal/lessons">{t('planLessons')}</Link>
                </div>
            </section>
        );
    }

    const { row, live, minutesUntil } = next;
    const room = row.room?.name || row.room;
    const meta = [
        row.startTime && `${formatTime(row.startTime, locale)} – ${formatTime(row.endTime, locale)}`,
        room && `${tSchedule('room')} ${room}`,
        preparation?.entry.unitTitle
    ].filter(Boolean);
    const reminderCount = (preparation?.reminders || [])
        .reduce((sum, reminder) => sum + reminder.studentIds.length, 0);
    const note = statusText(preparation, t);

    return (
        <section className="ti-hero">
            <div className="ti-hero-top">
                <div>
                    <span className="ti-hero-label">{t(live ? 'runningTitle' : 'title')}</span>
                    <h3><bdi>{row.class?.name || '—'}</bdi>{' · '}<bdi>{row.subject?.name || '—'}</bdi></h3>
                    <p className="ti-hero-meta">{meta.map((part) => <bdi key={part}>{part}</bdi>)}</p>
                </div>
                {minutesUntil !== null && (
                    <span className="ti-count">
                        {live ? tSchedule('running') : tSchedule('startsIn', { m: minutesUntil })}
                    </span>
                )}
            </div>

            {preparing && <div className="td-sk ti-preps-loading" />}
            {preparation?.entry.status === 'ready' && <PreparationPanels preparation={preparation} t={t} />}
            {note && <p className="ti-hero-note">{note}</p>}

            <div className="ti-hero-actions">
                <button
                    type="button"
                    className="ti-btn primary"
                    disabled={openingLesson || !row.class?._id || !row.subject?._id}
                    onClick={() => onOpenLesson({ classId: row.class._id, subjectId: row.subject._id })}
                >
                    <HiOutlineDocumentText size={17} aria-hidden="true" />
                    {t('openLessonPlan')}
                </button>
                {preparation?.group && (
                    <button type="button" className="ti-btn outline" onClick={() => onMakeGroup(preparation)}>
                        <HiOutlineUserGroup size={17} aria-hidden="true" />
                        {t('makeGroup')}
                    </button>
                )}
                {reminderCount > 0 && (
                    <button
                        type="button"
                        className="ti-btn outline"
                        disabled={Boolean(sendingKey)}
                        onClick={() => onRemind(preparation.reminders)}
                    >
                        <HiOutlineBell size={17} aria-hidden="true" />
                        {t('remind', { count: reminderCount })}
                    </button>
                )}
                {preparation?.entry.status === 'ready' && !preparation.group && reminderCount === 0 && (
                    <Link className="ti-btn outline" to={academicExcellenceLink({ entry: preparation.entry })}>
                        {t('seeResults')}
                    </Link>
                )}
            </div>
        </section>
    );
};

export default NextClassCard;
