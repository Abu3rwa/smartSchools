import { useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { HiOutlineChevronLeft } from "react-icons/hi";
import assignmentService from "../../../services/assignmentService";
import gradebookConfigService from "../../../services/gradebookConfigService";
import practiceService from "../../../services/practiceService";
import { selectClasses } from "../../../store/slices/classSlice";
import { selectSubjects } from "../../../store/slices/subjectSlice";
import {
  fetchStudentsByClass,
  selectClassStudents,
} from "../../../store/slices/studentSlice";
import {
  fetchMyClasses,
  selectMyClasses,
} from "../../../store/slices/teacherSlice";
import { selectCurrentAcademicYear } from "../../../store/slices/uiSlice";
import { selectUser } from "../../../store/slices/authSlice";
import { selectHasFeature } from "../../../store/slices/schoolFeaturesSlice";
import AssignmentsHeader from "./components/AssignmentsHeader";
import AssignmentsPanel from "./components/AssignmentsPanel";
import CreateAssignmentForm from "./components/CreateAssignmentForm";
import AssignmentGradePanel from "./components/AssignmentGradePanel";
import ClassroomPanel from "./components/ClassroomPanel";
import GoogleFormsPanel from "./components/GoogleFormsPanel";
import GoogleFormResultsPanel from "./components/GoogleFormResultsPanel";
import InAppQuizReviewPanel from "./components/InAppQuizReviewPanel";
import ClassworkBehaviorModal from "../../../components/grades/ClassworkBehaviorModal";
import useAssignmentsPageState from "./hooks/useAssignmentsPageState";
import useGoogleClassroom from "./hooks/useGoogleClassroom";
import useSupportWork from "./hooks/useSupportWork";
import { filterSupportWork, supportWorkInScope } from "./utils/supportWork";
import googleFormsService from "../../../services/googleFormsService";
import { buildPublishConfirmation } from "./utils/publishConfirmation";
import { getChangedStudentIds, getRowMaxMarks } from "./utils/gradeEntry";
import { googleConnectionNotice } from "./utils/googleConnectionNotice";
import useFocusTrap from "../../../hooks/useFocusTrap";
import { isClassworkAssignment } from "../../../components/grades/classworkBehaviorUtils";
import {
  filterAndSortAssignments,
  getAssignmentMetrics,
  getStatusCounts,
  isAwaitingGrading,
} from "./utils/assignmentListPresentation";
import {
  normalizeGradeStudentsFromClassStudents,
  sortGradeStudentsByName,
} from "./utils/assignmentPresentation";
import { driveUploadErrorMessage } from "./utils/driveAttachmentErrors";
import { getInAppQuizError } from "./utils/inAppQuizQuestions";
import { resolveInAppCategory } from "./utils/assignmentCategory";
import { buildQuizResultCard } from "./utils/quizResultCard";
import { saveQuizResultCard } from "./utils/quizResultCardImage";
import "./AssignmentsPage.css";

const PAGE_SIZE = 10;

const AssignmentsPage = () => {
  const { t, i18n } = useTranslation(["assignments"]);
  const [searchParams, setSearchParams] = useSearchParams();
  const dispatch = useDispatch();
  const classes = useSelector(selectClasses);
  const subjects = useSelector(selectSubjects);
  const classStudents = useSelector(selectClassStudents);
  const myClasses = useSelector(selectMyClasses);
  const academicYear = useSelector(selectCurrentAcademicYear);
  const user = useSelector(selectUser);
  const openGradingId = useRef(null);
  const behaviorDialogRef = useRef(null);
  // Rows as last loaded; null until they load, or if loading fails.
  const [savedGradeRows, setSavedGradeRows] = useState(null);
  // Students shown by "Ungraded only", fixed when it is switched on so a row
  // stays put while its mark is being typed.
  const [ungradedFilterIds, setUngradedFilterIds] = useState(null);
  const [behaviorStudent, setBehaviorStudent] = useState(null);
  const [resultCardStudentId, setResultCardStudentId] = useState(null);
  const [googleFormResults, setGoogleFormResults] = useState(null);
  const [quizReviewData, setQuizReviewData] = useState(null);
  const [quizReviewLoading, setQuizReviewLoading] = useState(false);
  const [quizResponsesError, setQuizResponsesError] = useState("");
  const [quizResultsAssignment, setQuizResultsAssignment] = useState(null);
  const [quizResultsState, setQuizResultsState] = useState({
    data: null,
    loading: false,
    error: "",
  });
  const openQuizId = useRef(null);
  const [loadingGoogleFormResults, setLoadingGoogleFormResults] =
    useState(false);
  const [createFormOpen, setCreateFormOpen] = useState(false);
  const [draftSaving, setDraftSaving] = useState(false);
  const [activeTab, setActiveTab] = useState("assignments");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortKey, setSortKey] = useState("created");
  const [selectedMonth, setSelectedMonth] = useState(
    () => new Date().getMonth() + 1,
  );
  // The view to go back to while only work awaiting grading is listed.
  const [viewBeforeAwaiting, setViewBeforeAwaiting] = useState(null);
  const awaitingOnly = viewBeforeAwaiting !== null;
  const awaitingPillRef = useRef(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkBusy, setBulkBusy] = useState("");
  const [gradebookCategories, setGradebookCategories] = useState([]);

  useEffect(() => {
    if (
      searchParams.has("google_forms_connected") ||
      searchParams.has("google_forms_error")
    ) {
      setActiveTab("integrations");
    }
  }, [searchParams]);

  useEffect(() => {
    if (
      !searchParams.has("drive_connected") &&
      !searchParams.has("drive_error")
    )
      return;
    if (searchParams.has("drive_connected")) {
      toast.success(t("assignments:driveAttachments.connected"));
    } else {
      toast.error(t("assignments:driveAttachments.connectFailed"));
    }
    const next = new URLSearchParams(searchParams);
    next.delete("drive_connected");
    next.delete("drive_error");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, t]);

  const {
    assignmentTypes,
    setAssignmentTypes,
    assignments,
    setAssignments,
    loading,
    setLoading,
    submitting,
    setSubmitting,
    submittingGrades,
    setSubmittingGrades,
    excuseBusyStudentId,
    setExcuseBusyStudentId,
    selectedClass,
    setSelectedClass,
    selectedSubject,
    setSelectedSubject,
    selectedStatus,
    setSelectedStatus,
    gradingAssignment,
    setGradingAssignment,
    editingAssignment,
    setEditingAssignment,
    gradeRows,
    setGradeRows,
    gradeStudents,
    setGradeStudents,
    form,
    setForm,
    resetForm,
    canCreateAssignments,
    availableClasses,
    availableSubjects,
  } = useAssignmentsPageState({
    user,
    classes,
    subjects,
    myClasses,
    academicYear,
  });

  const classroom = useGoogleClassroom({
    user,
    selectedClass,
    selectedSubject,
    academicYear,
    assignments,
  });

  const metrics = useMemo(
    () => getAssignmentMetrics(assignments),
    [assignments],
  );

  const filteredAssignments = useMemo(
    () =>
      filterAndSortAssignments({
        assignments,
        status: selectedStatus,
        search: searchTerm,
        sortKey,
        month: selectedMonth,
        awaitingOnly,
        language: i18n.language,
      }),
    [
      assignments,
      awaitingOnly,
      i18n.language,
      searchTerm,
      selectedMonth,
      selectedStatus,
      sortKey,
    ],
  );

  const statusCounts = useMemo(
    () =>
      awaitingOnly
        ? getStatusCounts(assignments.filter(isAwaitingGrading))
        : metrics.statusCounts,
    [assignments, awaitingOnly, metrics.statusCounts],
  );

  const hasSupport = useSelector((state) =>
    selectHasFeature(state, "curriculumLoop"),
  );
  const supportWork = useSupportWork({
    enabled: hasSupport && user?.role === "teacher",
    academicYear,
  });
  const supportInScope = useMemo(
    () =>
      supportWorkInScope(supportWork.items, {
        classId: selectedClass,
        subjectId: selectedSubject,
      }),
    [supportWork.items, selectedClass, selectedSubject],
  );
  const supportRows = useMemo(
    () =>
      filterSupportWork(supportInScope, {
        month: selectedMonth,
        search: searchTerm,
      }),
    [supportInScope, selectedMonth, searchTerm],
  );

  const pageCount = Math.max(
    1,
    Math.ceil(filteredAssignments.length / PAGE_SIZE),
  );
  const safePage = Math.min(currentPage, pageCount);
  const pagedAssignments = useMemo(
    () =>
      filteredAssignments.slice(
        (safePage - 1) * PAGE_SIZE,
        safePage * PAGE_SIZE,
      ),
    [filteredAssignments, safePage],
  );

  const allVisibleSelected =
    pagedAssignments.length > 0 &&
    pagedAssignments.every((assignment) => selectedIds.has(assignment.id));
  const someVisibleSelected = pagedAssignments.some((assignment) =>
    selectedIds.has(assignment.id),
  );

  useEffect(() => {
    if (form.createGoogleForm && selectedClass) {
      dispatch(fetchStudentsByClass(selectedClass));
    }
  }, [dispatch, form.createGoogleForm, selectedClass]);

  const fetchAssignmentTypes = async () => {
    try {
      const response = await assignmentService.getAssignmentTypes();
      const items = response?.data?.items || [];
      setAssignmentTypes(items);
      setForm((prev) => ({
        ...prev,
        assignmentTypeId: prev.assignmentTypeId || items[0]?.id || "",
      }));
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          t("assignments:toasts.loadTypesFailed"),
      );
    }
  };

  const fetchAssignments = async () => {
    if (!selectedClass) {
      setAssignments([]);
      return;
    }

    setLoading(true);
    try {
      const response = await assignmentService.getAssignments({
        classId: selectedClass,
        subjectId: selectedSubject || undefined,
        academicYear,
        limit: 100,
      });
      setAssignments(response?.data?.items || []);
      setSelectedIds(new Set());
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          t("assignments:toasts.loadAssignmentsFailed"),
      );
      setAssignments([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.role === "teacher") dispatch(fetchMyClasses());
    fetchAssignmentTypes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [academicYear, dispatch, user?.role]);

  useEffect(() => {
    let active = true;
    gradebookConfigService
      .getCategories(academicYear)
      .then((result) => {
        if (active) {
          setGradebookCategories(Array.isArray(result?.data) ? result.data : []);
        }
      })
      .catch(() => {
        if (active) setGradebookCategories([]);
      });
    return () => {
      active = false;
    };
  }, [academicYear]);

  useEffect(() => {
    if (!selectedClass && availableClasses.length > 0) {
      setSelectedClass(availableClasses[0]._id);
    }
  }, [availableClasses, selectedClass, setSelectedClass]);

  useEffect(() => {
    const subjectIds = availableSubjects.map((subject) =>
      (subject._id || subject).toString(),
    );
    if (selectedSubject && !subjectIds.includes(selectedSubject)) {
      setSelectedSubject("");
    }
  }, [availableSubjects, selectedSubject, setSelectedSubject]);

  useEffect(() => {
    fetchAssignments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClass, selectedSubject, academicYear]);

  useEffect(() => {
    setCurrentPage(1);
    setSelectedIds(new Set());
  }, [
    selectedStatus,
    searchTerm,
    selectedClass,
    selectedSubject,
    selectedMonth,
    awaitingOnly,
  ]);

  useEffect(() => {
    setCurrentPage(1);
  }, [sortKey]);

  useEffect(() => {
    if (currentPage > pageCount) setCurrentPage(pageCount);
  }, [currentPage, pageCount]);

  const handleClassChange = (classId) => {
    if (classId !== selectedClass) {
      // A lesson plan belongs to one class and subject, so the previous
      // scope's picks would be rejected by the server's link validator.
      setForm((prev) => ({
        ...prev,
        scope: "class",
        studentIds: [],
        lessonPlanIds: [],
      }));
      setSearchTerm("");
    }
    setSelectedClass(classId);
  };

  const handleSubjectChange = (subjectId) => {
    if (subjectId !== selectedSubject) {
      setForm((prev) =>
        prev.lessonPlanIds?.length ? { ...prev, lessonPlanIds: [] } : prev,
      );
    }
    setSearchTerm("");
    setSelectedSubject(subjectId);
  };

  const handleMonthChange = (value) => {
    setSelectedMonth(value ? Number(value) : "");
  };

  const clearAwaitingFilter = () => {
    if (!viewBeforeAwaiting) return;
    setSelectedStatus(viewBeforeAwaiting.status);
    setSelectedMonth(viewBeforeAwaiting.month);
    setSortKey(viewBeforeAwaiting.sortKey);
    setViewBeforeAwaiting(null);
  };

  const toggleAwaitingFilter = () => {
    if (awaitingOnly && activeTab === "assignments") {
      clearAwaitingFilter();
      return;
    }
    setActiveTab("assignments");
    if (!awaitingOnly) {
      setViewBeforeAwaiting({
        status: selectedStatus,
        month: selectedMonth,
        sortKey,
      });
    }
    setSelectedStatus("all");
    setSelectedMonth("");
    setSearchTerm("");
    setSortKey("needsGrading");
  };

  const openCreateDrawer = () => {
    setActiveTab("assignments");
    setEditingAssignment(null);
    resetForm();
    // The type list shows its first option, so the form must hold it too.
    setForm((prev) => ({
      ...prev,
      assignmentTypeId: assignmentTypes[0]?.id || "",
    }));
    setCreateFormOpen(true);
  };

  const onStartCreateAssignment = () => openCreateDrawer();

  const buildAssignmentPayload = ({ publishNow, postToClassroom }) => {
    const pendingDriveFiles = Array.isArray(form.pendingDriveFiles)
      ? form.pendingDriveFiles
      : [];
    return {
      classId: selectedClass,
      subjectId: selectedSubject,
      assignmentTypeId: form.assignmentTypeId,
      title: form.title.trim(),
      summary: (form.summary || "").trim(),
      instructions: form.instructions.trim(),
      lessonPlanIds:
        Array.isArray(form.lessonPlanIds) && form.lessonPlanIds.length > 0
          ? form.lessonPlanIds
          : undefined,
      links:
        Array.isArray(form.links) && form.links.length > 0
          ? form.links
          : undefined,
      dueDate: form.dueDate || undefined,
      maxMarks: form.createInAppQuiz
        ? Math.max(1, (form.inAppQuizQuestions || []).length)
        : Number(form.maxMarks || 10),
      publishNow,
      classroomPublish:
        pendingDriveFiles.length > 0 ? undefined : postToClassroom || undefined,
      notifyOnAssign: form.notifyOnAssign,
      notifyAudience: form.notifyAudience || "both",
      notifyOnGrade: form.notifyOnGrade,
      createGoogleForm: Boolean(form.createGoogleForm),
      scope: form.createGoogleForm
        ? form.scope || "class"
        : editingAssignment?.scope || "class",
      studentIds:
        form.createGoogleForm && form.scope === "selected_students"
          ? form.studentIds || []
          : !form.createGoogleForm &&
              editingAssignment?.scope === "selected_students"
            ? editingAssignment.studentIds || []
            : [],
      ...(form.createGoogleForm && !editingAssignment?.googleForm?.responderUri
        ? {
            metadata: {
              googleForm: {
                questions: form.googleFormQuestions || [],
              },
            },
          }
        : {}),
      ...(!form.createGoogleForm &&
      editingAssignment?.googleForm &&
      !editingAssignment.googleForm.responderUri
        ? { metadata: null }
        : {}),
      ...(form.createInAppQuiz && (form.inAppQuizQuestions || []).length > 0
        ? {
            metadata: {
              inAppQuiz: {
                questions: form.inAppQuizQuestions,
                gradebookCategory: form.inAppQuizCategory || undefined,
                resultsVisibility:
                  form.inAppQuizResultsVisibility || "manual_release",
              },
            },
          }
        : {}),
      academicYear,
      removeAttachmentIds:
        Array.isArray(form.removeAttachmentIds) &&
        form.removeAttachmentIds.length > 0
          ? form.removeAttachmentIds
          : undefined,
    };
  };

  const onCreateAssignment = async (event) => {
    event.preventDefault();
    if (!selectedClass || !selectedSubject) {
      toast.error(t("assignments:toasts.selectClassSubject"));
      return;
    }
    if (!form.assignmentTypeId || !form.title.trim()) {
      toast.error(t("assignments:toasts.typeTitleRequired"));
      return;
    }
    if (
      form.createGoogleForm &&
      form.scope === "selected_students" &&
      (!Array.isArray(form.studentIds) || form.studentIds.length === 0)
    ) {
      toast.error(t("assignments:googleForms.selectStudents"));
      return;
    }

    const submitAction = event.nativeEvent?.submitter?.value || "";
    const publishNow = editingAssignment
      ? form.publishNow
      : submitAction === "publish";

    if (
      publishNow &&
      form.createGoogleForm &&
      !editingAssignment?.googleForm?.responderUri
    ) {
      const missingRubricIndex = (form.googleFormQuestions || []).findIndex(
        (question) =>
          question.type === "short_answer" &&
          !String(question.modelAnswer || "").trim() &&
          !String(question.rubric || "").trim(),
      );
      if (missingRubricIndex >= 0) {
        toast.error(
          t("assignments:googleForms.rubricRequired", {
            number: missingRubricIndex + 1,
          }),
        );
        return;
      }
    }

    if (form.createInAppQuiz) {
      const inAppQuizQuestions = form.inAppQuizQuestions || [];
      if (publishNow && inAppQuizQuestions.length === 0) {
        toast.error(t("assignments:inAppQuiz.validation.needQuestion"));
        return;
      }
      if (inAppQuizQuestions.length > 0) {
        const problem = getInAppQuizError(inAppQuizQuestions);
        if (problem) {
          toast.error(
            t(`assignments:inAppQuiz.validation.${problem.key}`, {
              number: problem.number,
            }),
          );
          return;
        }
        const selectedType = assignmentTypes.find(
          (item) => String(item.id) === String(form.assignmentTypeId),
        );
        const category = resolveInAppCategory({
          typeCategory: selectedType?.gradebookCategory,
          storedCategory: form.inAppQuizCategory,
          categories: gradebookCategories,
        });
        if (
          gradebookCategories.length > 0 &&
          category.declared &&
          !category.isActive
        ) {
          toast.error(t("assignments:form.noCategoryToast"));
          return;
        }
      }
    }

    const existingClassroomLink = editingAssignment?.id
      ? classroom.links[editingAssignment.id]
      : null;
    const postToClassroom =
      classroom.ready &&
      Boolean(form.classroomPublish) &&
      !existingClassroomLink;
    const pendingDriveFiles = Array.isArray(form.pendingDriveFiles)
      ? form.pendingDriveFiles
      : [];
    const shouldPublishSavedDraft = Boolean(
      publishNow &&
      editingAssignment?.id &&
      editingAssignment.status !== "published",
    );
    const deferPublish =
      pendingDriveFiles.length > 0 &&
      publishNow &&
      (!editingAssignment?.id || editingAssignment.status !== "published");
    const confirmation = buildPublishConfirmation({
      t,
      publishing: publishNow && editingAssignment?.status !== "published",
      notifyOnAssign: form.notifyOnAssign,
      notifyAudience: form.notifyAudience,
      classroomPost: postToClassroom
        ? {
            course: classroom.mapping?.courseName || "",
            email: classroom.connection.email || "",
          }
        : null,
    });
    if (confirmation && !window.confirm(confirmation)) return;

    setSubmitting(true);
    try {
      const payload = buildAssignmentPayload({
        publishNow: deferPublish ? false : publishNow,
        postToClassroom,
      });

      const files = form.attachmentFiles || [];

      let saved;
      if (editingAssignment?.id) {
        saved = await assignmentService.updateAssignment(
          editingAssignment.id,
          payload,
          files,
        );
      } else {
        saved = await assignmentService.createAssignment(payload, files);
      }
      classroom.reportOutcome(saved?.data?.classroom);

      const savedAssignment = saved?.data?.assignment;
      const driveAssignmentId =
        editingAssignment?.id || savedAssignment?.id || savedAssignment?._id;
      if (pendingDriveFiles.length > 0) {
        if (!driveAssignmentId) {
          toast.error(t("assignments:driveAttachments.uploadFailed"));
          return;
        }

        try {
          const driveResponse = await assignmentService.uploadDriveAttachments(
            driveAssignmentId,
            pendingDriveFiles,
          );
          setForm((prev) => ({
            ...prev,
            existingDriveAttachments:
              driveResponse?.data?.driveAttachments ||
              prev.existingDriveAttachments ||
              [],
            pendingDriveFiles: [],
          }));
        } catch (error) {
          if (!editingAssignment?.id && savedAssignment) {
            setEditingAssignment({ ...savedAssignment, id: driveAssignmentId });
            setForm((prev) => ({ ...prev, publishNow }));
          }
          toast.error(driveUploadErrorMessage(t, error));
          return;
        }
      }

      if (deferPublish || shouldPublishSavedDraft) {
        if (savedAssignment) {
          setEditingAssignment({ ...savedAssignment, id: driveAssignmentId });
        }
        if (!editingAssignment?.id) {
          setForm((prev) => ({ ...prev, publishNow: true }));
        }
        const published = await assignmentService.publishAssignment(
          driveAssignmentId,
          {
            notifyOnAssign: form.notifyOnAssign,
            notifyAudience: form.notifyAudience || "both",
            classroomPublish: postToClassroom || undefined,
          },
        );
        classroom.reportOutcome(published?.data?.classroom);
      }

      toast.success(
        editingAssignment?.id
          ? t("assignments:toasts.updated")
          : t("assignments:toasts.created"),
      );

      setEditingAssignment(null);
      resetForm();
      setCreateFormOpen(false);
      await fetchAssignments();
    } catch (error) {
      toast.error(
        error.response?.data?.code === "FIREBASE_UPLOAD_DISABLED"
          ? t("assignments:toasts.uploadsDisabled")
          : error.response?.data?.message ||
              (editingAssignment?.id
                ? t("assignments:toasts.updateFailed")
                : t("assignments:toasts.createFailed")),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const onEditAssignment = (assignment) => {
    setActiveTab("assignments");
    // The drawer builds its payload from the page selectors, so they must
    // point at the assignment's own class and subject before it opens.
    if (assignment.class?.id) setSelectedClass(assignment.class.id);
    if (assignment.subject?.id) setSelectedSubject(assignment.subject.id);
    setCreateFormOpen(true);
    setEditingAssignment(assignment);
    setForm((prev) => ({
      ...prev,
      assignmentTypeId: assignment.assignmentType?.id || prev.assignmentTypeId,
      title: assignment.title || "",
      summary: assignment.summary || "",
      instructions: assignment.instructions || "",
      lessonPlanIds: Array.isArray(assignment.lessonPlanIds)
        ? assignment.lessonPlanIds
        : Array.isArray(assignment.lessonPlans)
          ? assignment.lessonPlans.map((lesson) => lesson.id).filter(Boolean)
          : [],
      links: Array.isArray(assignment.links) ? assignment.links : [],
      existingAttachments: Array.isArray(assignment.attachments)
        ? assignment.attachments
        : [],
      existingDriveAttachments: Array.isArray(assignment.driveAttachments)
        ? assignment.driveAttachments
        : [],
      pendingDriveFiles: [],
      attachmentFiles: [],
      removeAttachmentIds: [],
      dueDate: assignment.dueDate
        ? new Date(assignment.dueDate).toISOString().slice(0, 10)
        : "",
      maxMarks: assignment.maxMarks || 10,
      publishNow: assignment.status === "published",
      classroomPublish: false,
      notifyOnAssign: assignment.notifyOnAssign !== false,
      notifyAudience: assignment.notifyAudience || "both",
      notifyOnGrade: assignment.notifyOnGrade !== false,
      googleFormQuestions: Array.isArray(assignment.googleForm?.questions)
        ? assignment.googleForm.questions
        : [],
      createGoogleForm: Boolean(assignment.googleForm),
      createInAppQuiz: Boolean(assignment.inAppQuiz),
      inAppQuizQuestions: Array.isArray(assignment.inAppQuiz?.questions)
        ? assignment.inAppQuiz.questions
        : [],
      inAppQuizCategory: assignment.inAppQuiz?.gradebookCategory || "",
      inAppQuizResultsVisibility:
        assignment.inAppQuiz?.resultsVisibility || "manual_release",
      scope: assignment.scope || "class",
      studentIds: Array.isArray(assignment.studentIds)
        ? assignment.studentIds
        : [],
    }));
  };

  const closeDrawer = () => {
    setEditingAssignment(null);
    resetForm();
    setCreateFormOpen(false);
  };

  const formHasDraftContent = () =>
    Boolean(
      form.title?.trim() ||
      form.assignmentTypeId ||
      form.summary?.trim() ||
      form.instructions?.trim() ||
      form.links?.length ||
      form.attachmentFiles?.length ||
      form.pendingDriveFiles?.length ||
      form.googleFormQuestions?.length ||
      form.inAppQuizQuestions?.length,
    );

  const onCancelEdit = async () => {
    if (submitting || draftSaving) return;

    // Only a new or already-draft assignment is safe to write on close. A
    // published assignment must not change because the teacher clicked away.
    const canAutosave =
      canCreateAssignments &&
      (!editingAssignment || editingAssignment.status === "draft") &&
      Boolean(
        selectedClass &&
        selectedSubject &&
        form.assignmentTypeId &&
        form.title?.trim(),
      ) &&
      formHasDraftContent();

    if (!canAutosave) {
      closeDrawer();
      return;
    }

    setDraftSaving(true);
    let draftId = editingAssignment?.id || null;
    let savedAssignment = null;
    try {
      const payload = buildAssignmentPayload({ publishNow: false });
      const files = form.attachmentFiles || [];
      const saved = draftId
        ? await assignmentService.updateAssignment(draftId, payload, files)
        : await assignmentService.createAssignment(payload, files);

      savedAssignment = saved?.data?.assignment;
      draftId = draftId || savedAssignment?.id || savedAssignment?._id;

      const pendingDriveFiles = Array.isArray(form.pendingDriveFiles)
        ? form.pendingDriveFiles
        : [];
      if (pendingDriveFiles.length > 0) {
        if (!draftId) {
          toast.error(t("assignments:driveAttachments.uploadFailed"));
          return;
        }
        try {
          await assignmentService.uploadDriveAttachments(
            draftId,
            pendingDriveFiles,
          );
        } catch (error) {
          toast.error(driveUploadErrorMessage(t, error));
          return;
        }
      }

      toast.success(t("assignments:toasts.autoDraftSaved"));
      closeDrawer();
      await fetchAssignments();
    } catch (error) {
      if (!editingAssignment?.id && draftId) {
        setEditingAssignment({ ...savedAssignment, id: draftId });
      }
      toast.error(
        error.response?.data?.code === "FIREBASE_UPLOAD_DISABLED"
          ? t("assignments:toasts.uploadsDisabled")
          : error.response?.data?.message ||
              t("assignments:toasts.autoDraftSaveFailed"),
      );
    } finally {
      setDraftSaving(false);
    }
  };

  const onDeleteAssignment = async (assignment) => {
    const confirmed = window.confirm(
      t("assignments:toasts.confirmDelete", { title: assignment.title }),
    );
    if (!confirmed) return;

    try {
      const response = await assignmentService.deleteAssignment(assignment.id);
      const deletedGrades = response?.data?.deletedGradesCount || 0;
      toast.success(
        deletedGrades > 0
          ? t("assignments:toasts.deletedWithGrades", { count: deletedGrades })
          : t("assignments:toasts.deleted"),
      );
      if (editingAssignment?.id === assignment.id) {
        closeDrawer();
      }
      await fetchAssignments();
    } catch (error) {
      toast.error(
        error.response?.data?.message || t("assignments:toasts.deleteFailed"),
      );
    }
  };

  const [publishingAssignment, setPublishingAssignment] = useState(null);

  const onPublishAssignment = async (assignmentId, notifyAudience = "both") => {
    setPublishingAssignment(assignmentId);
    try {
      const published = await assignmentService.publishAssignment(
        assignmentId,
        {
          notifyOnAssign: true,
          notifyAudience,
        },
      );
      toast.success(t("assignments:toasts.published"));
      classroom.reportOutcome(published?.data?.classroom);
      await fetchAssignments();
    } catch (error) {
      toast.error(
        error.response?.data?.message || t("assignments:toasts.publishFailed"),
      );
    } finally {
      setPublishingAssignment(null);
    }
  };

  const [sendingReminder, setSendingReminder] = useState(null);
  const onSendReminder = async (assignmentId, audience = "both") => {
    setSendingReminder(assignmentId);
    try {
      const res = await assignmentService.sendReminder(assignmentId, {
        tone: "friendly",
        audience,
      });
      const studentCount = res.data?.studentCount ?? 0;
      const gradedStudentCount = res.data?.gradedStudentCount ?? 0;
      if (studentCount > 0) {
        toast.success(
          t("assignments:toasts.reminderSent", {
            count: studentCount,
            audience: t(`assignments:audience.${audience}`),
          }),
        );
      } else {
        toast.error(t("assignments:toasts.reminderFailed"));
      }
      if (gradedStudentCount > 0) {
        toast(
          t("assignments:toasts.reminderSkippedGraded", {
            count: gradedStudentCount,
          }),
          { icon: "ℹ️" },
        );
      }
    } catch (error) {
      toast.error(
        error.response?.status === 409
          ? t("assignments:toasts.allGraded")
          : error.response?.data?.message ||
              t("assignments:toasts.reminderFailed"),
      );
    } finally {
      setSendingReminder(null);
    }
  };

  const [releasingInAppQuiz, setReleasingInAppQuiz] = useState(null);
  const onReleaseInAppQuiz = async (assignment) => {
    const quizId = assignment?.inAppQuiz?.standardAssignmentId;
    if (!quizId || releasingInAppQuiz) return;
    if (!window.confirm(t("assignments:inAppQuiz.releaseConfirm"))) return;
    setReleasingInAppQuiz(assignment.id);
    try {
      const res = await practiceService.releaseAssessmentResults(quizId);
      const updated = res?.data?.updatedCount ?? 0;
      if (updated > 0) {
        toast.success(t("assignments:inAppQuiz.releaseSuccess"));
      } else {
        toast(t("assignments:inAppQuiz.releaseNothing"), { icon: "ℹ️" });
      }
      await fetchAssignments();
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          t("assignments:inAppQuiz.releaseFailed"),
      );
    } finally {
      setReleasingInAppQuiz(null);
    }
  };

  const loadQuizReviews = async (assignment) => {
    setQuizResponsesError("");
    setQuizReviewLoading(true);
    try {
      const res = await practiceService.getInAppQuizReviews(assignment.inAppQuiz.standardAssignmentId);
      if (openQuizId.current === assignment.id) setQuizReviewData(res?.data || {});
    } catch (error) {
      if (openQuizId.current !== assignment.id) return;
      setQuizResponsesError(error.response?.data?.message || t("assignments:quizResponses.loadFailed"));
    } finally {
      if (openQuizId.current === assignment.id) setQuizReviewLoading(false);
    }
  };

  // Re-reads the quiz after a change without blanking the panel, so unsaved
  // edits on other students stay on screen.
  const reloadQuizReviews = async () => {
    const quizId = quizResultsAssignment?.inAppQuiz?.standardAssignmentId;
    if (!quizId) return;
    const res = await practiceService.getInAppQuizReviews(quizId);
    if (openQuizId.current === quizResultsAssignment.id) setQuizReviewData(res?.data || {});
  };

  // Runs one review action, reports a failure as an error (never as success)
  // and tells the panel whether it worked.
  const runQuizReviewAction = async (action, fallbackKey) => {
    try {
      const result = await action();
      await reloadQuizReviews();
      return result ?? true;
    } catch (error) {
      toast.error(error.response?.data?.message || t(fallbackKey));
      try { await reloadQuizReviews(); } catch { /* the error toast above already explains */ }
      return false;
    }
  };

  const quizReviewActions = (assignment) => {
    const quizId = assignment?.inAppQuiz?.standardAssignmentId;
    return {
      onGradeStudent: (student, options) => runQuizReviewAction(async () => {
        const res = await practiceService.gradeInAppQuizReview(quizId, student.id, options);
        const summary = res?.data || {};
        toast.success(summary.skipped
          ? t("assignments:googleForms.grading.skipped")
          : t("assignments:googleForms.grading.graded", { graded: summary.graded || 0 }));
      }, "assignments:googleForms.errors.grade"),
      onGradeAll: () => runQuizReviewAction(async () => {
        const res = await practiceService.gradeAllInAppQuizReviews(quizId);
        const summary = res?.data || {};
        toast.success(t("assignments:googleForms.grading.bulkSummary", {
          graded: summary.graded || 0,
          skipped: summary.skipped || 0,
        }));
        if (summary.failed > 0) {
          toast.error(t("assignments:googleForms.grading.bulkFailed", { failed: summary.failed }));
        }
      }, "assignments:googleForms.errors.gradeAll"),
      onApprove: (student, questions) => runQuizReviewAction(async () => {
        await practiceService.approveInAppQuizReview(quizId, { studentId: student.id, questions });
        toast.success(t("assignments:quizResponses.approvedOne"));
      }, "assignments:googleForms.errors.approve"),
      onApproveSuggested: () => runQuizReviewAction(async () => {
        const res = await practiceService.approveSuggestedInAppQuizReviews(quizId);
        const summary = res?.data || {};
        toast.success(t("assignments:quizResponses.approveAllDone", { approved: summary.approved || 0 }));
        if ((summary.skipped || []).length > 0) {
          toast.error(t("assignments:quizResponses.approveAllSkipped", { n: summary.skipped.length }));
        }
      }, "assignments:googleForms.errors.approve"),
      onOverride: (student, answer, isCorrect) => runQuizReviewAction(async () => {
        await practiceService.overrideAttemptGrading(answer.id, { isCorrect });
        toast.success(t("assignments:quizResponses.overrideSaved"));
      }, "assignments:quizResponses.overrideFailed"),
      release: assignment?.inAppQuiz?.resultsVisibility === "manual_release"
        ? {
          pending: (quizReviewData?.items || []).filter((item) => item.needsReview).length,
          onRelease: async () => {
            await onReleaseInAppQuiz(assignment);
            try { await reloadQuizReviews(); } catch { /* the release toast already reported the outcome */ }
          },
        }
        : null,
    };
  };

  const onBulkPublish = async (selectedAssignments) => {
    const drafts = selectedAssignments.filter(
      (assignment) => assignment.status === "draft",
    );
    if (drafts.length === 0 || bulkBusy) return;
    if (
      !window.confirm(
        t("assignments:bulk.confirmPublish", { count: drafts.length }),
      )
    )
      return;

    setBulkBusy("publish");
    let publishedCount = 0;
    let failedCount = 0;
    for (const assignment of drafts) {
      try {
        const result = await assignmentService.publishAssignment(
          assignment.id,
          {
            notifyOnAssign: true,
            notifyAudience: assignment.notifyAudience || "both",
          },
        );
        classroom.reportOutcome(result?.data?.classroom);
        publishedCount += 1;
      } catch {
        failedCount += 1;
      }
    }
    setBulkBusy("");
    setSelectedIds(new Set());
    await fetchAssignments();
    if (publishedCount > 0) {
      toast.success(t("assignments:bulk.published", { count: publishedCount }));
    }
    if (failedCount > 0) {
      toast.error(t("assignments:bulk.publishFailed", { count: failedCount }));
    }
  };

  const onBulkRemind = async (selectedAssignments, audience) => {
    const publishedAssignments = selectedAssignments.filter(
      (assignment) => assignment.status === "published",
    );
    if (publishedAssignments.length === 0 || bulkBusy) return;
    if (
      !window.confirm(
        t("assignments:bulk.confirmRemind", {
          count: publishedAssignments.length,
        }),
      )
    )
      return;

    setBulkBusy("remind");
    let recipientCount = 0;
    let skippedStudentCount = 0;
    let skippedAssignmentCount = 0;
    let failedCount = 0;
    for (const assignment of publishedAssignments) {
      try {
        const result = await assignmentService.sendReminder(assignment.id, {
          tone: "friendly",
          audience,
        });
        recipientCount += result.data?.studentCount || 0;
        skippedStudentCount += result.data?.gradedStudentCount || 0;
      } catch (error) {
        if (error.response?.status === 409) skippedAssignmentCount += 1;
        else failedCount += 1;
      }
    }
    setBulkBusy("");
    setSelectedIds(new Set());
    await fetchAssignments();
    if (recipientCount > 0) {
      toast.success(
        t("assignments:toasts.remindersSent", { count: recipientCount }),
      );
    }
    if (skippedStudentCount > 0) {
      toast(
        t("assignments:toasts.reminderSkippedGraded", {
          count: skippedStudentCount,
        }),
        { icon: "ℹ️" },
      );
    }
    if (skippedAssignmentCount > 0) {
      toast(
        t("assignments:bulk.remindSkippedAssignments", {
          count: skippedAssignmentCount,
        }),
        { icon: "ℹ️" },
      );
    }
    if (failedCount > 0) {
      toast.error(t("assignments:bulk.remindFailed", { count: failedCount }));
    }
  };

  const onToggleSelected = (assignmentId, checked) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (checked) next.add(assignmentId);
      else next.delete(assignmentId);
      return next;
    });
  };

  const onToggleSelectAll = (checked) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      for (const assignment of pagedAssignments) {
        if (checked) next.add(assignment.id);
        else next.delete(assignment.id);
      }
      return next;
    });
  };

  // A reply that arrives after the window closed, or after another quiz was
  // opened, must not reopen it or replace what is on screen.
  const showGoogleFormItems = (assignment, response) => {
    if (openQuizId.current !== assignment.id) return;
    setGoogleFormResults({ assignment, items: response?.data?.items || [] });
  };

  const loadGoogleFormResults = async (assignment) => {
    setQuizResponsesError("");
    setLoadingGoogleFormResults(true);
    try {
      showGoogleFormItems(assignment, await googleFormsService.getResponses(assignment.id));
    } catch (error) {
      if (openQuizId.current !== assignment.id) return;
      setQuizResponsesError(error.response?.data?.message || t("assignments:quizResponses.loadFailed"));
    } finally {
      if (openQuizId.current === assignment.id) setLoadingGoogleFormResults(false);
    }
  };

  const syncGoogleFormResults = async (assignment) => {
    setLoadingGoogleFormResults(true);
    try {
      const sync = await googleFormsService.syncResponses(assignment.id);
      const syncCounts = sync?.data || {};
      toast.success(
        t("assignments:googleForms.syncSummary", {
          imported: syncCounts.imported || 0,
          unmatched: syncCounts.unmatched || 0,
          grades: syncCounts.updatedGrades || 0,
        }),
      );
      showGoogleFormItems(assignment, await googleFormsService.getResponses(assignment.id));
    } catch (error) {
      const connectionNotice = googleConnectionNotice(error);
      if (connectionNotice) {
        setGoogleFormResults((previous) => previous && { ...previous, connectionNotice });
        return;
      }
      toast.error(
        error.response?.data?.message ||
          t("assignments:googleForms.errors.sync"),
      );
    } finally {
      setLoadingGoogleFormResults(false);
    }
  };

  const gradeGoogleFormResponse = async (assignment, item) => {
    try {
      const result = await googleFormsService.gradeResponse(
        assignment.id,
        item.id,
      );
      const summary = result?.data || {};
      toast.success(
        summary.skipped
          ? t("assignments:googleForms.grading.skipped")
          : t("assignments:googleForms.grading.graded", {
              graded: summary.graded || 0,
            }),
      );
      showGoogleFormItems(assignment, await googleFormsService.getResponses(assignment.id));
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          t("assignments:googleForms.errors.grade"),
      );
    }
  };

  const gradeAllGoogleFormResponses = async (assignment) => {
    try {
      const result = await googleFormsService.gradeAllResponses(assignment.id);
      const summary = result?.data || {};
      toast.success(
        t("assignments:googleForms.grading.bulkSummary", {
          graded: summary.graded || 0,
          skipped: summary.skipped || 0,
        }),
      );
      if (summary.failed > 0) {
        toast.error(
          t("assignments:googleForms.grading.bulkFailed", {
            failed: summary.failed,
          }),
        );
      }
      showGoogleFormItems(assignment, await googleFormsService.getResponses(assignment.id));
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          t("assignments:googleForms.errors.gradeAll"),
      );
    }
  };

  const approveGoogleFormResponse = async (assignment, item, questions, { quiet = false, refresh = true } = {}) => {
    try {
      const result = await googleFormsService.approveResponse(assignment.id, {
        submissionId: item.id,
        questions,
      });
      const summary = result?.data || {};
      if (!quiet) {
        toast.success(
          t("assignments:googleForms.grading.approved", {
            marks: summary.marks,
            maxMarks: summary.maxMarks,
          }),
        );
      }
      if (refresh) {
        showGoogleFormItems(assignment, await googleFormsService.getResponses(assignment.id));
      }
      return true;
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          t("assignments:googleForms.errors.approve"),
      );
      return false;
    }
  };

  // Keeps the class view on screen while it refreshes after marks change.
  const loadQuizResults = async (assignment) => {
    setQuizResultsState((previous) => ({ ...previous, loading: true, error: "" }));
    try {
      const response = await assignmentService.getQuizResults(assignment.id);
      if (openQuizId.current !== assignment.id) return;
      setQuizResultsState({ data: response?.data || null, loading: false, error: "" });
    } catch (error) {
      if (openQuizId.current !== assignment.id) return;
      const message = error.response?.data?.message || t("assignments:quizResults.loadFailed");
      setQuizResultsState((previous) => {
        if (previous.data) toast.error(message);
        return { ...previous, loading: false, error: message };
      });
    }
  };

  const openQuizWindow = (assignment) => {
    openQuizId.current = assignment.id;
    setQuizResultsAssignment(assignment);
    setQuizResultsState({ data: null, loading: true, error: "" });
    setQuizResponsesError("");
    setQuizReviewData(null);
    setQuizReviewLoading(false);
    setGoogleFormResults({ assignment, items: null });
    setLoadingGoogleFormResults(false);
    loadQuizResults(assignment);
  };

  const closeQuizWindow = () => {
    openQuizId.current = null;
    setQuizResultsAssignment(null);
    setQuizReviewData(null);
    setGoogleFormResults(null);
  };

  const openGradePanel = async (assignment) => {
    openGradingId.current = assignment.id;
    setGradingAssignment(assignment);
    setGradeRows({});
    setSavedGradeRows(null);
    setUngradedFilterIds(null);
    setGradeStudents([]);

    dispatch(fetchStudentsByClass(assignment.class?.id || selectedClass));

    try {
      const response = await assignmentService.getAssignmentGradebook(
        assignment.id,
      );
      if (openGradingId.current !== assignment.id) return;
      const rows = response?.data?.rows || [];
      const nextRows = {};
      const nextStudents = [];

      rows.forEach((row) => {
        nextStudents.push(row.student);
        nextRows[row.student.id] = {
          marks: row.grade?.marks ?? "",
          remarks: row.grade?.remarks || "",
          maxMarks: row.grade?.maxMarks ?? assignment.maxMarks,
          excused: row.excused === true,
          assessmentStatus: row.assessmentResult?.status || null,
          pendingReviewCount: row.assessmentResult?.pendingReviewCount || 0,
          canAddRemarks: row.assessmentResult?.canAddRemarks === true,
          resultDate: row.grade?.updatedAt || null,
        };
      });

      setGradeRows(nextRows);
      setSavedGradeRows(nextRows);
      setGradeStudents(sortGradeStudentsByName(nextStudents));
    } catch (error) {
      if (openGradingId.current !== assignment.id) return;
      toast.error(
        error.response?.data?.message ||
          t("assignments:toasts.loadGradesFailed"),
      );
    }
  };

  const onGradeChange = (studentId, field, value, unreadable = false) => {
    setGradeRows((prev) => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        [field]: value,
        ...(field === "marks" ? { marksUnreadable: unreadable } : {}),
      },
    }));
  };

  const closeGradePanel = () => {
    openGradingId.current = null;
    setGradingAssignment(null);
  };

  const requestCloseGradePanel = () => {
    if (submittingGrades) return;
    const changed = getChangedStudentIds(gradeRows, savedGradeRows).length;
    if (
      changed > 0 &&
      !window.confirm(
        t("assignments:gradePanel.unsavedConfirm", { count: changed }),
      )
    )
      return;
    closeGradePanel();
  };

  const onToggleExcuse = async (student) => {
    if (!gradingAssignment || excuseBusyStudentId) return;
    const row = gradeRows[student.id] || {};
    const nextExcused = row.excused !== true;
    const hasTypedMarks =
      row.marks !== "" && row.marks !== null && row.marks !== undefined;
    if (
      nextExcused &&
      hasTypedMarks &&
      !window.confirm(t("assignments:gradePanel.confirmExcuse"))
    )
      return;

    setExcuseBusyStudentId(student.id);
    try {
      await assignmentService.setStudentExcuse(
        gradingAssignment.id,
        student.id,
        nextExcused,
      );
      setGradeRows((prev) => ({
        ...prev,
        [student.id]: nextExcused
          ? { ...prev[student.id], excused: true, marks: "", remarks: "" }
          : { ...prev[student.id], excused: false },
      }));
      toast.success(
        t(
          nextExcused
            ? "assignments:toasts.studentExcused"
            : "assignments:toasts.excuseRemoved",
        ),
      );
      await fetchAssignments();
    } catch (error) {
      toast.error(
        error.response?.data?.message || t("assignments:toasts.excuseFailed"),
      );
    } finally {
      setExcuseBusyStudentId(null);
    }
  };

  const onSubmitGrades = async () => {
    if (!gradingAssignment || submittingGrades) return;

    const rows = Object.entries(gradeRows)
      .filter(
        ([, row]) =>
          row.excused !== true &&
          row.marks !== "" &&
          row.marks !== null &&
          row.marks !== undefined,
      )
      .map(([studentId, row]) => ({
        studentId,
        marks: Number(row.marks),
        maxMarks: getRowMaxMarks(row, gradingAssignment),
        remarks: String(row.remarks || "").trim(),
      }));

    if (rows.length === 0) {
      toast.error(t("assignments:toasts.enterGrade"));
      return;
    }

    setSubmittingGrades(true);
    try {
      await assignmentService.gradeAssignment(gradingAssignment.id, {
        rows,
        sendNotifications: true,
      });
      toast.success(t("assignments:toasts.gradesSaved"));
      closeGradePanel();
      await fetchAssignments();
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          t("assignments:toasts.saveGradesFailed"),
      );
    } finally {
      setSubmittingGrades(false);
    }
  };

  const onSubmitQuizRemarks = async () => {
    if (!gradingAssignment || submittingGrades) return;

    const rows = Object.entries(gradeRows)
      .filter(([, row]) => row.canAddRemarks === true)
      .map(([studentId, row]) => ({
        studentId,
        remarks: String(row.remarks || "").trim(),
      }));
    if (rows.length === 0) return;

    setSubmittingGrades(true);
    try {
      await assignmentService.saveQuizRemarks(gradingAssignment.id, rows);
      toast.success(t("assignments:toasts.remarksSaved"));
      closeGradePanel();
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          t("assignments:toasts.saveRemarksFailed"),
      );
    } finally {
      setSubmittingGrades(false);
    }
  };

  const onDownloadResultCard = async (student) => {
    if (!gradingAssignment || resultCardStudentId) return;
    const row = gradeRows[student.id] || {};
    setResultCardStudentId(student.id);
    try {
      const card = buildQuizResultCard({
        student,
        assignment: gradingAssignment,
        marks: row.marks,
        maxMarks: row.maxMarks,
        date: row.resultDate,
      });
      const outcome = await saveQuizResultCard(card);
      if (outcome === "downloaded") {
        toast.success(t("assignments:resultCard.downloaded"));
      }
    } catch {
      toast.error(t("assignments:resultCard.failed"));
    } finally {
      setResultCardStudentId(null);
    }
  };

  const shownGradeStudents = ungradedFilterIds
    ? gradeStudents.filter((student) => ungradedFilterIds.has(student.id))
    : gradeStudents;

  useFocusTrap({
    active: Boolean(behaviorStudent),
    containerRef: behaviorDialogRef,
    onEscape: () => setBehaviorStudent(null),
  });

  const applyBehaviorScore = (student, result) => {
    onGradeChange(student.id, "marks", result.marks);
    onGradeChange(student.id, "remarks", result.remarks);
  };

  const applyBehaviorAndNext = (result) => {
    if (!behaviorStudent) return;
    applyBehaviorScore(behaviorStudent, result);
    const currentIndex = shownGradeStudents.findIndex(
      (student) => student.id === behaviorStudent.id,
    );
    setBehaviorStudent(shownGradeStudents[currentIndex + 1] || null);
  };

  useEffect(() => {
    if (!gradingAssignment || gradeStudents.length > 0) return;
    if (!Array.isArray(classStudents) || classStudents.length === 0) return;
    setGradeStudents(normalizeGradeStudentsFromClassStudents(classStudents));
  }, [
    classStudents,
    gradeStudents.length,
    gradingAssignment,
    setGradeStudents,
  ]);

  const isInAppQuizOpen = Boolean(quizResultsAssignment?.inAppQuiz?.standardAssignmentId);
  const quizWindowProps = {
    canReview: Boolean(canCreateAssignments),
    overview: {
      ...quizResultsState,
      onReload: () => loadQuizResults(quizResultsAssignment),
    },
    responses: {
      loading: isInAppQuizOpen ? quizReviewLoading : loadingGoogleFormResults,
      loaded: isInAppQuizOpen ? quizReviewData !== null : Array.isArray(googleFormResults?.items),
      error: quizResponsesError,
      onLoad: () => (isInAppQuizOpen ? loadQuizReviews : loadGoogleFormResults)(quizResultsAssignment),
    },
    onClose: closeQuizWindow,
  };

  const rowActions = {
    canCreateAssignments,
    onPublishAssignment,
    onOpenGradePanel: openGradePanel,
    onEditAssignment,
    onDeleteAssignment,
    onSendReminder,
    onReleaseInAppQuiz,
    onOpenQuizResults: openQuizWindow,
    releasingInAppQuiz,
    sendingReminder,
    publishingAssignment,
    classroom,
  };

  return (
    <div className="assignments-page">
      <AssignmentsHeader
        metrics={metrics}
        canCreateAssignments={canCreateAssignments}
        integrationsOpen={activeTab === "integrations"}
        onCreateAssignment={onStartCreateAssignment}
        onToggleIntegrations={() =>
          setActiveTab((tab) =>
            tab === "integrations" ? "assignments" : "integrations",
          )
        }
        awaitingOnly={awaitingOnly}
        onToggleAwaiting={toggleAwaitingFilter}
        awaitingPillRef={awaitingPillRef}
        onSortDueDate={() => {
          setActiveTab("assignments");
          setSortKey("dueDate");
        }}
      />

      <section
        id="assignments-panel"
        hidden={activeTab !== "assignments"}
        className="assignments-page__tab-panel"
      >
        <AssignmentsPanel
          assignments={assignments}
          rows={pagedAssignments}
          loading={loading}
          statusCounts={statusCounts}
          support={{
            ...supportWork,
            items: supportRows,
            count: supportInScope.length,
            onShowAll: () => {
              setSelectedMonth("");
              setSearchTerm("");
            },
          }}
          awaitingOnly={awaitingOnly}
          onClearAwaiting={() => {
            clearAwaitingFilter();
            awaitingPillRef.current?.focus();
          }}
          selectedStatus={selectedStatus}
          onStatusChange={setSelectedStatus}
          sortKey={sortKey}
          onSortChange={setSortKey}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          selectedClass={selectedClass}
          onClassChange={handleClassChange}
          availableClasses={availableClasses}
          selectedSubject={selectedSubject}
          onSubjectChange={handleSubjectChange}
          availableSubjects={availableSubjects}
          selectedMonth={selectedMonth}
          onMonthChange={handleMonthChange}
          filteredCount={filteredAssignments.length}
          page={safePage}
          pageCount={pageCount}
          pageSize={PAGE_SIZE}
          onPageChange={setCurrentPage}
          selectedIds={selectedIds}
          onToggleSelected={onToggleSelected}
          onToggleSelectAll={onToggleSelectAll}
          allVisibleSelected={allVisibleSelected}
          someVisibleSelected={someVisibleSelected}
          onClearSelection={() => setSelectedIds(new Set())}
          onBulkPublish={onBulkPublish}
          onBulkRemind={onBulkRemind}
          bulkBusy={bulkBusy}
          canCreateAssignments={canCreateAssignments}
          onStartCreate={onStartCreateAssignment}
          actions={rowActions}
        />

        <CreateAssignmentForm
          open={canCreateAssignments && createFormOpen}
          submitting={submitting || draftSaving}
          form={form}
          setForm={setForm}
          assignmentTypes={assignmentTypes}
          classStudents={classStudents}
          selectedClass={selectedClass}
          selectedSubject={selectedSubject}
          availableClasses={availableClasses}
          availableSubjects={availableSubjects}
          onClassChange={handleClassChange}
          onSubjectChange={handleSubjectChange}
          isEditing={Boolean(editingAssignment)}
          editingAssignmentId={editingAssignment?.id || null}
          publishesOnSave={
            !editingAssignment ||
            (form.publishNow && editingAssignment.status !== "published")
          }
          onCancelEdit={onCancelEdit}
          onClose={onCancelEdit}
          onSubmit={onCreateAssignment}
          onDrivePersisted={fetchAssignments}
          classroom={classroom}
          existingClassroomLink={
            editingAssignment?.id ? classroom.links[editingAssignment.id] : null
          }
          googleFormPublished={Boolean(
            editingAssignment?.googleForm?.responderUri,
          )}
          inAppQuizPublished={Boolean(
            editingAssignment?.inAppQuiz?.standardAssignmentId,
          )}
          gradebookCategories={gradebookCategories}
        />

        {quizResultsAssignment && !isInAppQuizOpen && (
          <GoogleFormResultsPanel
            key={quizResultsAssignment.id}
            results={googleFormResults}
            onSync={syncGoogleFormResults}
            onGrade={gradeGoogleFormResponse}
            onGradeAll={gradeAllGoogleFormResponses}
            onApprove={approveGoogleFormResponse}
            {...quizWindowProps}
          />
        )}

        {quizResultsAssignment && isInAppQuizOpen && (
          <InAppQuizReviewPanel
            key={quizResultsAssignment.id}
            assignment={quizResultsAssignment}
            data={quizReviewData}
            actions={canCreateAssignments ? quizReviewActions(quizResultsAssignment) : {}}
            {...quizWindowProps}
          />
        )}

        <AssignmentGradePanel
          gradingAssignment={gradingAssignment}
          gradeStudents={gradeStudents}
          shownStudents={shownGradeStudents}
          gradeRows={gradeRows}
          savedGradeRows={savedGradeRows}
          ungradedOnly={ungradedFilterIds !== null}
          onShowOnly={setUngradedFilterIds}
          isBehaviorOpen={Boolean(behaviorStudent)}
          onGradeChange={onGradeChange}
          onToggleExcuse={onToggleExcuse}
          excuseBusyStudentId={excuseBusyStudentId}
          onClose={requestCloseGradePanel}
          onSubmitGrades={
            gradingAssignment?.inAppQuiz?.standardAssignmentId
              ? onSubmitQuizRemarks
              : onSubmitGrades
          }
          submitting={submittingGrades}
          readOnly={Boolean(gradingAssignment?.inAppQuiz?.standardAssignmentId)}
          onDownloadResultCard={onDownloadResultCard}
          resultCardStudentId={resultCardStudentId}
          showBehaviorAction={isClassworkAssignment(gradingAssignment)}
          onOpenBehavior={setBehaviorStudent}
        />
      </section>

      {canCreateAssignments && (
        <section
          id="integrations-panel"
          hidden={activeTab !== "integrations"}
          className="assignments-page__tab-panel"
        >
          <button
            type="button"
            className="assignments-integrations-back"
            onClick={() => setActiveTab("assignments")}
          >
            <HiOutlineChevronLeft aria-hidden="true" />
            {t("assignments:header.backToAssignments")}
          </button>
          <h2 className="assignments-integrations-title">
            {t("assignments:integrations.title")}
          </h2>
          <p className="text-muted">{t("assignments:integrations.help")}</p>
          <ClassroomPanel
            classroom={classroom}
            selectedClass={selectedClass}
            availableSubjects={availableSubjects}
          />
          <GoogleFormsPanel user={user} />
        </section>
      )}

      {behaviorStudent && isClassworkAssignment(gradingAssignment) && (
        <div ref={behaviorDialogRef}>
          <ClassworkBehaviorModal
            key={behaviorStudent.id}
            student={behaviorStudent}
            currentRow={gradeRows[behaviorStudent.id]}
            maxMarks={gradingAssignment.maxMarks}
            userId={user?.id || user?._id}
            onClose={() => setBehaviorStudent(null)}
            onApply={(result) => {
              applyBehaviorScore(behaviorStudent, result);
              setBehaviorStudent(null);
            }}
            onApplyNext={applyBehaviorAndNext}
            hasNext={
              shownGradeStudents.findIndex(
                (student) => student.id === behaviorStudent.id,
              ) <
              shownGradeStudents.length - 1
            }
          />
        </div>
      )}
    </div>
  );
};

export default AssignmentsPage;
