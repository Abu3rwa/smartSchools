import { useTranslation } from 'react-i18next';

import { ASSESSMENT_ROLES, groupAssessments } from './unitAssessmentsPresentation.js';

const UnitAssessmentsSection = ({
  assessments,
  busy,
  onRoleChange,
  onResetRole,
  onOpenStandards,
  onOpenFormTags,
  onOpenTags
}) => {
  const { t } = useTranslation('curriculumLoop');

  const grouped = groupAssessments(assessments);

  return (
    <section className="unit-hub-section">
      <div className="unit-hub-section-header">
        <h3>{t('hub.assessments.title')}</h3>
        <button type="button" className="btn btn-sm" onClick={onOpenTags} disabled={busy}>
          {t('hub.assessments.tagStandards')}
        </button>
      </div>

      {assessments.length === 0 && <p className="unit-hub-note">{t('hub.assessments.empty')}</p>}

      {grouped.map((group) => (
        <div key={group.role} className="unit-hub-role-group">
          <h4>{group.role === 'other' ? t('hub.assessments.groups.other') : t(`hub.roles.${group.role}`)}</h4>
          <ul>
            {group.rows.map((item) => (
              <li key={item.id} className="unit-hub-assessment-row">
                <div>
                  <span className="unit-hub-assessment-title">{item.title}</span>
                  <span className="unit-hub-assessment-meta">
                    {t(`hub.assessments.sourceTypes.${item.sourceType}`)}
                    {item.purpose && (
                      <span className={`unit-hub-chip unit-hub-chip-${item.purpose}`}>
                        {t(`hub.assessments.purpose.${item.purpose}`)}
                      </span>
                    )}
                    {item.derived && (
                      <span className="unit-hub-chip unit-hub-chip-derived">
                        {t('hub.assessments.roleFromType')}
                      </span>
                    )}
                    {item.sourceRemoved && (
                      <span className="unit-hub-badge">{t('hub.assessments.sourceRemoved')}</span>
                    )}
                  </span>
                </div>
                <div className="unit-hub-assessment-actions">
                  {item.canTweakRole && onRoleChange && (
                    <>
                      <select
                        aria-label={t('hub.linkAssessment.roleLabel')}
                        value={item.role || ''}
                        disabled={busy}
                        onChange={(event) => onRoleChange(item, event.target.value)}
                      >
                        {ASSESSMENT_ROLES.map((role) => (
                          <option key={role} value={role}>{t(`hub.roles.${role}`)}</option>
                        ))}
                      </select>
                      {item.linked && onResetRole && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => onResetRole(item)}
                          disabled={busy}
                        >
                          {t('hub.assessments.resetRole')}
                        </button>
                      )}
                    </>
                  )}
                  {item.sourceType === 'gradebook_assessment' && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => onOpenStandards(item)}
                      disabled={busy}
                    >
                      {t('hub.assessments.standards')}
                    </button>
                  )}
                  {item.sourceType === 'google_form' && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => onOpenFormTags(item)}
                      disabled={busy}
                    >
                      {t('hub.assessments.questionTags')}
                    </button>
                  )}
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
