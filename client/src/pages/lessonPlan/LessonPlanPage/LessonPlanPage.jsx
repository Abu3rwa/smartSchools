import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { HiOutlinePlus, HiOutlineUpload, HiOutlineDownload, HiOutlineClipboardCopy } from 'react-icons/hi';
import { buildLessonPlanCsvPrompt } from '../../../utils/lessonPlanCsvPrompt.js';
import { readReteachLessonParams } from '../../../utils/reteachPrefill.js';
import { readNewLessonParams } from '../../../utils/newLessonPrefill.js';
import lessonService from '../../../services/lessonService.js';
import curriculumLoopService from '../../../services/curriculumLoopService.js';
import ImportLessonPlansModal from '../../../components/lessonPlan/ImportLessonPlansModal.jsx';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import {
  createLesson,
  fetchLessons,
  updateLesson,
  deleteLesson,
  generateSection,
  updateLessonPlanAdminNote,
  reviewLessonPlan,
  triggerLessonEvaluation,
  fetchLessonEvaluationHistory,
  selectEvaluationLoadingByLessonId,
  selectEvaluationHistoryLoadingByLessonId,
  selectEvaluationErrorByLessonId,
  selectEvaluationHistoryByLessonId,
  selectReviewLoadingByLessonId,
} from '../../../store/slices/lessonSlice.js';
import LessonPlanFormModal from '../../../components/lessonPlan/LessonPlanFormModal.jsx';
import EvaluationFeedbackModal from '../../../components/lessonPlan/EvaluationFeedbackModal.jsx';
import { getInitialFormData, lessonToFormData } from './constants.js';
import useLessonPlanPermissions from './hooks/useLessonPlanPermissions.js';
import useLessonPlanFilters from './hooks/useLessonPlanFilters.js';
import useLessonPlanData from './hooks/useLessonPlanData.js';
import useLessonPlanPersistence from './hooks/useLessonPlanPersistence.js';
import LessonPlanToolbar from './components/LessonPlanToolbar.jsx';
import LessonPlanTable from './components/LessonPlanTable.jsx';
import AdminNoteModal from './components/AdminNoteModal.jsx';
import ReviewStatusModal from './components/ReviewStatusModal.jsx';
import { buildRequestedLanguages } from '../../../constants/aiLanguages.js';
import './LessonPlanPage.css';

