import { useTranslation } from 'react-i18next';

const ASSESSMENT_ROLES = ['pre_check', 'quick_check', 'unit_test', 'performance_task'];

const UnitAssessmentsSection = ({ assessments, busy, onOpenLink, onUnlink, onOpenStandards, onOpenFormTags }) => {
  const { t } = useTranslation('curriculumLoop');

  const grouped = ASSESSMENT_ROLES
    .map((role) => ({ role, rows: assessments.filter((item) => item.role === role) }))
    .filter((group) => group.rows.length > 0);

  return (
    <section className="unit-hub-section">
      <div className="unit-hub-section-header">
        <h3>{t('hub.assessments.title')}</h3>
        <button type="button" className="btn btn-sm" onClick={onOpenLink} disabled={busy}>
          {t('hub.assessments.link')}
        </button>
      </div>

      {assessments.length === 0 && <p className="unit-hub-note">{t('hub.assessments.empty')}</p>}

      {grouped.map((group) => (
        <div key={group.role} className="unit-hub-role-group">
          <h4>{t(`hub.roles.${group.role}`)}</h4>
          <ul>
            {group.rows.map((item) => (
              <li key={item.id} className="unit-hub-assessment-row">
                <div>
                  <span className="unit-hub-assessment-title">{item.title}</span>
                  <span className="unit-hub-assessment-meta">
                    {t(`hub.assessments.sourceTypes.${item.sourceType}`)}
                    {item.sourceRemoved && (
                      <span className="unit-hub-badge">{t('hub.assessments.sourceRemoved')}</span>
                    )}
                  </span>
                </div>
                <div className="unit-hub-assessment-actions">
                  {item.sourceType === 'gradebook_assessment' && item.assessmentGroupId && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => onOpenStandards(item)}
                      disabled={busy}
                    >
                      {t('hub.assessments.standards')}
                    </button>
                  )}
                  {item.sourceType === 'google_form' && item.formAssignmentId && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => onOpenFormTags(item)}
                      disabled={busy}
                    >
                      {t('hub.assessments.questionTags')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => onUnlink(item.id)}
                    disabled={busy}
                  >
                    {t('hub.assessments.unlink')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
};

export default UnitAssessmentsSection;
