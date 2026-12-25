import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import api from '../config/api';
import { gradeCategoryLabel } from '../utils/gradeLabels';

const fileNameOf = (studentName) => {
    const safeName = (studentName || 'student')
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '')
        .toLowerCase() || 'student';
    return `student-gradebook-${safeName}`;
};

/**
 * Saves a gradebook as PDF (the browser's print window) or Word (from the
 * server), with the filters that are on. The page shows `printReport` in a
 * StudentGradebookPrintReport.
 */
const useGradebookExport = ({
    endpoint,
    filters,
    academicYear,
    subjectName,
    studentName,
    studentNumber,
    disabled
}) => {
    const { t, i18n } = useTranslation(['studentGrades']);
    const [exportingFormat, setExportingFormat] = useState('');
    const [printReport, setPrintReport] = useState(null);
    const { subjectId, category, month, semester, startDate, endDate } = filters;

    const buildExportParams = (format) => {
        const params = {
            locale: i18n.resolvedLanguage || i18n.language || 'en'
        };
        if (subjectId) {
            params.subjectId = subjectId;
            params.subject = subjectId;
        }
        if (category) {
            params.category = category;
            params.gradeType = category;
        }
        if (month) params.month = month;
        if (semester) params.semester = semester;
        if (startDate) params.startDate = startDate;
        if (endDate) params.endDate = endDate;
        if (academicYear) params.academicYear = academicYear;
        if (format) params.format = format;
        return params;
    };

    const getExportContext = () => {
        const periodParts = [];
        if (academicYear) periodParts.push(`${t('studentGrades:subtitle.academicYearLabel')} ${academicYear}`);
        if (month) periodParts.push(t(`studentGrades:months.${month}`));
        if (semester) periodParts.push(semester === '1'
            ? t('studentGrades:filters.semester1')
            : t('studentGrades:filters.semester2'));
        if (startDate) periodParts.push(`${t('studentGrades:filters.startDate')}: ${startDate}`);
        if (endDate) periodParts.push(`${t('studentGrades:filters.endDate')}: ${endDate}`);
        if (category) periodParts.push(gradeCategoryLabel(t, category));

        return {
            subjectName: subjectName || t('studentGrades:filters.allSubjects'),
            periodLabel: periodParts.join(' · ') || t('studentGrades:export.allPeriods'),
            studentName,
            studentNumber
        };
    };

    const exportDocx = async () => {
        if (disabled || exportingFormat) return;
        setExportingFormat('docx');
        try {
            const response = await api.get(endpoint, {
                params: buildExportParams('docx'),
                responseType: 'blob'
            });
            const url = window.URL.createObjectURL(response.data);
            const link = document.createElement('a');
            link.href = url;
            link.download = `${fileNameOf(studentName)}.docx`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
        } catch {
            toast.error(t('studentGrades:export.failed'));
        } finally {
            setExportingFormat('');
        }
    };

    const exportPdf = async () => {
        if (disabled || exportingFormat) return;
        setExportingFormat('pdf');
        try {
            const response = await api.get(endpoint, { params: buildExportParams() });
            const reportGrades = response.data?.data?.grades;
            if (!Array.isArray(reportGrades)) {
                throw new Error('Gradebook export returned an invalid grades list.');
            }
            setPrintReport({ ...getExportContext(), grades: reportGrades });
        } catch {
            toast.error(t('studentGrades:export.failed'));
        } finally {
            setExportingFormat('');
        }
    };

    useEffect(() => {
        if (!printReport) return undefined;
        const previousTitle = document.title;
        document.title = fileNameOf(printReport.studentName);
        const afterPrint = () => {
            document.title = previousTitle;
            setPrintReport(null);
        };
        window.addEventListener('afterprint', afterPrint);
        const firstFrame = window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => window.print());
        });
        return () => {
            window.cancelAnimationFrame(firstFrame);
            window.removeEventListener('afterprint', afterPrint);
            document.title = previousTitle;
        };
    }, [printReport]);

    return { exportingFormat, printReport, exportPdf, exportDocx };
};

export default useGradebookExport;