const LessonPlanPage = () => {
  const { t } = useTranslation(['lessonPlan']);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const evaluationLoadingByLessonId = useSelector(selectEvaluationLoadingByLessonId);
  const evaluationHistoryLoadingByLessonId = useSelector(selectEvaluationHistoryLoadingByLessonId);
  const evaluationErrorByLessonId = useSelector(selectEvaluationErrorByLessonId);
  const evaluationHistoryByLessonId = useSelector(selectEvaluationHistoryByLessonId);
  const reviewLoadingByLessonId = useSelector(selectReviewLoadingByLessonId);
  const {
    canManageLessonPlans,
    canFilterBySubject,
    canFilterAsAdmin,
    canReviewLessonPlans,
    canManageLesson,
  } = useLessonPlanPermissions();

  const filters = useLessonPlanFilters(canFilterAsAdmin);
  const {
    selectedSubjectFilter,
    setSelectedSubjectFilter,
    selectedClassFilter,
    setSelectedClassFilter,
    selectedTeacherFilter,
    setSelectedTeacherFilter,
    startDateFilter,
    setStartDateFilter,
    endDateFilter,
    setEndDateFilter,
    teachers,
    filterClasses,
    filterSubjects,
    subjects,
  } = filters;

  const { lessons, loading, academicYear } = useLessonPlanData({
    canFilterAsAdmin,
    selectedSubjectFilter,
    selectedClassFilter,
    selectedTeacherFilter,
    startDateFilter,
    endDateFilter,
  });

  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [initialReteachPlan] = useState(() => readReteachLessonParams(searchParams));
  const [initialNewLesson] = useState(() => readNewLessonParams(searchParams));
  const hasPrefill = initialReteachPlan.active || initialNewLesson.active;
  const pendingReteachRef = useRef(
    initialReteachPlan.active ? initialReteachPlan : null
  );

  const [showModal, setShowModal] = useState(hasPrefill);
  const [showImportModal, setShowImportModal] = useState(false);

  const handleCopyAiPrompt = async () => {
    const prompt = buildLessonPlanCsvPrompt({ classes: filters.classes, subjects });
    try {
      await navigator.clipboard.writeText(prompt);
      toast.success(t('lessonPlan:import.promptCopied'));
    } catch {
      toast.error(t('lessonPlan:import.promptCopyFailed'));
    }
  };

  const handleExport = async (lessonId, lang) => {
    try {
      await lessonService.exportLessonDocx(lessonId, lang);
    } catch {
      toast.error(t('lessonPlan:export.failed'));
    }
  };
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState(() => ({
    ...getInitialFormData(),
    ...(initialNewLesson.active ? initialNewLesson.formData : {}),
    ...(initialReteachPlan.active
      ? { ...initialReteachPlan.formData, description: String(location.state?.reteachOutline || '') }
      : {})
  }));
  const [generatingSection, setGeneratingSection] = useState(false);
  const [generatedStandards, setGeneratedStandards] = useState([]);
  const [adminNoteLessonId, setAdminNoteLessonId] = useState(null);
  const [adminNoteText, setAdminNoteText] = useState('');
  const [adminNoteSaving, setAdminNoteSaving] = useState(false);
  const [evaluationLessonId, setEvaluationLessonId] = useState(null);
  const [showEvaluationModal, setShowEvaluationModal] = useState(false);
  const [reviewModalState, setReviewModalState] = useState({
    open: false,
    lessonId: null,
    lessonTitle: '',
    finalStatus: 'approved',
  });

  const { getAvailableDraft, clear: clearDraft } = useLessonPlanPersistence(editingId, formData);

  // The prefill is read once from the URL; clearing it keeps a refresh or a
  // later "New lesson" click from reopening the reteach lesson.
  useEffect(() => {
    if (hasPrefill) {
      setSearchParams({}, { replace: true });
    }
  }, [hasPrefill, setSearchParams]);

  const checkAndPromptDraft = (lesson = null) => {
    const draft = getAvailableDraft(lesson?.updatedAt);
    if (draft) {
      const timeStr = format(draft.timestamp, 'MMM d, HH:mm');
      toast((t_toast) => (
        <div className="draft-prompt">
          <p style={{ margin: '0 0 8px 0', fontSize: '14px' }}>
            {t('lessonPlan:toasts.draftAvailable', { time: timeStr })}
          </p>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button 
              className="btn btn-sm btn-primary"
              onClick={() => {
                setFormData(prev => ({ ...prev, ...draft.data }));
                toast.success(t('lessonPlan:toasts.draftRestored'));
                toast.dismiss(t_toast.id);
              }}
            >
              Restore
            </button>
            <button 
              className="btn btn-sm btn-secondary"
              onClick={() => {
                clearDraft();
                toast.dismiss(t_toast.id);
              }}
            >
              Discard
            </button>
          </div>
        </div>
      ), { duration: 6000, position: 'top-center' });
    }
  };

  const openCreate = () => {
    setEditingId(null);
    setFormData(getInitialFormData());
    setGeneratedStandards([]);
    setShowModal(true);
    // Use setTimeout to allow state update to settle before checking draft
    setTimeout(() => checkAndPromptDraft(), 100);
  };

  const openEdit = (lesson) => {
    setEditingId(lesson._id);
    setFormData(lessonToFormData(lesson));
    setShowModal(true);
    // Check if there's a newer local draft than the server version
    setTimeout(() => checkAndPromptDraft(lesson), 100);
  };

  const closeModal = () => {
    pendingReteachRef.current = null;
    setShowModal(false);
    setEditingId(null);
    setFormData(getInitialFormData());
    setGeneratedStandards([]);
  };

  const handleGenerateFromTitle = async (formDataArg) => {
    if (!formDataArg.classId || !formDataArg.subjectId || !formDataArg.title?.trim()) {
      toast.error(t('lessonPlan:toasts.requireClassSubjectTitle'));
      return;
    }
    setGeneratingSection(true);
    const requestedLanguages = buildRequestedLanguages(
      formDataArg.aiPrimaryLanguage,
      formDataArg.aiSecondaryLanguage
    );
    const normalizedRequestedLanguages = requestedLanguages.length > 0 ? requestedLanguages : ['en'];
    const result = await dispatch(
      generateSection({
        title: formDataArg.title.trim(),
        subjectId: formDataArg.subjectId,
        classId: formDataArg.classId,
        contextText: formDataArg.contextText ?? '',
        extractedMaterialText: formDataArg.extractedMaterialText ?? '',
        lessonPlanId: editingId ?? null,
        requestedLanguages: normalizedRequestedLanguages,
        primaryLanguage: formDataArg.aiPrimaryLanguage || 'en',
        secondaryLanguage: formDataArg.aiSecondaryLanguage || '',
      })
    );
    setGeneratingSection(false);
    if (generateSection.fulfilled.match(result)) {
      const g = result.payload?.generated || {};
      const standards = result.payload?.standards || [];
      const standardIds = standards.map((s) => s.standardId).filter(Boolean);
      const generatedStages =
        Array.isArray(g.stages) && g.stages.length > 0
          ? g.stages.map((s) => ({
              name: s.name || '',
              procedure: s.procedure || '',
              materials: s.materials || '',
              timing: s.timing || '',
            }))
          : null;
      setFormData((prev) => ({
        ...prev,
        summary: prev.summary || g.summary || '',
        description: prev.description || g.description || '',
        teachingObjectives: prev.teachingObjectives || g.teachingObjectives || '',
        vocabulary: prev.vocabulary || g.vocabulary || '',
        homework: prev.homework || g.homework || '',
        previousKnowledge: prev.previousKnowledge || g.previousKnowledge || '',
        characterTraitLinks: prev.characterTraitLinks || g.characterTraitLinks || '',
        techIntegration: prev.techIntegration || g.techIntegration || '',
        standardIds: standardIds.length > 0 ? standardIds : prev.standardIds,
        stages: generatedStages || prev.stages,
      }));
      setGeneratedStandards(standards);
      toast.success(t('lessonPlan:toasts.sectionsGenerated'));
    } else {
      toast.error(result.payload || t('lessonPlan:toasts.generationFailed'));
    }
  };

  const handleSubmitForm = async (payload) => {
    if (editingId) {
      const result = await dispatch(updateLesson({ id: editingId, lessonData: payload }));
      if (updateLesson.fulfilled.match(result)) {
        toast.success(t('lessonPlan:toasts.updated'));
        clearDraft(); // Clear persistence on success
        closeModal();
      } else {
        toast.error(result.payload || t('lessonPlan:toasts.updateFailed'));
      }
    } else {
      const result = await dispatch(createLesson(payload));
      if (createLesson.fulfilled.match(result)) {
        toast.success(t('lessonPlan:toasts.saved'));
        clearDraft(); // Clear persistence on success
        const reteach = pendingReteachRef.current;
        pendingReteachRef.current = null;
        const createdLessonId = result.payload?.lesson?._id;
        if (reteach && createdLessonId) {
          try {
            await curriculumLoopService.recordRoundAction({
              cycleId: reteach.cycleId,
              plannedRound: reteach.plannedRound,
              type: 'reteach_lesson',
              refId: createdLessonId,
              refModel: 'LessonPlan'
            });
          } catch {
            toast.error(t('lessonPlan:toasts.reteachLinkFailed'));
          }
        }
        closeModal();
        if (reteach?.returnTo) navigate(reteach.returnTo);
      } else {
        toast.error(result.payload || t('lessonPlan:toasts.saveFailed'));
      }
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm(t('lessonPlan:toasts.confirmDelete'))) return;
    const result = await dispatch(deleteLesson(id));
    if (deleteLesson.fulfilled.match(result)) {
      toast.success(t('lessonPlan:toasts.deleted'));
    } else {
      toast.error(result.payload || t('lessonPlan:toasts.deleteFailed'));
    }
  };

  const openAdminNote = (lesson) => {
    setAdminNoteLessonId(lesson._id);
    setAdminNoteText(lesson.adminNoteToTeacher || '');
  };

  const closeAdminNoteModal = () => {
    setAdminNoteLessonId(null);
    setAdminNoteText('');
  };

  const openEvaluationModal = async (lesson) => {
    setEvaluationLessonId(lesson._id);
    setShowEvaluationModal(true);
    await dispatch(fetchLessonEvaluationHistory({ id: lesson._id, page: 1, limit: 10 }));
  };

  const closeEvaluationModal = () => {
    setShowEvaluationModal(false);
    setEvaluationLessonId(null);
  };

  const handleTriggerEvaluation = async (
    lessonId,
    { forceReevaluate = false, openModal = true, reason = '' } = {}
  ) => {
    const result = await dispatch(
      triggerLessonEvaluation({
        id: lessonId,
        forceReevaluate,
        reason,
      })
    );

    if (triggerLessonEvaluation.fulfilled.match(result)) {
      const cached = Boolean(result.payload?.data?.cached);
      toast.success(cached ? t('lessonPlan:toasts.usingCachedEvaluation') : t('lessonPlan:toasts.evaluated'));
      await dispatch(fetchLessonEvaluationHistory({ id: lessonId, page: 1, limit: 10 }));
      if (openModal) {
        setEvaluationLessonId(lessonId);
        setShowEvaluationModal(true);
      }
    } else {
      const errorMessage = result.payload?.message || t('lessonPlan:toasts.evaluateFailed');
      toast.error(errorMessage);
    }
  };

  const handleSaveAdminNote = async (text) => {
    if (adminNoteLessonId == null) return;
    setAdminNoteSaving(true);
    const result = await dispatch(
      updateLessonPlanAdminNote({
        id: adminNoteLessonId,
        adminNoteToTeacher: text,
      })
    );
    setAdminNoteSaving(false);
    if (updateLessonPlanAdminNote.fulfilled.match(result)) {
      toast.success(t('lessonPlan:toasts.noteSaved'));
      closeAdminNoteModal();
    } else {
      toast.error(result.payload || t('lessonPlan:toasts.noteSaveFailed'));
    }
  };

  const handleReviewLessonStatus = async ({ lessonId, finalStatus, comments = '' }) => {
    const result = await dispatch(
      reviewLessonPlan({
        id: lessonId,
        finalStatus,
        comments,
      })
    );

    if (reviewLessonPlan.fulfilled.match(result)) {
      const label = String(finalStatus || '').replace('_', ' ');
      toast.success(t('lessonPlan:toasts.markedAs', { status: label }));
    } else {
      toast.error(result.payload?.message || t('lessonPlan:toasts.statusUpdateFailed'));
    }
  };

  const openReviewModal = ({ lesson, finalStatus }) => {
    setReviewModalState({
      open: true,
      lessonId: lesson?._id || null,
      lessonTitle: lesson?.title || '',
      finalStatus,
    });
  };

  const closeReviewModal = () => {
    setReviewModalState((prev) => ({
      ...prev,
      open: false,
    }));
  };

  const handleConfirmReviewModal = async (comments) => {
    const { lessonId, finalStatus } = reviewModalState;
    if (!lessonId) return;
    await handleReviewLessonStatus({ lessonId, finalStatus, comments });
    closeReviewModal();
  };

  const showToolbar = canFilterBySubject || canFilterAsAdmin;

  return (
    <div className="lesson-plan-page">
      <div className="page-header">
        <div>
          <h1>{t('lessonPlan:page.title')}</h1>
          <p className="text-muted">{t('lessonPlan:page.subtitle')}</p>
        </div>
        <div style={{ display: 'flex', gap: 'var(--spacing-sm)', flexWrap: 'wrap' }}>
          {canManageLessonPlans && (
            <button className="btn btn-secondary" onClick={handleCopyAiPrompt}>
              <HiOutlineClipboardCopy size={20} />
              {t('lessonPlan:import.copyPrompt')}
            </button>
          )}
           
          {canManageLessonPlans && (
            <button className="btn btn-secondary" onClick={() => setShowImportModal(true)}>
              <HiOutlineUpload size={20} />
              {t('lessonPlan:page.importCsv')}
            </button>
          )}
          <button className="btn btn-primary" onClick={openCreate}>
            <HiOutlinePlus size={20} />
            {t('lessonPlan:page.newLesson')}
          </button>
        </div>
      </div>

      <div className="lessons-list mt-lg">
        {showToolbar && (
          <LessonPlanToolbar
            canFilterAsAdmin={canFilterAsAdmin}
            canFilterBySubject={canFilterBySubject}
            teachers={teachers}
            filterClasses={filterClasses}
            filterSubjects={filterSubjects}
            subjects={subjects}
            selectedTeacherFilter={selectedTeacherFilter}
            setSelectedTeacherFilter={setSelectedTeacherFilter}
            selectedClassFilter={selectedClassFilter}
            setSelectedClassFilter={setSelectedClassFilter}
            selectedSubjectFilter={selectedSubjectFilter}
            setSelectedSubjectFilter={setSelectedSubjectFilter}
            startDateFilter={startDateFilter}
            setStartDateFilter={setStartDateFilter}
            endDateFilter={endDateFilter}
            setEndDateFilter={setEndDateFilter}
          />
        )}

        {loading ? (
          <div className="loading-container">
            <div className="spinner" />
          </div>
        ) : (
          <LessonPlanTable
            lessons={lessons}
            canFilterAsAdmin={canFilterAsAdmin}
            canManageLessonPlans={canManageLessonPlans}
            canReviewLessonPlans={canReviewLessonPlans}
            canManageLesson={canManageLesson}
            onEdit={openEdit}
            onDelete={handleDelete}
            onExport={handleExport}
            onAdminNote={openAdminNote}
            onOpenEvaluation={openEvaluationModal}
            onTriggerEvaluation={handleTriggerEvaluation}
            onRequestReviewAction={openReviewModal}
            evaluationLoadingByLessonId={evaluationLoadingByLessonId}
            reviewLoadingByLessonId={reviewLoadingByLessonId}
          />
        )}
      </div>

      {showImportModal && (
        <ImportLessonPlansModal
          onClose={() => setShowImportModal(false)}
          onImported={() => dispatch(fetchLessons({ academicYear }))}
        />
      )}

      <LessonPlanFormModal
        open={showModal}
        onClose={closeModal}
        editingId={editingId}
        formData={formData}
        setFormData={setFormData}
        classes={filters.classes}
        subjects={subjects}
        academicYear={academicYear}
        onSubmit={handleSubmitForm}
        onGenerateSection={handleGenerateFromTitle}
        generatingSection={generatingSection}
        generatedStandards={generatedStandards}
      />

      <AdminNoteModal
        lessonId={adminNoteLessonId}
        initialText={adminNoteText}
        onClose={closeAdminNoteModal}
        onSave={handleSaveAdminNote}
        saving={adminNoteSaving}
      />

      <ReviewStatusModal
        open={reviewModalState.open}
        lessonTitle={reviewModalState.lessonTitle}
        finalStatus={reviewModalState.finalStatus}
        saving={Boolean(reviewLoadingByLessonId?.[reviewModalState.lessonId])}
        onClose={closeReviewModal}
        onConfirm={handleConfirmReviewModal}
      />

      <EvaluationFeedbackModal
        open={showEvaluationModal && Boolean(evaluationLessonId)}
        onClose={closeEvaluationModal}
        lesson={lessons.find((lesson) => lesson._id === evaluationLessonId) || null}
        historyData={evaluationLessonId ? evaluationHistoryByLessonId?.[evaluationLessonId] : null}
        loading={evaluationLessonId ? Boolean(evaluationHistoryLoadingByLessonId?.[evaluationLessonId]) : false}
        reevaluating={evaluationLessonId ? Boolean(evaluationLoadingByLessonId?.[evaluationLessonId]) : false}
        onReevaluate={() =>
          evaluationLessonId
            ? handleTriggerEvaluation(evaluationLessonId, { forceReevaluate: true, openModal: true })
            : Promise.resolve()
        }
        errorMessage={evaluationLessonId ? evaluationErrorByLessonId?.[evaluationLessonId] : ''}
      />
    </div>
  );
};

export default LessonPlanPage;
