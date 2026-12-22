import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { buildSubjectTables } from './yearSummaryRows';

const KNOWN_CATEGORIES = [
    'classwork', 'homework', 'quiz', 'test', 'project', 'participation', 'oral', 'practical', 'midterm_exam', 'final_exam'
];

const Total = ({ total, number }) => (total
    ? (
        <>
            <strong>{number.format(total.percent)}%</strong>
            <small><bdi dir="ltr">{number.format(total.marks)}/{number.format(total.maxMarks)}</bdi></small>
        </>
    )
    : '—');

const YearSummary = ({ year, open }) => {
    const { t, i18n } = useTranslation(['students']);
    const tables = useMemo(() => buildSubjectTables(year.marks), [year.marks]);
    const number = useMemo(() => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }), [i18n.language]);
    const monthName = (month) => new Intl.DateTimeFormat(i18n.language, { month: 'long', timeZone: 'UTC' })
        .format(new Date(Date.UTC(2024, month - 1, 1)));
    const categoryName = (category) => (KNOWN_CATEGORIES.includes(category)
        ? t(`students:yearSummary.categories.${category}`)
        : category.replaceAll('_', ' '));
    const { attendance = {} } = year;

    return (
        <details className="year-summary" open={open}>
            <summary>
                <strong><bdi dir="ltr">{year.academicYear}</bdi></strong>
                {year.className && <span>{year.className}</span>}
            </summary>
            <p>
                {t('students:yearSummary.attendance', {
                    present: attendance.present || 0,
                    absent: attendance.absent || 0,
                    tardy: attendance.tardy || 0,
                    excused: attendance.excused || 0
                })}
            </p>
            {tables.length === 0 && <p>{t('students:yearSummary.noMarks')}</p>}
            {tables.map((subject) => (
                <div key={subject.id} className="enrollment-history-table-wrap">
                    <table className="enrollment-history-table">
                        <caption>{subject.name}</caption>
                        <thead>
                            <tr>
                                <th scope="col">{t('students:yearSummary.month')}</th>
                                {subject.categories.map((category) => <th key={category} scope="col">{categoryName(category)}</th>)}
                                <th scope="col">{t('students:yearSummary.total')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {subject.months.map(({ month, cells, total }) => (
                                <tr key={month}>
                                    <th scope="row">{monthName(month)}</th>
                                    {cells.map((cell, index) => <td key={subject.categories[index]}><Total total={cell} number={number} /></td>)}
                                    <td><Total total={total} number={number} /></td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot>
                            <tr>
                                <th scope="row">{t('students:yearSummary.yearTotal')}</th>
                                {subject.totals.map((total, index) => <td key={subject.categories[index]}><Total total={total} number={number} /></td>)}
                                <td><Total total={subject.total} number={number} /></td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            ))}
            {year.standards?.length > 0 && (
                <div className="enrollment-history-table-wrap">
                    <table className="enrollment-history-table">
                        <caption>{t('students:yearSummary.standards')}</caption>
                        <thead>
                            <tr>
                                <th scope="col">{t('students:yearSummary.standard')}</th>
                                <th scope="col">{t('students:yearSummary.semester')}</th>
                                <th scope="col">{t('students:yearSummary.result')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {year.standards.map((row) => (
                                <tr key={`${row.standard}-${row.subject}-${row.semester}`}>
                                    <th scope="row">{row.code || row.name}</th>
                                    <td>{row.semester || '—'}</td>
                                    <td>{row.percent === null ? '—' : `${number.format(row.percent)}%`}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </details>
    );
};

/** What is kept of the student's closed years: monthly totals, not every mark. */
const YearSummaries = ({ years }) => {
    const { t } = useTranslation(['students']);
    if (!years?.length) return null;
    return (
        <div className="card year-summaries">
            <div className="card-header">
                <h3 className="card-title">{t('students:yearSummary.title')}</h3>
            </div>
            {years.map((year, index) => <YearSummary key={year.academicYear} year={year} open={index === 0} />)}
        </div>
    );
};

export default YearSummaries;
