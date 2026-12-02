import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { HiOutlineX, HiStar } from 'react-icons/hi';

import useFocusTrap from '../../../../../hooks/useFocusTrap';
import useUnitHub from './useUnitHub';
import UnitAssessmentsSection from './UnitAssessmentsSection';
import UnitResourcesSection from './UnitResourcesSection';
import LinkAssessmentModal from './LinkAssessmentModal';
import FormQuestionTagModal from './FormQuestionTagModal';
import AssessmentStandardsModal from '../../../../../components/assessmentStandards/AssessmentStandardsModal';
import './UnitHubDrawer.css';

const weekRangeText = (unit, t) => {
  if (!unit?.startWeek || !unit?.endWeek) return '';
  if (unit.startWeek === unit.endWeek) return t('hub.weekSingle', { week: unit.startWeek });
  return t('hub.weekRange', { start: unit.startWeek, end: unit.endWeek });
};

const UnitHubDrawer = ({ open, onClose, classId, subjectId, academicYear, unit }) => {
  const { t } = useTranslation('curriculumLoop');
  const navigate = useNavigate();
  const [linkOpen, setLinkOpen] = useState(false);
  const [standardsTarget, setStandardsTarget] = useState(null);
  const [formTagsTarget, setFormTagsTarget] = useState(null);
  const drawerRef = useRef(null);

  // While a child dialog is open, Escape belongs to that dialog only.
  useFocusTrap({
    active: Boolean(open),
    containerRef: drawerRef,
    onEscape: linkOpen || standardsTarget || formTagsTarget ? undefined : () => onClose?.()
  });

  const {
    hub,
    loading,
    error,
    actionError,
    mutating,
    reload,
    linkAssessment,
    unlinkAssessment,
    addResource,
    removeResource
  } = useUnitHub({
    open,
    classId,
    subjectId,
    academicYear,
    unitKey: unit?.unitKey,
    loadFailedText: t('hub.loadFailed'),
    actionFailedText: t('hub.actionFailed')
  });

  if (!open) return null;

  const unitStandards = hub?.unit?.standards || [];
  const weeks = weekRangeText(hub?.unit, t);

  const handleLink = async (payload) => {
    const linked = await linkAssessment(payload);
    // Form links keep the picker open so it can prompt to tag questions.
    if (linked && payload?.sourceType !== 'google_form') setLinkOpen(false);
    return Boolean(linked);
  };

  const handleViewResults = () => {
    const unitKey = unit?.unitKey || hub?.unit?.key;
    if (!unitKey || !classId || !subjectId) return;
    const params = new URLSearchParams({ tab: 'unitResults', classId, subjectId, unitKey });
    if (academicYear) params.set('academicYear', academicYear);
    onClose?.();
    navigate(`/portal/teacher-academic-excellence?${params.toString()}`);
  };

  return (
    <div className="unit-hub-overlay" role="presentation" onClick={onClose}>
      <aside
        ref={drawerRef}
        className="unit-hub-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="unit-hub-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="unit-hub-header">
          <div>
            <h2 id="unit-hub-title">{t('hub.title')}</h2>
            <p>
              {unit?.title || hub?.unit?.title}
              {weeks && <span className="unit-hub-weeks">{weeks}</span>}
            </p>
          </div>
          <div className="unit-hub-header-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleViewResults}
              disabled={!unit?.unitKey && !hub?.unit?.key}
            >
              {t('hub.viewResults')}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label={t('hub.close')}>
              <HiOutlineX size={20} />
            </button>
          </div>
        </div>

        {actionError && <p className="unit-hub-error">{actionError}</p>}

        {loading && <p className="unit-hub-note">{t('hub.loading')}</p>}

        {error && (
          <div className="unit-hub-error-block">
            <p className="unit-hub-error">{error}</p>
            <button type="button" className="btn btn-sm" onClick={reload}>{t('hub.retry')}</button>
          </div>
        )}

        {hub && !loading && !error && (
          <>
            <section className="unit-hub-section">
              <div className="unit-hub-section-header">
                <h3>{t('hub.standards.title')}</h3>
              </div>
              {unitStandards.length === 0 && <p className="unit-hub-note">{t('hub.standards.empty')}</p>}
              {unitStandards.length > 0 && (
                <div className="unit-hub-standard-chips">
                  {unitStandards.map((standard) => (
                    <span
                      key={standard.id || standard.code || standard.name}
                      className={`standard-chip${standard.isPriority ? ' is-priority' : ''}`}
                    >
                      {standard.isPriority && (
                        <HiStar aria-label={t('priority.marked')} title={t('priority.marked')} />
                      )}
                      {standard.code || standard.name}
                    </span>
                  ))}
                </div>
              )}
            </section>

            <UnitAssessmentsSection
              assessments={hub.assessments || []}
              busy={mutating}
              onOpenLink={() => setLinkOpen(true)}
              onUnlink={unlinkAssessment}
              onOpenStandards={(item) => setStandardsTarget({
                assessmentGroupId: item.assessmentGroupId,
                title: item.title
              })}
              onOpenFormTags={(item) => setFormTagsTarget({
                assignmentId: item.formAssignmentId,
                title: item.title
              })}
            />

            <UnitResourcesSection
              resources={hub.resources || []}
              unitStandards={unitStandards}
              busy={mutating}
              onAdd={addResource}
              onRemove={removeResource}
            />
          </>
        )}

        {linkOpen && (
          <LinkAssessmentModal
            classId={classId}
            subjectId={subjectId}
            academicYear={academicYear}
            busy={mutating}
            error={actionError}
            onClose={() => setLinkOpen(false)}
            onLink={handleLink}
          />
        )}

        {standardsTarget && (
          <AssessmentStandardsModal
            classId={classId}
            subjectId={subjectId}
            academicYear={academicYear}
            assessmentGroupId={standardsTarget.assessmentGroupId}
            title={standardsTarget.title}
            onClose={() => {
              setStandardsTarget(null);
              reload();
            }}
          />
        )}

        {formTagsTarget && (
          <FormQuestionTagModal
            classId={classId}
            subjectId={subjectId}
            academicYear={academicYear}
            assignmentId={formTagsTarget.assignmentId}
            title={formTagsTarget.title}
            onClose={() => setFormTagsTarget(null)}
            onSaved={() => reload()}
          />
        )}
      </aside>
    </div>
  );
};

export default UnitHubDrawer;
