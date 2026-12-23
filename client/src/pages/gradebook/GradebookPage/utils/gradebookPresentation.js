import { resolveCategoryMaxMarks } from './gradebookDefaults.js';
import { gradePercentage, meanOfPercentages } from './gradeAverage.js';

export const getAvailableSubjects = ({ currentClass, subjects }) => {
    const classSubjects = currentClass?.subjects
        ? currentClass.subjects.map((item) => item.subject).filter(Boolean)
        : (subjects || []);

    return classSubjects;
};

const DEFAULT_GRADING_SCALE = [
    { grade: 'A+', min: 97, max: 100, color: '#00f562' },
    { grade: 'A', min: 93, max: 96, color: '#00f562da' },
    { grade: 'A-', min: 90, max: 92, color: '#00f562' },
    { grade: 'B+', min: 87, max: 89, color: '#059669' },
    { grade: 'B', min: 83, max: 86, color: 'var(--primary-600)' },
    { grade: 'B-', min: 80, max: 82, color: '#0284c7' },
    
    { grade: 'C+', min: 77, max: 79, color: '#2825eb' },
    { grade: 'C', min: 73, max: 76, color: '#2549eb' },
    { grade: 'C-', min: 70, max: 72, color: '#258beb' },

    { grade: 'D+', min: 67, max: 69, color: '#ecc710' },
    { grade: 'D', min: 50, max: 66, color: '#ecc710' },
    { grade: 'F', min: 0, max: 49, color: '#dc2626' }
];

const MIN_PERCENTAGE = 0;
const MAX_PERCENTAGE = 100;
const EPSILON = 1e-9;

const hasContiguousNonOverlappingBands = (bands) => {
    if (!Array.isArray(bands) || bands.length === 0) {
        return false;
    }

    const firstBand = bands[0];
    const lastBand = bands[bands.length - 1];

    if (firstBand.max < MAX_PERCENTAGE - EPSILON) {
        return false;
    }

    if (lastBand.min > MIN_PERCENTAGE + EPSILON) {
        return false;
    }

    for (let i = 0; i < bands.length; i += 1) {
        const currentBand = bands[i];

        if (currentBand.min > currentBand.max) {
            return false;
        }

        if (i === bands.length - 1) {
            continue;
        }

        const nextBand = bands[i + 1];
        const expectedBoundary = currentBand.min - 1;
        if (Math.abs(nextBand.max - expectedBoundary) > EPSILON) {
            return false;
        }
    }

    return true;
};

export const normalizeGradingScaleBands = (bands = []) => {
    if (!Array.isArray(bands) || bands.length === 0) {
        return DEFAULT_GRADING_SCALE;
    }

    const normalized = bands
        .map((band) => ({
            grade: String(band?.grade || '').trim().toUpperCase(),
            min: Number(band?.min),
            max: Number(band?.max),
            color: String(band?.color || '').trim() || '#64748b'
        }))
        .filter((band) => Number.isFinite(band.min) && Number.isFinite(band.max) && band.grade && band.min >= MIN_PERCENTAGE && band.max <= MAX_PERCENTAGE)
        .sort((a, b) => b.min - a.min || b.max - a.max);

    if (!normalized.length || !hasContiguousNonOverlappingBands(normalized)) {
        return DEFAULT_GRADING_SCALE;
    }

    return normalized;
};

export const getScaleBandForPercentage = (value, gradingScale = null) => {
    const percentage = Number(value);
    if (!Number.isFinite(percentage)) return null;

    const bands = normalizeGradingScaleBands(gradingScale?.bands || gradingScale);
    return bands.find((band) => percentage >= band.min && percentage <= band.max) || null;
};

/** True for the bottom band of the school's own scale, whatever letter it uses. */
export const isLowestBand = (band, gradingScale = null) => {
    if (!band) return false;
    const bands = normalizeGradingScaleBands(gradingScale?.bands || gradingScale);
    return band.grade === bands[bands.length - 1].grade;
};

// No reds: a red cell means the lowest band.
const CATEGORY_TONES = {
    Classwork: '#3b82f6',
    Exam: '#8b5cf6',
    Homework: '#10b981',
    Quiz: '#f59e0b',
    Test: '#06b6d4',
    Project: '#84cc16'
};
const CUSTOM_CATEGORY_TONES = ['#6366f1', '#a16207', '#0f766e', '#a855f7'];

export const OVERALL_TONE = '#475569';

/** A known category keeps its colour every month; a school's own category takes one by position. */
export const getCategoryTone = (category, index = 0) =>
    CATEGORY_TONES[category] || CUSTOM_CATEGORY_TONES[index % CUSTOM_CATEGORY_TONES.length];

