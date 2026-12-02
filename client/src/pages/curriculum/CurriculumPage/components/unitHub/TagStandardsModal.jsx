import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineX } from 'react-icons/hi';

import useFocusTrap from '../../../../../hooks/useFocusTrap';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import AssessmentStandardsModal from '../../../../../components/assessmentStandards/AssessmentStandardsModal';
import FormQuestionTagModal from './FormQuestionTagModal';

const formatDate = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
};

// Tagging is the one manual step that decides which unit an assessment belongs
// to. This picker only attaches standards; linking and roles are derived, so
// there is no link action here.
const TagStandardsModal = ({
  onClose,
  classId,
  subjectId,
  academicYear
}) => {
  const { t } = useTranslation('curriculumLoop');
  const [activeTab, setActiveTab] = useState('quizzes');
  const [catalog, setCatalog] = useState({ key: '', tests: [], quizzes: [], forms: [], error: '' });
  const [tagTarget, setTagTarget] = useState(null);
  const dialogRef = useRef(null);

  useFocusTrap({
    active: !tagTarget,
    containerRef: dialogRef,
    onEscape: onClose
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

  return (
    <div className="unit-hub-modal-overlay" role="presentation">
      <div
        ref={dialogRef}
        className="unit-hub-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="unit-hub-tags-title"
        tabIndex={-1}
      >
        <div className="unit-hub-modal-header">
          <h3 id="unit-hub-tags-title">{t('hub.assessments.tagStandards')}</h3>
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
            onClick={() => setActiveTab('tests')}
          >
            {t('hub.linkAssessment.tabs.tests')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'quizzes'}
            className={activeTab === 'quizzes' ? 'active' : ''}
            onClick={() => setActiveTab('quizzes')}
          >
            {t('hub.linkAssessment.tabs.quizzes')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'forms'}
            className={activeTab === 'forms' ? 'active' : ''}
            onClick={() => setActiveTab('forms')}
          >
            {t('hub.linkAssessment.tabs.forms')}
          </button>
        </div>

        {loading && <p className="unit-hub-note">{t('hub.loading')}</p>}
        {ready && catalog.error && <p className="unit-hub-error">{catalog.error}</p>}

        {ready && !catalog.error && (
          <div className="unit-hub-candidate-list">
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
                <div key={id} className="unit-hub-candidate">
                  <span className="unit-hub-candidate-title">{assignment.title}</span>
                  {standardLabel && <span className="unit-hub-candidate-meta">{standardLabel}</span>}
                </div>
              );
            })}
            {activeTab === 'quizzes' && rows.map((quiz) => {
              const id = String(quiz.assessmentGroupId || '');
              return (
                <div key={id} className="unit-hub-quiz-row">
                  <div className="unit-hub-candidate">
                    <span className="unit-hub-candidate-title">{quiz.title}</span>
                    <span className="unit-hub-candidate-meta">
                      {[formatDate(quiz.date), t('hub.linkAssessment.marks', { marks: quiz.maxMarks }), t('hub.linkAssessment.students', { countText: quiz.studentCount })]
                        .filter(Boolean)
                        .join(' • ')}
                    </span>
                    {!quiz.hasStandards && (
                      <span className="unit-hub-candidate-hint">{t('hub.linkAssessment.noStandardsTagged')}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setTagTarget({ kind: 'quiz', id, title: quiz.title })}
                  >
                    {t('hub.linkAssessment.tagStandards')}
                  </button>
                </div>
              );
            })}
            {activeTab === 'forms' && rows.map((form) => {
              const id = String(form.assignmentId || '');
              return (
                <div key={id} className="unit-hub-quiz-row">
                  <div className="unit-hub-candidate">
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
                  </div>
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

        <div className="unit-hub-modal-footer">
          <button type="button" className="btn btn-primary" onClick={onClose}>{t('hub.close')}</button>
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
          onSaved={() => setTagTarget(null)}
        />
      )}
    </div>
  );
};

export default TagStandardsModal;
