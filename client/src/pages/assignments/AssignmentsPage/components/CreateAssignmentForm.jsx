import { useEffect, useRef, useState } from "react";
import {
  HiOutlineInformationCircle,
  HiOutlineUpload,
  HiOutlineX,
} from "react-icons/hi";
import { useTranslation } from "react-i18next";
import LessonPlanLinkSelector from "../../../../components/grades/LessonPlanLinkSelector";
import InfoTip from "../../../../components/common/InfoTip";
import googleFormsService from "../../../../services/googleFormsService";
import LinkEditor from "./LinkEditor";
import AttachmentEditor from "./AttachmentEditor";
import DriveAttachmentEditor from "./DriveAttachmentEditor";
import GoogleFormQuestionEditor from "./GoogleFormQuestionEditor";
import InAppQuizQuestionEditor from "./InAppQuizQuestionEditor";
import AssignmentQuestionDrafter from "./AssignmentQuestionDrafter";
import AssignmentDraftAssistant from "./AssignmentDraftAssistant";
import {
  applyDraftFields,
  buildSourceOptions,
} from "../utils/assignmentDrafting";
import { resolveInAppCategory } from "../utils/assignmentCategory";
import { getPublishLabelKey } from "../utils/publishConfirmation";

const uniqueById = (items = []) =>
  Array.from(
    new Map(
      (items || [])
        .filter((item) => item?._id)
        .map((item) => [String(item._id), item]),
    ).values(),
  );