export const formatAverageOutOfScale = (value, scale = 10) => {
    const average = Number(String(value ?? '').replace('%', '').trim());
    const max = Number(scale);
    if (!Number.isFinite(average) || !Number.isFinite(max) || max <= 0) return '-';
    return String(Number(((average / 100) * max).toFixed(2)));
};

export const formatPercentageAsAverageOutOfTen = (value) => formatAverageOutOfScale(value, 10);

export const normalizeCategory = (value) => {
    const rawCategory = value || 'Other';
    return rawCategory.charAt(0).toUpperCase() + rawCategory.slice(1).toLowerCase();
};

// A category average stays on the category's own scale: the school's configured
// maximum when it set one, otherwise the app default. It is never taken from the
// recorded maximums, because one category can hold a 4-word spelling test and a
// 20-question quiz, so no single recorded maximum describes the average.
const resolveCategoryScale = ({ categoryMaxMarks, category }) =>
    resolveCategoryMaxMarks(category, categoryMaxMarks);

export const processGradebookData = ({
    students = [],
    grades = [],
    selectedCategoryFilter = 'All',
    categoryMaxMarks = {}
}) => {
    const categories = new Set();
    const data = {};

    students.forEach((student) => {
        data[student._id] = {
            info: student,
            categories: {},
            overallTotal: 0,
            overallCount: 0,
            overallPercentages: []
        };
    });

    grades.forEach((grade) => {
        const category = normalizeCategory(grade.category || grade.gradeType);

        if (selectedCategoryFilter !== 'All' && category !== selectedCategoryFilter) {
            return;
        }

        const studentId = grade.student?._id;
        if (!studentId || !data[studentId]) {
            return;
        }

        categories.add(category);

        if (!data[studentId].categories[category]) {
            data[studentId].categories[category] = { total: 0, count: 0, percentageTotal: 0 };
        }

        const percentage = gradePercentage(grade);
        if (percentage === null) {
            return;
        }
        data[studentId].categories[category].total += grade.marks;
        data[studentId].categories[category].count += 1;
        data[studentId].categories[category].percentageTotal += percentage;

        data[studentId].overallTotal += percentage;
        data[studentId].overallCount += 1;
        data[studentId].overallPercentages.push(percentage);
    });

    const categoryScales = {};
    Array.from(categories).forEach((category) => {
        categoryScales[category] = resolveCategoryScale({ categoryMaxMarks, category });
    });

    return {
        categories: Array.from(categories).sort(),
        categoryScales,
        data
    };
};

export const getStudentOverallAverage = (studentData) => {
    const average = meanOfPercentages(studentData?.overallPercentages || []);
    if (average === null) {
        return '-';
    }

    return average.toFixed(1);
};

export const getStudentCategoryAverage = (studentData, category) => {
    const categoryData = studentData?.categories?.[category];
    if (!categoryData) {
        return '-';
    }

    return (categoryData.percentageTotal / categoryData.count).toFixed(1);
};

export const getClassCategoryAverage = ({ students = [], processedData = {}, category }) => {
    const validStudents = students.filter((student) => processedData[student._id]?.categories?.[category]);
    if (validStudents.length === 0) {
        return '-';
    }

    const total = validStudents.reduce((sum, student) => {
        const categoryData = processedData[student._id].categories[category];
        return sum + (categoryData.percentageTotal / categoryData.count);
    }, 0);

    return (total / validStudents.length).toFixed(1);
};

export const getClassOverallAverage = ({ students = [], processedData = {} }) => {
    const validStudents = students.filter((student) => processedData[student._id]?.overallCount > 0);
    if (validStudents.length === 0) {
        return '-';
    }

    const total = validStudents.reduce((sum, student) => {
        const studentData = processedData[student._id];
        return sum + (meanOfPercentages(studentData.overallPercentages || []) || 0);
    }, 0);

    return `${(total / validStudents.length).toFixed(1)}%`;
};

export const getReportDateForAcademicMonth = ({ academicYear, selectedMonth }) => {
    if (!academicYear) {
        return new Date();
    }

    const [startYear, endYear] = academicYear.split('-').map(Number);
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();
    const targetYear = selectedMonth >= 8 ? startYear : endYear;

    if (selectedMonth === currentMonth && targetYear === currentYear) {
        return new Date();
    }

    const reportDate = new Date(targetYear, selectedMonth, 0);
    reportDate.setHours(23, 59, 59, 999);
    return reportDate;
};

const getAcademicYearDisplayPart = (academicYear) => {
    if (!academicYear) {
        return '';
    }

    const parts = academicYear.split('-').filter(Boolean);
    return parts[1] || parts[0] || '';
};

export const buildPeriodLabel = ({ months, selectedMonth, academicYear }) => {
    const monthLabel = months.find((month) => month.value === selectedMonth)?.label || 'Month';
    const yearPart = getAcademicYearDisplayPart(academicYear);

    return yearPart ? `${monthLabel} ${yearPart}` : monthLabel;
};
