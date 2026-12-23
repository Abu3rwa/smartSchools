import { memo, useMemo, useState } from 'react';
import { HiOutlineClipboardCopy, HiOutlineDotsVertical, HiOutlinePlus, HiOutlineRefresh, HiOutlineSearch, HiOutlineUsers, HiOutlineX } from 'react-icons/hi';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import StudentActionsMenu from './StudentActionsMenu';
import StudentAssessmentsCard from './StudentAssessmentsCard';
import {
    OVERALL_TONE,
    getCategoryTone,
    getClassCategoryAverage,
    getClassOverallAverage,
    formatAverageOutOfScale,
    getScaleBandForPercentage,
    getStudentCategoryAverage,
    getStudentOverallAverage,
    isLowestBand,
    normalizeCategory
} from '../utils/gradebookPresentation';
import { gradePercentage } from '../utils/gradeAverage';
import { buildCommentsText, sortByDate } from '../utils/gradebookComments';
import { buildNegativeRemarksText } from '../utils/gradebookRemarks';
import { buildStudentDisplayNames, getStudentFullName } from '../utils/studentNames';

const NAME_SORT = '__name';
const OVERALL_SORT = '__overall';

const toNumericAverage = (value) => {
    if (value === '-' || value === null || value === undefined) return null;
    const numeric = Number(String(value).replace('%', '').trim());
    return Number.isFinite(numeric) ? numeric : null;
};

