import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { formatTime, getDayState } from '../../utils/teacherDashboardPresentation';

// A day without classes has nothing to open, and one that did not load neither.
const STATES_WITH_DAY = ['next', 'now', 'none_for_class', 'day_done'];
const STATES_WITH_LINKS = ['no_classes', 'none_for_class', 'day_done'];

const ClassText = ({ next, locale, t }) => {
    const { row, live, minutesUntil } = next;
    const room = row.room?.name || row.room;
    const parts = [
        row.subject?.name,
        row.startTime && formatTime(row.startTime, locale),
        room && `${t('room')} ${room}`
    ].filter(Boolean);
    return (
        <>
            <span className="ti-day-label">{t(live ? 'now' : 'next')}</span>
            <strong><bdi>{row.class?.name || '—'}</bdi></strong>
            {parts.map((part) => <bdi key={part}>{part}</bdi>)}
            {minutesUntil !== null && (
                <b className="ti-day-when">{live ? t('running') : t('startsIn', { m: minutesUntil })}</b>
            )}
        </>
    );
};

/** Today's timetable in one line. The full day opens under it, and its cards load only then. */
const DayLine = ({ timetable, next, chosenClass, locale, children }) => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement' });
    const { t: tSchedule } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.todaySchedule' });
    const [open, setOpen] = useState(false);
    const panelId = useId();

    const state = getDayState({
        loading: timetable.loading,
        error: timetable.error,
        next,
        todaySchedule: timetable.todaySchedule,
        classId: chosenClass?.id
    });

    if (state === 'loading') {
        return (
            <div className="ti-day-line" aria-busy="true">
                <div className="td-sk ti-day-loading" />
            </div>
        );
    }
    if (state === 'error') {
        return (
            <p className="ti-day-line" role="alert">
                <span>{tSchedule('loadError')}</span>
                <button type="button" className="ti-link" onClick={timetable.reload}>{tSchedule('retry')}</button>
            </p>
        );
    }

    const hasDay = STATES_WITH_DAY.includes(state);
    const isOpen = hasDay && open;
    const texts = {
        no_classes: () => tSchedule('noneToday'),
        none_for_class: () => t('nextClass.noneForClass', { name: chosenClass.name }),
        day_done: () => tSchedule('dayDone')
    };

    return (
        <section className="ti-day" aria-label={tSchedule('title')}>
            <div className="ti-day-line">
                <p>{next ? <ClassText next={next} locale={locale} t={tSchedule} /> : texts[state]()}</p>
                {hasDay && (
                    <button
                        type="button"
                        className="ti-link"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => setOpen(!isOpen)}
                    >
                        {t(isOpen ? 'day.hide' : 'day.show')}
                    </button>
                )}
                {STATES_WITH_LINKS.includes(state) && (
                    <>
                        <Link className="ti-link" to="/portal/my-timetable">{tSchedule('fullTimetable')}</Link>
                        <Link className="ti-link" to="/portal/lessons">{t('nextClass.planLessons')}</Link>
                    </>
                )}
            </div>
            <div id={panelId} className="ti-today" hidden={!isOpen}>
                {isOpen && children}
            </div>
        </section>
    );
};

export default DayLine;
