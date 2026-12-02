import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineX } from 'react-icons/hi';

import useFocusTrap from '../../../../../hooks/useFocusTrap';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import AssessmentStandardsModal from '../../../../../components/assessmentStandards/AssessmentStandardsModal';
import FormQuestionTagModal from './FormQuestionTagModal';

const ASSESSMENT_ROLES = ['pre_check', 'quick_check', 'unit_test', 'performance_task'];

const formatDate = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
};

const LinkAssessmentModal = ({
  onClose,
  classId,
  subjectId,
  academicYear,
  busy,
  error,
  onLink
}) => {
  const { t } = useTranslation('curriculumLoop');
  const [activeTab, setActiveTab] = useState('tests');
  const [role, setRole] = useState('unit_test');
  const [selectedId, setSelectedId] = useState('');
  const [catalog, setCatalog] = useState({ key: '', tests: [], quizzes: [], forms: [], error: '' });
  const [tagTarget, setTagTarget] = useState(null);
  const dialogRef = useRef(null);

  useFocusTrap({
    active: !tagTarget,
    containerRef: dialogRef,
    onEscape: busy ? undefined : onClose
  });

  const scopeKey = [classId, subjectId, academicYear || ''].join(':');

  useEffect(() => {
    if (!classId || !subjectId) return undefined;
    let cancelled = false;

    Promise.all([
      curriculumLoopService.listStandardTests({ classId, subjectId, academicYear }),
      curriculumLoopService.listGradebookAssessments({ classId, subjectId, academicYear }),
      curriculumLoopService.listFormAssessments({ classId, subjectId, academicYear })
    ])
      .then(([testsData, quizData, formData]) => {
        if (cancelled) return;
        setCatalog({
          key: scopeKey,
          tests: Array.isArray(testsData?.assignments) ? testsData.assignments : [],
          quizzes: Array.isArray(quizData?.assessments) ? quizData.assessments : [],
          forms: Array.isArray(formData?.assessments) ? formData.assessments : [],
          error: ''
        });
      })
      .catch((loadError) => {
        if (cancelled) return;
        setCatalog({
          key: scopeKey,
          tests: [],
          quizzes: [],
          forms: [],
          error: loadError?.response?.data?.message || t('hub.linkAssessment.loadFailed')
        });
      });

    return () => {
      cancelled = true;
    };
  }, [classId, subjectId, academicYear, scopeKey, t]);

  const ready = catalog.key === scopeKey;
  const loading = !ready;
  const rows = ready
    ? (activeTab === 'tests' ? catalog.tests : activeTab === 'quizzes' ? catalog.quizzes : catalog.forms)
    : [];

  const switchTab = (nextTab) => {
    setActiveTab(nextTab);
    setSelectedId('');
  };

  const selectedIdForTab = ready ? selectedId : '';

  const selectedForm = activeTab === 'forms'
    ? rows.find((form) => String(form.assignmentId) === selectedIdForTab) || null
    : null;

  const handleLink = async () => {
    if (!selectedIdForTab || busy) return;
    let payload;
    if (activeTab === 'tests') {
      payload = { role, sourceType: 'standard_assignment', standardAssignmentId: selectedIdForTab };
    } else if (activeTab === 'quizzes') {
      payload = { role, sourceType: 'gradebook_assessment', assessmentGroupId: selectedIdForTab };
    } else {
      payload = { role, sourceType: 'google_form', formAssignmentId: selectedIdForTab };
    }
    const linked = await onLink(payload);
    // After linking a Google Form, prompt the teacher to tag its questions when
    // some are still untagged. Forms tagged in the app's editor arrive complete.
    if (
      linked &&
      activeTab === 'forms' &&
      selectedForm &&
      Number(selectedForm.taggedQuestionCount || 0) < Number(selectedForm.questionCount || 0)
    ) {
      setTagTarget({ kind: 'form', id: selectedIdForTab, title: selectedForm.title });
    }
  };

  const handleFormTagsSaved = (formId, payload) => {
    const taggedQuestionCount = (payload?.questions || []).filter((question) => question.standardId).length;
    setCatalog((current) => ({
      ...current,
      forms: current.forms.map((form) => (
        form.assignmentId === formId ? { ...form, taggedQuestionCount } : form
      ))
    }));
  };

  return (
    <div className="unit-hub-modal-overlay" role="presentation">
      <div
        ref={dialogRef}
        className="unit-hub-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="unit-hub-link-title"
        tabIndex={-1}
      >
        <div className="unit-hub-modal-header">
          <h3 id="unit-hub-link-title">{t('hub.linkAssessment.title')}</h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label={t('hub.close')}>
            <HiOutlineX size={18} />
          </button>
        </div>

        <div className="unit-hub-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'tests'}
            className={activeTab === 'tests' ? 'active' : ''}
            onClick={() => switchTab('tests')}
          >
            {t('hub.linkAssessment.tabs.tests')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'quizzes'}
            className={activeTab === 'quizzes' ? 'active' : ''}
            onClick={() => switchTab('quizzes')}
          >
            {t('hub.linkAssessment.tabs.quizzes')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'forms'}
            className={activeTab === 'forms' ? 'active' : ''}
            onClick={() => switchTab('forms')}
          >
            {t('hub.linkAssessment.tabs.forms')}
          </button>
        </div>

        <label className="unit-hub-field">
          <span>{t('hub.linkAssessment.roleLabel')}</span>
          <select value={role} onChange={(event) => setRole(event.target.value)}>
            {ASSESSMENT_ROLES.map((option) => (
              <option key={option} value={option}>{t(`hub.roles.${option}`)}</option>
            ))}
          </select>
        </label>

        {loading && <p className="unit-hub-note">{t('hub.loading')}</p>}
        {ready && catalog.error && <p className="unit-hub-error">{catalog.error}</p>}

        {ready && !catalog.error && (
          <div className="unit-hub-candidate-list" role="radiogroup" aria-label={t('hub.linkAssessment.title')}>
            {rows.length === 0 && (
              <p className="unit-hub-note">
                {activeTab === 'tests' && t('hub.linkAssessment.testsEmpty')}
                {activeTab === 'quizzes' && t('hub.linkAssessment.quizzesEmpty')}
                {activeTab === 'forms' && t('hub.linkAssessment.formsEmpty')}
              </p>
            )}
            {activeTab === 'tests' && rows.map((assignment) => {
              const id = String(assignment._id || '');
              const standardLabel = assignment.standard?.code || assignment.standard?.name || '';
              return (
                <label key={id} className="unit-hub-candidate">
                  <input
                    type="radio"
                    name="unit-hub-candidate"
                    value={id}
                    checked={selectedIdForTab === id}
                    onChange={() => setSelectedId(id)}
                  />
                  <span className="unit-hub-candidate-title">{assignment.title}</span>
                  {standardLabel && <span className="unit-hub-candidate-meta">{standardLabel}</span>}
                </label>
              );
            })}
            {activeTab === 'quizzes' && rows.map((quiz) => {
              const id = String(quiz.assessmentGroupId || '');
              return (
                <div key={id} className="unit-hub-quiz-row">
                  <label className="unit-hub-candidate">
                    <input
                      type="radio"
                      name="unit-hub-candidate"
                      value={id}
                      checked={selectedIdForTab === id}
                      onChange={() => setSelectedId(id)}
                    />
                    <span className="unit-hub-candidate-title">{quiz.title}</span>
                    <span className="unit-hub-candidate-meta">
                      {[formatDate(quiz.date), t('hub.linkAssessment.marks', { marks: quiz.maxMarks }), t('hub.linkAssessment.students', { countText: quiz.studentCount })]
                        .filter(Boolean)
                        .join(' • ')}
                    </span>
                    {!quiz.hasStandards && (
                      <span className="unit-hub-candidate-hint">{t('hub.linkAssessment.noStandardsTagged')}</span>
                    )}
                  </label>
                  {!quiz.hasStandards && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setTagTarget({ kind: 'quiz', id, title: quiz.title })}
                    >
                      {t('hub.linkAssessment.tagStandards')}
                    </button>
                  )}
                </div>
              );
            })}
            {activeTab === 'forms' && rows.map((form) => {
              const id = String(form.assignmentId || '');
              return (
                <div key={id} className="unit-hub-quiz-row">
                  <label className="unit-hub-candidate">
                    <input
                      type="radio"
                      name="unit-hub-candidate"
                      value={id}
                      checked={selectedIdForTab === id}
                      onChange={() => setSelectedId(id)}
                    />
                    <span className="unit-hub-candidate-title">{form.title}</span>
                    <span className="unit-hub-candidate-meta">
                      {[
                        formatDate(form.date),
                        t('hub.linkAssessment.formQuestions', { tagged: form.taggedQuestionCount, total: form.questionCount }),
                        t('hub.linkAssessment.students', { countText: form.submissionCount })
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </span>
                    {form.taggedQuestionCount === 0 && (
                      <span className="unit-hub-candidate-hint">{t('hub.linkAssessment.noQuestionsTagged')}</span>
                    )}
                  </label>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setTagTarget({ kind: 'form', id, title: form.title })}
                  >
                    {t('hub.linkAssessment.tagQuestions')}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {error && <p className="unit-hub-error">{error}</p>}

        <div className="unit-hub-modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('hub.linkAssessment.cancel')}</button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleLink}
            disabled={!selectedIdForTab || busy || loading || Boolean(catalog.error)}
          >
            {busy ? t('hub.linkAssessment.linking') : t('hub.linkAssessment.link')}
          </button>
        </div>
      </div>

      {tagTarget && tagTarget.kind === 'quiz' && (
        <AssessmentStandardsModal
          classId={classId}
          subjectId={subjectId}
          academicYear={academicYear}
          assessmentGroupId={tagTarget.id}
          title={tagTarget.title}
          onClose={() => setTagTarget(null)}
        />
      )}

      {tagTarget && tagTarget.kind === 'form' && (
        <FormQuestionTagModal
          classId={classId}
          subjectId={subjectId}
          academicYear={academicYear}
          assignmentId={tagTarget.id}
          title={tagTarget.title}
          onClose={() => setTagTarget(null)}
          onSaved={(payload) => handleFormTagsSaved(tagTarget.id, payload)}
        />
      )}
    </div>
  );
};

export default LinkAssessmentModal;