const CreateAssignmentForm = ({
  open,
  submitting,
  form,
  setForm,
  assignmentTypes,
  classStudents = [],
  selectedClass,
  selectedSubject,
  availableClasses = [],
  availableSubjects = [],
  onClassChange,
  onSubjectChange,
  isEditing,
  editingAssignmentId = null,
  publishesOnSave = false,
  onCancelEdit,
  onClose,
  onSubmit,
  onDrivePersisted,
  classroom,
  existingClassroomLink,
  googleFormPublished,
  inAppQuizPublished,
  gradebookCategories = [],
}) => {
  const { t, i18n } = useTranslation(["assignments"]);
  const preferArabic = i18n.language?.startsWith("ar");
  const titleInputRef = useRef(null);
  const bodyRef = useRef(null);
  const googleFormRef = useRef(null);
  const inAppQuizRef = useRef(null);
  const publishingRef = useRef(null);
  const resourcesRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const previousFocus = document.activeElement;
    return () => {
      if (previousFocus instanceof HTMLElement) previousFocus.focus?.();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const focusTimer = window.setTimeout(() => {
      titleInputRef.current?.focus();
    }, 80);
    return () => window.clearTimeout(focusTimer);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !submitting) onCloseRef.current?.();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, submitting]);

  // Only the school-level kill switch hides the destination. Unknown state
  // (request failed) keeps Google Forms selectable, as the server still gatekeeps.
  const [googleFormsDisabled, setGoogleFormsDisabled] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    googleFormsService
      .getStatus()
      .then((response) => {
        if (active) setGoogleFormsDisabled(response?.data?.enabled === false);
      })
      .catch(() => {
        if (active) setGoogleFormsDisabled(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const isGoogleForm = Boolean(form.createGoogleForm || googleFormPublished);
  const isInAppQuiz = Boolean(form.createInAppQuiz || inAppQuizPublished);
  const inAppQuizLocked = Boolean(inAppQuizPublished);
  const destination = isGoogleForm ? "google" : isInAppQuiz ? "inapp" : "none";
  const destinationLocked = Boolean(googleFormPublished || inAppQuizPublished);
  const selectedType = assignmentTypes.find(
    (item) => String(item.id) === String(form.assignmentTypeId),
  );
  const isLessonSummary = selectedType?.key === "lesson_summary";
  const inAppCategory = resolveInAppCategory({
    typeCategory: selectedType?.gradebookCategory,
    storedCategory: form.inAppQuizCategory,
    categories: gradebookCategories,
  });
  const inAppCategoryLabel = preferArabic
    ? inAppCategory.labelAr
    : inAppCategory.label;
  const categoriesKnown = gradebookCategories.length > 0;
  const inAppCategoryWarning =
    isInAppQuiz && categoriesKnown && inAppCategory.declared && !inAppCategory.isActive;
  const classes = uniqueById(availableClasses);
  const subjects = uniqueById(availableSubjects);
  const selectedClassDoc = classes.find(
    (item) => String(item._id) === String(selectedClass),
  ) || null;
  const sourceOptions = buildSourceOptions({
    pendingFiles: form.pendingDriveFiles || [],
    driveAttachments: form.existingDriveAttachments || [],
  });

  const handleDestinationChange = (next) => {
    if (next === destination) return;
    if (destinationLocked || submitting) return;
    const clearingQuiz =
      destination === "inapp" && (form.inAppQuizQuestions || []).length > 0;
    if (
      clearingQuiz &&
      !window.confirm(
        t("assignments:form.clearQuizConfirm", {
          count: (form.inAppQuizQuestions || []).length,
        }),
      )
    ) {
      return;
    }
    setForm((prev) => ({
      ...prev,
      createGoogleForm: next === "google",
      createInAppQuiz: next === "inapp",
      ...(next === "google"
        ? {}
        : { googleFormQuestions: [], scope: "class", studentIds: [] }),
      ...(next === "inapp" ? {} : { inAppQuizQuestions: [] }),
    }));
  };

  const closeIfAllowed = () => {
    if (!submitting) onClose();
  };

  const scrollToSection = (sectionRef) => {
    const body = bodyRef.current;
    if (!body) return;
    if (!sectionRef) {
      body.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const target = sectionRef.current;
    if (!target) return;
    const bodyBox = body.getBoundingClientRect();
    const targetBox = target.getBoundingClientRect();
    body.scrollTo({
      top: body.scrollTop + targetBox.top - bodyBox.top - 8,
      behavior: "smooth",
    });
  };

  return (
    <>
      <div
        className="assignments-drawer-overlay"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeIfAllowed();
        }}
        aria-hidden="true"
      />
      <aside
        className="assignments-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="assignment-drawer-title"
      >
        <form className="assignments-drawer__form" onSubmit={onSubmit}>
          <header className="assignments-drawer__head">
            <div>
              <div className="assignments-drawer__eyebrow">
                {isEditing
                  ? t("assignments:drawer.editEyebrow")
                  : t("assignments:drawer.newEyebrow")}
              </div>
              <h2 id="assignment-drawer-title">
                {isEditing
                  ? t("assignments:form.editTitle")
                  : t("assignments:form.createTitle")}
              </h2>
            </div>
            <button
              type="button"
              className="assignments-icon-btn assignments-drawer__close"
              onClick={closeIfAllowed}
              disabled={submitting}
              aria-label={t("assignments:drawer.close")}
            >
              <HiOutlineX />
            </button>
          </header>

          <nav
            className="assignments-drawer__nav"
            aria-label={t("assignments:drawer.sections")}
          >
            <button type="button" onClick={() => scrollToSection(null)}>
              {t("assignments:drawer.detailsSection")}
            </button>
            {isGoogleForm && (
              <button
                type="button"
                onClick={() => scrollToSection(googleFormRef)}
              >
                {t("assignments:drawer.googleFormSection")}
              </button>
            )}
            {isInAppQuiz && (
              <button
                type="button"
                onClick={() => scrollToSection(inAppQuizRef)}
              >
                {t("assignments:drawer.inAppQuizSection")}
              </button>
            )}
            <button
              type="button"
              onClick={() => scrollToSection(publishingRef)}
            >
              {t("assignments:drawer.publishingOptions")}
            </button>
            <button type="button" onClick={() => scrollToSection(resourcesRef)}>
              {t("assignments:drawer.resourcesNav")}
            </button>
          </nav>

          <div className="assignments-drawer__body" ref={bodyRef}>
            <div className="assignments-form-grid">
              <div className="assignments-field assignments-form-grid__full">
                <label htmlFor="assignment-title">
                  {t("assignments:form.title")}
                </label>
                <input
                  id="assignment-title"
                  ref={titleInputRef}
                  type="text"
                  value={form.title}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      title: event.target.value,
                    }))
                  }
                  placeholder={t("assignments:form.titlePlaceholder")}
                  disabled={submitting}
                />
              </div>
              <div className="assignments-field assignments-form-grid__full">
                <AssignmentDraftAssistant
                  disabled={submitting}
                  classId={selectedClass}
                  subjectId={selectedSubject}
                  assignmentTypeId={form.assignmentTypeId}
                  assignmentId={editingAssignmentId}
                  sourceOptions={sourceOptions}
                  isGoogleForm={isGoogleForm}
                  googleFormPublished={googleFormPublished}
                  googleFormQuestions={form.googleFormQuestions || []}
                  hasExistingQuestions={
                    (form.googleFormQuestions || []).length > 0
                  }
                  onRequestSource={() => scrollToSection(resourcesRef)}
                  onDrafted={(draft) =>
                    setForm((prev) => applyDraftFields(prev, draft))
                  }
                  onQuestionsDrafted={(googleFormQuestions) =>
                    setForm((prev) => ({ ...prev, googleFormQuestions }))
                  }
                />
              </div>
            </div>
            <div className="assignments-drawer__grid">
              <label className="assignments-field">
                <span>{t("assignments:drawer.class")}</span>
                <select
                  value={selectedClass}
                  onChange={(event) => onClassChange?.(event.target.value)}
                  disabled={submitting || isEditing}
                >
                  <option value="">
                    {t("assignments:filters.selectClass")}
                  </option>
                  {classes.map((item) => (
                    <option key={item._id} value={item._id}>
                      {item.optionLabel || item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="assignments-field">
                <span>{t("assignments:drawer.subject")}</span>
                <select
                  value={selectedSubject}
                  onChange={(event) => onSubjectChange?.(event.target.value)}
                  disabled={submitting || isEditing}
                >
                  <option value="">
                    {t("assignments:filters.allSubjects")}
                  </option>
                  {subjects.map((item) => (
                    <option key={item._id} value={item._id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {(!selectedClass || !selectedSubject) && !isEditing && (
              <p className="assignments-drawer__notice">
                {t("assignments:drawer.classSubjectRequired")}
              </p>
            )}

            <div className="assignments-form-grid">
              <div className="assignments-field">
                <label>{t("assignments:form.type")}</label>
                <select
                  value={form.assignmentTypeId}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      assignmentTypeId: event.target.value,
                      ...(prev.createInAppQuiz && !inAppQuizLocked
                        ? { inAppQuizCategory: "" }
                        : {}),
                    }))
                  }
                  disabled={submitting}
                >
                  {assignmentTypes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                {isInAppQuiz && inAppCategory.isActive && (
                  <span className="assignments-field__hint">
                    {t("assignments:form.gradedAs", {
                      category: inAppCategoryLabel,
                    })}
                  </span>
                )}
              </div>
              <div className="assignments-field">
                <span className="assignments-field__label">
                  {t("assignments:form.destination")}
                  <InfoTip
                    text={t("assignments:form.destinationHelp")}
                    label={t("assignments:form.destination")}
                    disabled={submitting}
                  />
                </span>
                <select
                  value={destination}
                  onChange={(event) =>
                    handleDestinationChange(event.target.value)
                  }
                  disabled={submitting || destinationLocked}
                >
                  <option value="none">
                    {t("assignments:form.destinationNone")}
                  </option>
                  <option value="inapp">
                    {t("assignments:form.destinationInApp")}
                  </option>
                  <option
                    value="google"
                    disabled={googleFormsDisabled || isLessonSummary}
                  >
                    {t("assignments:form.destinationGoogle")}
                  </option>
                </select>
                {googleFormsDisabled && (
                  <span className="assignments-field__hint assignments-field__hint--warning">
                    {t("assignments:form.destinationGoogleDisabled")}
                  </span>
                )}
                {!googleFormsDisabled && isLessonSummary && (
                  <span className="assignments-field__hint">
                    {t("assignments:form.destinationGoogleLessonSummary")}
                  </span>
                )}
              </div>
              {!isLessonSummary && !isInAppQuiz && (
                <div className="assignments-field">
                  <label>{t("assignments:form.maxMarks")}</label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={form.maxMarks}
                    onChange={(event) =>
                      setForm((prev) => ({
                        ...prev,
                        maxMarks: event.target.value,
                      }))
                    }
                    disabled={submitting}
                  />
                </div>
              )}
              <div className="assignments-field assignments-form-grid__full">
                <label>{t("assignments:form.summary")}</label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={form.summary || ""}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      summary: event.target.value,
                    }))
                  }
                  placeholder={t("assignments:form.summaryPlaceholder")}
                  disabled={submitting}
                />
              </div>
              <div className="assignments-field assignments-form-grid__full">
                <label>{t("assignments:form.dueDate")}</label>
                <input
                  type="date"
                  value={form.dueDate}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      dueDate: event.target.value,
                    }))
                  }
                  disabled={submitting}
                />
              </div>
              <div className="assignments-field assignments-form-grid__full">
                <label>{t("assignments:form.instructions")}</label>
                <textarea
                  rows={4}
                  value={form.instructions}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      instructions: event.target.value,
                    }))
                  }
                  placeholder={t("assignments:form.instructionsPlaceholder")}
                  disabled={submitting}
                />
              </div>
            </div>

            {isGoogleForm && (
              <>
                <div
                  className="assignments-drawer__section-label"
                  ref={googleFormRef}
                >
                  {t("assignments:drawer.googleFormSection")}
                </div>
                <div className="google-form-assignment-scope">
                  <h4>{t("assignments:googleForms.assignmentScope")}</h4>
                  <label>
                    <input
                      type="radio"
                      name="google-form-scope"
                      value="class"
                      checked={form.scope !== "selected_students"}
                      disabled={submitting || googleFormPublished}
                      onChange={() =>
                        setForm((prev) => ({
                          ...prev,
                          scope: "class",
                          studentIds: [],
                        }))
                      }
                    />
                    {t("assignments:googleForms.assignToClass")}
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="google-form-scope"
                      value="selected_students"
                      checked={form.scope === "selected_students"}
                      disabled={submitting || googleFormPublished}
                      onChange={() =>
                        setForm((prev) => ({
                          ...prev,
                          scope: "selected_students",
                        }))
                      }
                    />
                    {t("assignments:googleForms.assignToSelected")}
                  </label>
                  {form.scope === "selected_students" && (
                    <div className="google-form-assignment-scope__students">
                      {classStudents
                        .filter(
                          (student) =>
                            String(student.currentClass || "") ===
                            String(selectedClass),
                        )
                        .map((student) => {
                          const id = String(student._id || student.id);
                          const checked = (form.studentIds || []).some(
                            (value) => String(value) === id,
                          );
                          return (
                            <label key={id}>
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={submitting || googleFormPublished}
                                onChange={(event) =>
                                  setForm((prev) => ({
                                    ...prev,
                                    studentIds: event.target.checked
                                      ? [
                                          ...new Set([
                                            ...(prev.studentIds || []).map(
                                              String,
                                            ),
                                            id,
                                          ]),
                                        ]
                                      : (prev.studentIds || []).filter(
                                          (value) => String(value) !== id,
                                        ),
                                  }))
                                }
                              />
                              {student.firstName} {student.lastName} (
                              {student.studentId})
                            </label>
                          );
                        })}
                      {classStudents.length === 0 && (
                        <p className="text-muted">
                          {t("assignments:googleForms.noStudents")}
                        </p>
                      )}
                    </div>
                  )}
                </div>
                {!googleFormPublished && (
                  <AssignmentQuestionDrafter
                    classId={selectedClass}
                    subjectId={selectedSubject}
                    assignmentId={editingAssignmentId}
                    lessonPlanIds={form.lessonPlanIds || []}
                    sourceOptions={sourceOptions}
                    disabled={submitting}
                    hasExistingQuestions={
                      (form.googleFormQuestions || []).length > 0
                    }
                    onRequestLessonPlans={() => scrollToSection(resourcesRef)}
                    onRequestSource={() => scrollToSection(resourcesRef)}
                    onDrafted={(googleFormQuestions) =>
                      setForm((prev) => ({
                        ...prev,
                        googleFormQuestions,
                      }))
                    }
                  />
                )}
                <GoogleFormQuestionEditor
                  questions={form.googleFormQuestions || []}
                  onChange={(googleFormQuestions) =>
                    setForm((prev) => ({
                      ...prev,
                      googleFormQuestions,
                    }))
                  }
                  subjectId={selectedSubject}
                  gradeLevel={selectedClassDoc?.grade || ''}
                  classId={selectedClass}
                  academicYear={selectedClassDoc?.academicYear || ''}
                  disabled={submitting || googleFormPublished}
                />
              </>
            )}

            {isInAppQuiz && (
              <>
                <div
                  className="assignments-drawer__section-label"
                  ref={inAppQuizRef}
                >
                  {t("assignments:drawer.inAppQuizSection")}
                </div>
                {inAppCategoryWarning && (
                  <p className="assignments-drawer__notice">
                    {t("assignments:form.noCategoryWarning")}
                  </p>
                )}
                <div className="assignments-form-grid">
                  <div className="assignments-field">
                    <label>{t("assignments:inAppQuiz.resultsVisibility")}</label>
                    <select
                      value={
                        form.inAppQuizResultsVisibility || "manual_release"
                      }
                      onChange={(event) =>
                        setForm((prev) => ({
                          ...prev,
                          inAppQuizResultsVisibility: event.target.value,
                        }))
                      }
                      disabled={submitting || inAppQuizLocked}
                    >
                      <option value="manual_release">
                        {t("assignments:inAppQuiz.visibility.manual_release")}
                      </option>
                      <option value="immediate">
                        {t("assignments:inAppQuiz.visibility.immediate")}
                      </option>
                    </select>
                  </div>
                </div>
                <InAppQuizQuestionEditor
                  questions={form.inAppQuizQuestions || []}
                  onChange={(inAppQuizQuestions) =>
                    setForm((prev) => ({ ...prev, inAppQuizQuestions }))
                  }
                  subjectId={selectedSubject}
                  gradeLevel={selectedClassDoc?.grade || ''}
                  classId={selectedClass}
                  academicYear={selectedClassDoc?.academicYear || ''}
                  disabled={submitting || inAppQuizLocked}
                />
              </>
            )}

            <div
              className="assignments-drawer__section-label"
              ref={publishingRef}
            >
              {t("assignments:drawer.publishingOptions")}
            </div>
            <div className="assignments-option-card">
              <div className="assignments-option-row">
                <div className="assignments-option-row__copy">
                  <span className="assignments-option-row__title">
                    <strong>{t("assignments:drawer.notifyFamilies")}</strong>
                    <InfoTip
                      text={t("assignments:drawer.notifyFamiliesHelp")}
                      label={t("assignments:drawer.notifyFamilies")}
                    />
                  </span>
                </div>
                <label className="assignments-switch">
                  <input
                    type="checkbox"
                    checked={form.notifyOnAssign}
                    disabled={submitting}
                    onChange={(event) =>
                      setForm((prev) => ({
                        ...prev,
                        notifyOnAssign: event.target.checked,
                      }))
                    }
                  />
                  <span
                    className="assignments-switch__track"
                    aria-hidden="true"
                  />
                </label>
              </div>
              {form.notifyOnAssign && (
                <div className="assignments-option-row assignments-option-row--stack">
                  <label htmlFor="assignment-notify-audience">
                    {t("assignments:form.notifyAudience")}
                  </label>
                  <select
                    id="assignment-notify-audience"
                    value={form.notifyAudience || "both"}
                    onChange={(event) =>
                      setForm((prev) => ({
                        ...prev,
                        notifyAudience: event.target.value,
                      }))
                    }
                    disabled={submitting}
                  >
                    <option value="both">
                      {t("assignments:audience.both")}
                    </option>
                    <option value="students">
                      {t("assignments:audience.students")}
                    </option>
                    <option value="parents">
                      {t("assignments:audience.parents")}
                    </option>
                  </select>
                </div>
              )}
              {!isLessonSummary && (
                <div className="assignments-option-row">
                  <div className="assignments-option-row__copy">
                    <span className="assignments-option-row__title">
                      <strong>{t("assignments:drawer.notifyOnGrade")}</strong>
                      <InfoTip
                        text={t("assignments:drawer.notifyOnGradeHelp")}
                        label={t("assignments:drawer.notifyOnGrade")}
                      />
                    </span>
                  </div>
                  <label className="assignments-switch">
                    <input
                      type="checkbox"
                      checked={form.notifyOnGrade}
                      disabled={submitting}
                      onChange={(event) =>
                        setForm((prev) => ({
                          ...prev,
                          notifyOnGrade: event.target.checked,
                        }))
                      }
                    />
                    <span
                      className="assignments-switch__track"
                      aria-hidden="true"
                    />
                  </label>
                </div>
              )}
              {classroom?.canUse &&
                (existingClassroomLink ? (
                  <div className="assignments-option-row">
                    <div className="assignments-option-row__copy">
                      <strong>
                        {t("assignments:classroom.form.postToClassroom")}
                      </strong>
                      <span>
                        {t("assignments:classroom.form.alreadyPosted", {
                          state: t(
                            `assignments:classroom.states.${existingClassroomLink.syncState}`,
                            {
                              defaultValue: existingClassroomLink.syncState,
                            },
                          ),
                        })}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="assignments-option-row">
                    <div className="assignments-option-row__copy">
                      <strong>
                        {t("assignments:classroom.form.postToClassroom")}
                      </strong>
                      <span>
                        {classroom.ready
                          ? t("assignments:classroom.form.willPostTo", {
                              course: classroom.mapping?.courseName || "",
                            })
                          : !classroom.connection.connected
                            ? t("assignments:classroom.form.connectFirst")
                            : t("assignments:classroom.form.mapFirst")}
                      </span>
                    </div>
                    <label className="assignments-switch">
                      <input
                        type="checkbox"
                        checked={
                          Boolean(form.classroomPublish) && classroom.ready
                        }
                        disabled={submitting || !classroom.ready}
                        onChange={(event) =>
                          setForm((prev) => ({
                            ...prev,
                            classroomPublish: event.target.checked,
                          }))
                        }
                      />
                      <span
                        className="assignments-switch__track"
                        aria-hidden="true"
                      />
                    </label>
                  </div>
                ))}
            </div>

            <div
              className="assignments-drawer__section-label"
              ref={resourcesRef}
            >
              {t("assignments:drawer.resourcesSection")}
            </div>
            <div className="assignments-form-grid">
              <div className="assignments-field assignments-form-grid__full">
                <LessonPlanLinkSelector
                  classId={selectedClass}
                  subjectId={selectedSubject}
                  selectedLessonPlanIds={form.lessonPlanIds || []}
                  onChange={(lessonPlanIds) =>
                    setForm((prev) => ({ ...prev, lessonPlanIds }))
                  }
                  disabled={submitting}
                />
              </div>
              <div className="assignments-field assignments-form-grid__full">
                <LinkEditor
                  links={form.links || []}
                  onChange={(links) => setForm((prev) => ({ ...prev, links }))}
                  disabled={submitting}
                  classId={selectedClass}
                  subjectId={selectedSubject}
                />
              </div>
              <div className="assignments-field assignments-form-grid__full">
                <AttachmentEditor
                  attachmentFiles={form.attachmentFiles || []}
                  existingAttachments={form.existingAttachments || []}
                  onFilesChange={(attachmentFiles) =>
                    setForm((prev) => ({
                      ...prev,
                      attachmentFiles,
                    }))
                  }
                  onRemoveExisting={(id) =>
                    setForm((prev) => ({
                      ...prev,
                      existingAttachments: (
                        prev.existingAttachments || []
                      ).filter((att) => att._id !== id),
                      removeAttachmentIds: [
                        ...(prev.removeAttachmentIds || []),
                        id,
                      ],
                    }))
                  }
                  disabled={submitting}
                  allowAdd={false}
                />
              </div>
              <div className="assignments-field assignments-form-grid__full">
                <DriveAttachmentEditor
                  assignmentId={editingAssignmentId}
                  driveAttachments={form.existingDriveAttachments || []}
                  pendingFiles={form.pendingDriveFiles || []}
                  onChange={(existingDriveAttachments) =>
                    setForm((prev) => ({
                      ...prev,
                      existingDriveAttachments,
                    }))
                  }
                  onPendingFilesChange={(pendingDriveFiles) =>
                    setForm((prev) => ({
                      ...prev,
                      pendingDriveFiles,
                    }))
                  }
                  onPersisted={onDrivePersisted}
                  disabled={submitting}
                  postedToClassroom={Boolean(existingClassroomLink)}
                />
              </div>
            </div>
          </div>

          <footer className="assignments-drawer__foot">
            <p className="assignments-drawer__hint">
              <HiOutlineInformationCircle aria-hidden="true" />
              <span>
                {isEditing
                  ? t("assignments:drawer.editHint")
                  : t("assignments:drawer.publishHint")}
              </span>
            </p>
            <div className="assignments-drawer__buttons">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={closeIfAllowed}
                disabled={submitting}
              >
                {isEditing
                  ? t("assignments:actions.cancelEdit")
                  : t("assignments:actions.cancelCreate")}
              </button>
              <div className="assignments-drawer__buttons-right">
                {!isEditing && (
                  <button
                    type="submit"
                    name="submitAction"
                    value="draft"
                    className="btn btn-secondary"
                    disabled={submitting}
                  >
                    {t("assignments:drawer.saveDraft")}
                  </button>
                )}
                <button
                  type="submit"
                  name="submitAction"
                  value={isEditing ? "save" : "publish"}
                  className="btn btn-primary"
                  disabled={submitting}
                >
                  <HiOutlineUpload />
                  {submitting
                    ? t("assignments:common.saving")
                    : publishesOnSave
                      ? t(getPublishLabelKey(form))
                      : t("assignments:actions.saveChanges")}
                </button>
              </div>
            </div>
          </footer>
        </form>
      </aside>
    </>
  );
};

export default CreateAssignmentForm;
