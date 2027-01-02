import { useTranslation } from 'react-i18next';

const StudentPicker = ({ students, onTick, onTickAll, locale, forLesson = false, hint = '', noAccountKey = forLesson ? 'noAccountLesson' : 'noAccount' }) => {
    const { t } = useTranslation('respond');
    const anyTicked = students.some((student) => student.ticked);
    const waiting = forLesson ? [] : students.filter((student) => student.openPracticeSince && !student.ticked && !student.openCheckSince);
    const noAccount = students.filter((student) => student.ticked && student.hasAccount === false);
    const day = (value) => new Date(value).toLocaleDateString(locale, { day: 'numeric', month: 'short' });

    return (
        <section className="rs-section" aria-label={t('students.title')}>
            <h3>
                <span>{t('students.title')}</span>
                {students.some((student) => !student.openCheckSince) && (
                    <button type="button" className="rs-link" onClick={() => onTickAll(!anyTicked)}>
                        {anyTicked ? t('students.untickAll') : t('students.tickAll')}
                    </button>
                )}
            </h3>
            <div className="rs-chips">
                {students.map((student) => (
                    <label className="rs-chip" key={student.id}>
                        <input
                            type="checkbox"
                            checked={student.ticked}
                            disabled={Boolean(student.openCheckSince)}
                            onChange={(event) => onTick(student.id, event.target.checked)}
                        />
                        <span>
                            <bdi>{student.name}</bdi>
                            {student.openPracticeSince && <small>{t('students.hasPractice', { date: day(student.openPracticeSince) })}</small>}
                            {student.openCheckSince && <small>{t('students.hasCheck', { date: day(student.openCheckSince) })}</small>}
                        </span>
                    </label>
                ))}
            </div>
            {!forLesson && (
                <p className="rs-hint">
                    {waiting.length > 0 ? t('students.someWaiting', { count: waiting.length }) : hint || t('students.allTicked')}
                </p>
            )}
            {noAccount.length > 0 && (
                <p className="rs-note">{t(`students.${noAccountKey}`, { count: noAccount.length, names: noAccount.map((student) => student.name).join(', ') })}</p>
            )}
        </section>
    );
};

export default StudentPicker;
