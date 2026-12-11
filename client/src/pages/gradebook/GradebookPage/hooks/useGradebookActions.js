import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import api from '../../../../config/api';
import { sendGradebookSummaryUpdate } from '../../../../store/slices/notificationSlice';
import { getReportDateForAcademicMonth } from '../utils/gradebookPresentation';
import { buildReportGeneratorUrl } from '../utils/reportGeneratorHandoff';

const useGradebookActions = ({
    classId,
    academicYear,
    selectedSubject,
    selectedMonth,
    selectedCategoryFilter,
    summaryLanguage = 'en',
    students,
    formData,
    setFormData,
    resetForm,
    setShowAddModal,
    fetchGrades
}) => {
    const { t } = useTranslation(['gradebook']);
    const dispatch = useDispatch();
    const navigate = useNavigate();

    const handleGradeChange = (studentId, field, value) => {
        setFormData((prev) => ({
            ...prev,
            studentGrades: {
                ...prev.studentGrades,
                [studentId]: {
                    ...prev.studentGrades[studentId],
                    [field]: value
                }
            }
        }));
    };

    const handleOpenAddModal = () => {
        resetForm();
        setShowAddModal(true);
    };

    const handleCloseAddModal = () => {
        setShowAddModal(false);
    };

    const handleAddGrades = async (event) => {
        event.preventDefault();

        const gradesToSubmit = Object.entries(formData.studentGrades)
            .filter(([, data]) => data.marks !== '' && data.marks !== null)
            .map(([studentId, data]) => ({
                student: studentId,
                marks: Number.parseFloat(data.marks),
                notes: data.notes || ''
            }));

        if (gradesToSubmit.length === 0) {
            toast.error(t('gradebook:toasts.enterAtLeastOne'));
            return;
        }

        try {
            await api.post('/grades/bulk', {
                classId,
                subject: selectedSubject,
                date: formData.date,
                maxMarks: formData.maxMarks,
                title: formData.title,
                category: formData.category === 'Custom' ? formData.customCategory : formData.category,
                lessonPlanIds: Array.isArray(formData.lessonPlanIds) ? formData.lessonPlanIds : [],
                academicYear,
                language: summaryLanguage,
                grades: gradesToSubmit
            });

            toast.success(t('gradebook:toasts.addedSuccessfully', { count: gradesToSubmit.length }));
            setShowAddModal(false);
            resetForm();
            fetchGrades();
        } catch (error) {
            toast.error(error.response?.data?.message || t('gradebook:toasts.addFailed'));
        }
    };

    const handleSendGradebookSummaryUpdate = async () => {
        if (!students.length) {
            toast.error(t('gradebook:toasts.noStudents'));
            return;
        }

        const confirmed = window.confirm(
            t('gradebook:toasts.confirmSendReports', { count: students.length })
        );

        if (!confirmed) {
            return;
        }

        const reportDate = getReportDateForAcademicMonth({ academicYear, selectedMonth });
        let successCount = 0;
        let failCount = 0;
        const normalizedCategory = (() => {
            const raw = String(selectedCategoryFilter || '').trim();
            const normalized = raw.toLowerCase();
            if (!normalized) return undefined;
            if (normalized === 'all') return undefined;
            if (normalized === 'all categories') return undefined;
            if (normalized.startsWith('all ')) return undefined;
            return normalized;
        })();

        const notifications = students.map((student) => {
            return dispatch(sendGradebookSummaryUpdate({
                studentId: student._id,
                date: reportDate.toISOString(),
                subject: selectedSubject || undefined,
                category: normalizedCategory,
                language: summaryLanguage
            })).then((result) => {
                if (sendGradebookSummaryUpdate.fulfilled.match(result)) {
                    successCount += 1;
                } else {
                    failCount += 1;
                }
            });
        });

        await Promise.all(notifications);

        if (successCount > 0) {
            toast.success(t('gradebook:toasts.sentUpdates', { success: successCount, failed: failCount }));
        } else {
            toast.error(t('gradebook:toasts.sendNotificationsFailed'));
        }
    };

    // One generation path: the report is drafted, reviewed and approved in the
    // Advanced Report Generator instead of being sent straight from here.
    const handleOpenAIModal = (student) => {
        if (!student?._id) return;
        navigate(buildReportGeneratorUrl({
            studentId: student._id,
            selectedMonth,
            academicYear
        }));
    };

    return {
        handleGradeChange,
        handleOpenAddModal,
        handleCloseAddModal,
        handleAddGrades,
        handleSendGradebookSummaryUpdate,
        handleOpenAIModal
    };
};

export default useGradebookActions;