const GradebookTable = ({
    loading,
    error = null,
    students,
    grades,
    gradingScale,
    dynamicCategories,
    categoryScales = {},
    processedData,
    selectedCategoryFilter = 'All',
    selectedMonth,
    onOpenAIModal,
    onOpenLearningTrace,
    onAddGrades,
    onRetry
}) => {
    const { t, i18n } = useTranslation(['gradebook']);
    const [query, setQuery] = useState('');
    const [sortKey, setSortKey] = useState(NAME_SORT);
    const [sortDirection, setSortDirection] = useState('asc');
    const [ungradedOnly, setUngradedOnly] = useState(false);
    // The open card: { student, category }, where a null category means all of them.
    const [card, setCard] = useState(null);
    const [actionsMenu, setActionsMenu] = useState({ anchorEl: null, student: null });

    const assessmentsByStudent = useMemo(() => {
        const map = new Map();
        for (const grade of grades || []) {
            const studentId = grade.student?._id;
            if (!studentId) continue;
            const category = normalizeCategory(grade.category || grade.gradeType);
            if (!map.has(studentId)) map.set(studentId, []);
            map.get(studentId).push({ ...grade, category });
        }
        for (const [studentId, list] of map) map.set(studentId, sortByDate(list));
        return map;
    }, [grades]);

    const displayNames = useMemo(() => buildStudentDisplayNames(students), [students]);

    const getAssessments = (student, category = null) => (assessmentsByStudent.get(student?._id) || [])
        .filter((assessment) => !category || assessment.category === category);

    const getCommentsText = (student, category = null) => buildCommentsText({
        assessments: getAssessments(student, category),
        language: i18n.language,
        untitledLabel: t('gradebook:table.untitledAssessment')
    });

    const copyComments = async (student, category = null) => {
        try {
            await navigator.clipboard.writeText(getCommentsText(student, category));
            toast.success(t('gradebook:table.commentsCopied'));
        } catch {
            toast.error(t('gradebook:table.negativeRemarksCopyFailed'));
        }
    };

    const negativeRemarksByCategory = useMemo(() => {
        const labels = new Map();
        const text = new Map();
        for (const category of dynamicCategories) {
            const categoryLabel = t(`gradebook:categories.${category}`, { defaultValue: category });
            labels.set(category, categoryLabel);
            const clipboardText = buildNegativeRemarksText({
                students,
                gradesByStudent: assessmentsByStudent,
                category,
                title: t('gradebook:table.negativeRemarksTitle', { category: categoryLabel }),
                locale: i18n.resolvedLanguage || i18n.language
            });
            if (clipboardText) text.set(category, clipboardText);
        }
        return { labels, text };
    }, [assessmentsByStudent, dynamicCategories, i18n.language, i18n.resolvedLanguage, students, t]);

    const copyNegativeRemarks = async (category) => {
        const text = negativeRemarksByCategory.text.get(category);
        if (!text) return;
        try {
            await navigator.clipboard.writeText(text);
            toast.success(t('gradebook:table.negativeRemarksCopied'));
        } catch {
            toast.error(t('gradebook:table.negativeRemarksCopyFailed'));
        }
    };

    // The most marks any student has in a category this month.
    const expectedCounts = useMemo(() => new Map(dynamicCategories.map((category) => [
        category,
        Math.max(0, ...students.map((student) => processedData[student._id]?.categories?.[category]?.count || 0))
    ])), [dynamicCategories, processedData, students]);

    const ungradedStudents = useMemo(
        () => students.filter((student) => !processedData[student._id]?.overallCount),
        [students, processedData]
    );

    const visibleStudents = useMemo(() => {
        const needle = query.trim().toLowerCase();
        let list = students;

        if (needle) {
            // The name on screen can leave out a middle name, so either form is a match.
            list = list.filter((student) => [getStudentFullName(student), displayNames.get(student._id)]
                .some((name) => name.toLowerCase().includes(needle)));
        }
        if (ungradedOnly) {
            const ungradedIds = new Set(ungradedStudents.map((student) => student._id));
            list = list.filter((student) => ungradedIds.has(student._id));
        }

        const averageFor = (student) => {
            const studentData = processedData[student._id];
            if (sortKey === OVERALL_SORT) {
                return toNumericAverage(getStudentOverallAverage(studentData));
            }
            if (sortKey === NAME_SORT) return null;
            return toNumericAverage(getStudentCategoryAverage(studentData, sortKey));
        };

        const sorted = [...list].sort((a, b) => {
            if (sortKey === NAME_SORT) {
                return getStudentFullName(a).localeCompare(getStudentFullName(b), undefined, { sensitivity: 'base' });
            }
            const left = averageFor(a);
            const right = averageFor(b);
            if (left === null && right === null) {
                return getStudentFullName(a).localeCompare(getStudentFullName(b), undefined, { sensitivity: 'base' });
            }
            // Students without a grade for this column always sort last
            if (left === null) return 1;
            if (right === null) return -1;
            if (left === right) {
                return getStudentFullName(a).localeCompare(getStudentFullName(b), undefined, { sensitivity: 'base' });
            }
            return sortDirection === 'asc' ? left - right : right - left;
        });

        if (sortKey === NAME_SORT && sortDirection === 'desc') sorted.reverse();
        return sorted;
    }, [displayNames, processedData, query, sortDirection, sortKey, students, ungradedOnly, ungradedStudents]);

    const applySort = (key) => {
        if (key === sortKey) {
            setSortDirection((current) => (current === 'asc' ? 'desc' : 'asc'));
            return;
        }
        setSortKey(key);
        setSortDirection(key === NAME_SORT ? 'asc' : 'desc');
    };

    const sortState = (key) => {
        if (key !== sortKey) return undefined;
        return sortDirection === 'asc' ? 'ascending' : 'descending';
    };

    const closeActionsMenu = () => setActionsMenu((current) => ({ ...current, anchorEl: null }));

    const runStudentAction = (action) => () => {
        closeActionsMenu();
        action(actionsMenu.student);
    };

    const describeAverage = (average, scale) => {
        const percentage = toNumericAverage(average);
        if (percentage === null) return null;
        return {
            mark: formatAverageOutOfScale(percentage, scale),
            scale,
            band: getScaleBandForPercentage(percentage, gradingScale)
        };
    };

    const toneFor = (category) => getCategoryTone(category, Math.max(0, dynamicCategories.indexOf(category)));

    const renderCard = () => {
        const { student, category } = card;
        const assessments = getAssessments(student, category);
        // All categories count here, even while the grid is filtered to one.
        const average = category
            ? getStudentCategoryAverage(processedData[student._id], category)
            : getStudentOverallAverage({ overallPercentages: assessments.map(gradePercentage) });
        return (
            <StudentAssessmentsCard
                studentName={getStudentFullName(student)}
                category={category}
                monthLabel={t(`gradebook:months.${selectedMonth}`)}
                average={describeAverage(average, category ? categoryScales[category] || 10 : 10)}
                tone={category ? toneFor(category) : OVERALL_TONE}
                assessments={assessments}
                getTone={toneFor}
                canCopyComments={Boolean(getCommentsText(student, category))}
                onCopyComments={() => copyComments(student, category)}
                onClose={() => setCard(null)}
            />
        );
    };

    const renderAverageCell = ({ key, average, tone, count = 0, expected = 0, scale = 10, className = '', opens = null }) => {
        const described = describeAverage(average, scale);
        const cellClass = (...names) => ['gradebook-cell gradebook-col', className, ...names].filter(Boolean).join(' ');
        if (!described) {
            return (
                <td key={key} className={cellClass('is-empty')} style={{ '--col': tone }}>
                    <span className="gradebook-cell__mark"><span>–</span></span>
                </td>
            );
        }

        const { band, mark } = described;
        const cellTitle = [
            `${mark}/${scale}${band ? ` (${band.grade})` : ''}`,
            count > 0 && t('gradebook:table.assessmentsCount', { n: count })
        ].filter(Boolean).join(', ');
        const averageMark = (
            <span className="gradebook-cell__mark" title={cellTitle}>
                <strong>{mark}</strong>
                <span className="gradebook-cell__letter" dir="ltr" style={{ '--band': band?.color }}>{band?.grade}</span>
            </span>
        );
        return (
            <td key={key} className={cellClass(isLowestBand(band, gradingScale) && 'is-low')} style={{ '--col': tone }}>
                {opens ? (
                    <button
                        type="button"
                        className="gradebook-cell__open"
                        aria-haspopup="dialog"
                        aria-label={t('gradebook:table.openAssessments', {
                            name: getStudentFullName(opens.student),
                            category: opens.category
                                ? t(`gradebook:categories.${opens.category}`, { defaultValue: opens.category })
                                : t('gradebook:table.allAssessments'),
                            average: cellTitle
                        })}
                        onClick={() => setCard(opens)}
                    >
                        {averageMark}
                    </button>
                ) : averageMark}
                {/* Said only when this student has fewer marks than the class. */}
                {count < expected && (
                    <span className="gradebook-cell__missing">
                        {t('gradebook:table.partlyAssessed', { n: count, total: expected })}
                    </span>
                )}
            </td>
        );
    };

    const renderSortableHeader = (key, label, { className = '', max, tone } = {}) => (
        <th
            scope="col"
            className={`sortable-header ${className}`.trim()}
            style={tone && { '--col': tone }}
            aria-sort={sortState(key)}
        >
            <button type="button" onClick={() => applySort(key)}>
                {label}
                {max && <small>{t('gradebook:table.columns.outOf', { max })}</small>}
            </button>
        </th>
    );

    if (loading) {
        return (
            <div className="card">
                <div className="gradebook-table__skeleton-group" aria-hidden="true">
                    {[0, 1, 2, 3, 4].map((row) => (
                        <div key={row} className="gradebook-table__skeleton-row">
                            <span className="gradebook-table__skeleton" style={{ width: '28%' }} />
                            <span className="gradebook-table__skeleton" style={{ width: '14%' }} />
                            <span className="gradebook-table__skeleton" style={{ width: '14%' }} />
                            <span className="gradebook-table__skeleton" style={{ width: '14%' }} />
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="card">
                <div className="gradebook-error" role="alert">
                    <span>
                        {t('gradebook:table.loadError', { defaultValue: 'Could not load grades for this class.' })}
                        {error?.message ? ` (${error.message})` : ''}
                    </span>
                    {onRetry && (
                        <button type="button" className="btn btn-outline btn-sm" onClick={onRetry}>
                            <HiOutlineRefresh size={16} />
                            {t('gradebook:table.retry', { defaultValue: 'Retry' })}
                        </button>
                    )}
                </div>
            </div>
        );
    }

    if (grades.length === 0) {
        return (
            <div className="card">
                <div className="empty-state">
                    <HiOutlineUsers size={48} />
                    <h3>{t('gradebook:table.noGradesForMonth')}</h3>
                    <p className="gradebook-empty__hint">
                        {t('gradebook:table.noGradesHint', {
                            defaultValue: 'No grades have been recorded for this subject and month yet.'
                        })}
                    </p>
                    {onAddGrades && (
                        <button type="button" className="gradebook-empty__cta" onClick={onAddGrades}>
                            <HiOutlinePlus size={18} />
                            {t('gradebook:header.addGrades')}
                        </button>
                    )}
                </div>
            </div>
        );
    }

    const isFiltered = Boolean(query.trim()) || ungradedOnly;

    return (
        <div className="card gradebook-card">
            <div className="table-toolbar">
                <div className="table-toolbar__search">
                    <HiOutlineSearch size={16} />
                    <input
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder={t('gradebook:table.searchPlaceholder', { defaultValue: 'Search student' })}
                        aria-label={t('gradebook:table.searchAria', { defaultValue: 'Search students in this class' })}
                    />
                </div>

                <button
                    type="button"
                    className="table-toolbar__toggle"
                    aria-pressed={ungradedOnly}
                    disabled={ungradedStudents.length === 0}
                    onClick={() => setUngradedOnly((current) => !current)}
                >
                    <HiOutlineUsers size={14} />
                    {t('gradebook:table.notGraded', {
                        n: ungradedStudents.length,
                        defaultValue: `${ungradedStudents.length} not graded`
                    })}
                </button>

                <span className="table-toolbar__count">
                    {t('gradebook:table.showing', {
                        shown: visibleStudents.length,
                        total: students.length,
                        defaultValue: `${visibleStudents.length} of ${students.length} students`
                    })}
                </span>

                {isFiltered && (
                    <button
                        type="button"
                        className="table-toolbar__toggle"
                        onClick={() => {
                            setQuery('');
                            setUngradedOnly(false);
                        }}
                    >
                        <HiOutlineX size={14} />
                        {t('gradebook:table.clearFilters', { defaultValue: 'Clear' })}
                    </button>
                )}
            </div>

            <div className="table-container gradebook-table-container">
                <table className="gradebook-table">
                    <caption className="gradebook-sr-only">{t('gradebook:table.caption', { defaultValue: 'Grades for this class' })}</caption>
                    <thead>
                        <tr>
                            {renderSortableHeader(NAME_SORT, t('gradebook:table.columns.student'))}
                            {dynamicCategories.map((category, index) => {
                                const categoryLabel = negativeRemarksByCategory.labels.get(category) || category;
                                const hasNegativeRemarks = negativeRemarksByCategory.text.has(category);
                                return (
                                    <th
                                        key={category}
                                        scope="col"
                                        className="sortable-header gradebook-col"
                                        style={{ '--col': getCategoryTone(category, index) }}
                                        aria-sort={sortState(category)}
                                    >
                                        <div className="gradebook-header-cell">
                                            <button type="button" onClick={() => applySort(category)}>
                                                {categoryLabel}
                                                <small>
                                                    {t('gradebook:table.columns.outOf', { max: categoryScales[category] || 10 })}
                                                </small>
                                            </button>
                                            {hasNegativeRemarks && (
                                                <button
                                                    type="button"
                                                    className="gradebook-copy-remarks"
                                                    onClick={() => copyNegativeRemarks(category)}
                                                    title={t('gradebook:table.copyNegativeRemarks', { category: categoryLabel })}
                                                    aria-label={t('gradebook:table.copyNegativeRemarks', { category: categoryLabel })}
                                                >
                                                    <HiOutlineClipboardCopy size={14} />
                                                </button>
                                            )}
                                        </div>
                                    </th>
                                );
                            })}
                            {renderSortableHeader(OVERALL_SORT, t('gradebook:table.columns.overall'), { className: 'gradebook-overall gradebook-col', max: 10, tone: OVERALL_TONE })}
                        </tr>
                    </thead>

                    <tbody>
                        {visibleStudents.map((student) => {
                            const studentData = processedData[student._id] || { categories: {}, overallTotal: 0, overallCount: 0 };
                            const overallAverage = getStudentOverallAverage(studentData);

                            return (
                                <tr key={student._id}>
                                    <td>
                                        <div className="student-cell">
                                            <Link to={`/portal/grades/student/${student._id}`} className="student-name-link" dir="auto" title={getStudentFullName(student)}>
                                                {displayNames.get(student._id)}
                                            </Link>
                                            <button
                                                type="button"
                                                className="btn-icon"
                                                aria-haspopup="menu"
                                                aria-label={t('gradebook:table.studentActions', { name: getStudentFullName(student) })}
                                                onClick={(event) => setActionsMenu({ anchorEl: event.currentTarget, student })}
                                            >
                                                <HiOutlineDotsVertical size={18} />
                                            </button>
                                        </div>
                                    </td>

                                    {dynamicCategories.map((category, index) => renderAverageCell({
                                        key: category,
                                        tone: getCategoryTone(category, index),
                                        average: getStudentCategoryAverage(studentData, category),
                                        count: studentData.categories?.[category]?.count,
                                        expected: expectedCounts.get(category),
                                        scale: categoryScales[category] || 10,
                                        opens: { student, category }
                                    }))}

                                    {renderAverageCell({
                                        average: overallAverage,
                                        count: studentData.overallCount,
                                        tone: OVERALL_TONE,
                                        className: 'gradebook-overall',
                                        // With a category chosen above, this average covers only that category.
                                        opens: { student, category: selectedCategoryFilter === 'All' ? null : selectedCategoryFilter }
                                    })}
                                </tr>
                            );
                        })}

                        {visibleStudents.length === 0 && (
                            <tr>
                                <td colSpan={dynamicCategories.length + 2} className="empty-row">
                                    {students.length === 0
                                        ? t('gradebook:table.noStudents')
                                        : t('gradebook:table.noMatches', { defaultValue: 'No students match this filter.' })}
                                </td>
                            </tr>
                        )}
                    </tbody>

                    <tfoot>
                        <tr className="class-average-row">
                            <td>{t('gradebook:table.classAverage')}</td>
                            {dynamicCategories.map((category, index) => renderAverageCell({
                                key: category,
                                tone: getCategoryTone(category, index),
                                average: getClassCategoryAverage({ students, processedData, category }),
                                scale: categoryScales[category] || 10
                            }))}
                            {renderAverageCell({
                                average: getClassOverallAverage({ students, processedData }),
                                tone: OVERALL_TONE,
                                className: 'gradebook-overall'
                            })}
                        </tr>
                    </tfoot>
                </table>
            </div>

            <StudentActionsMenu
                anchorEl={actionsMenu.anchorEl}
                canCopyComments={Boolean(getCommentsText(actionsMenu.student))}
                onClose={closeActionsMenu}
                onShowAssessments={runStudentAction((student) => setCard({ student, category: null }))}
                onCopyComments={runStudentAction(copyComments)}
                onProgressReport={runStudentAction(onOpenAIModal)}
                onLearningTrace={runStudentAction(onOpenLearningTrace)}
            />

            {card && renderCard()}
        </div>
    );
};

export default memo(GradebookTable);
