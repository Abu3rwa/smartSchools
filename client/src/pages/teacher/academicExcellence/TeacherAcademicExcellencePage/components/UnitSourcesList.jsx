import { useState } from 'react';
import UnitSelect from './UnitSelect';
import {
  ASSESSMENT_ROLES,
  linkSourceFor
} from '../../../../curriculum/CurriculumPage/components/unitHub/unitAssessmentsPresentation.js';
import {
  defaultSourceRole,
  groupSourcesByLink,
  sourceDisplayTitle,
  sourceKey,
  sourceStandardCodes,
  sourceTypeLabelKey
} from '../utils/unitResultsPresentation';

/** Where the results come from. Linking a source asks which unit it belongs to. */
const UnitSourcesList = ({
  sources = [],
  standards = [],
  language = 'en',
  units = [],
  currentUnitKey = '',
  busyKey = '',
  onLinkSource,
  t
}) => {
  const [roleByKey, setRoleByKey] = useState({});
  // The source waiting for its unit: { key, unitKey }.
  const [asking, setAsking] = useState(null);
  const canLink = units.length > 0;

  if (!Array.isArray(sources) || sources.length === 0) return null;

  const standardsById = new Map(
    (Array.isArray(standards) ? standards : []).map((standard) => [String(standard.id), standard])
  );
  const { linked, unlinked } = groupSourcesByLink(sources);
  const hasLinkableUnlinked = unlinked.some((source) => Boolean(linkSourceFor(source.sourceType)));
  const hasNonLinkableUnlinked = unlinked.some((source) => !linkSourceFor(source.sourceType));

  const renderSource = (source, isUnlinked) => {
    const key = sourceKey(source);
    const codes = sourceStandardCodes(source, standardsById);
    const title = sourceDisplayTitle({ source, t, language, standardCodes: codes });
    const linkable = Boolean(linkSourceFor(source.sourceType));
    const role = roleByKey[key] || defaultSourceRole(source);
    const busy = busyKey === key;

    return (
      <li key={key} className="unit-results-source">
        <span className="unit-results-source-type">{t(sourceTypeLabelKey(source.sourceType))}</span>
        <span className="unit-results-source-title" dir="auto">{title}</span>
        {source.role && (
          <span className="unit-results-source-role">{t(`hub.roles.${source.role}`)}</span>
        )}
        {isUnlinked && linkable && onLinkSource && (
          <div className="ae-source-controls">
            <select
              className="ae-source-role-select"
              value={role}
              disabled={!canLink || busy}
              aria-label={`${t('hub.linkAssessment.roleLabel')} — ${title}`}
              onChange={(event) => setRoleByKey((previous) => ({
                ...previous,
                [key]: event.target.value
              }))}
            >
              {ASSESSMENT_ROLES.map((option) => (
                <option key={option} value={option}>{t(`hub.roles.${option}`)}</option>
              ))}
            </select>
            <button
              type="button"
              className="teacher-ae-btn ae-source-link-btn"
              disabled={!canLink || busy}
              aria-expanded={asking?.key === key}
              onClick={() => setAsking(asking?.key === key ? null : { key, unitKey: currentUnitKey })}
            >
              {busy ? t('hub.linkAssessment.linking') : t('unitResults.sources.linkAction')}
            </button>
            {asking?.key === key && !busy && (
              <>
                <UnitSelect
                  t={t}
                  units={units}
                  value={asking.unitKey}
                  currentUnitKey={currentUnitKey}
                  onChange={(unitKey) => setAsking({ key, unitKey })}
                  label={`${t('unitResults.filters.unitPlaceholder')} — ${title}`}
                  placeholder={t('unitResults.filters.unitPlaceholder')}
                  className="ae-source-role-select"
                />
                <button
                  type="button"
                  className="teacher-ae-btn-primary ae-source-link-btn"
                  disabled={!asking.unitKey}
                  onClick={() => {
                    onLinkSource(source, role, asking.unitKey);
                    setAsking(null);
                  }}
                >
                  {t('hub.linkAssessment.link')}
                </button>
              </>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="ae-sources">
      {linked.length > 0 && (
        <section className="ae-sources-group">
          <p className="ae-sources-group-head">
            <span>{t('unitResults.sources.linkedGroup')}</span>
            <span className="ae-sources-count">{linked.length}</span>
          </p>
          <ul className="unit-results-source-list">
            {linked.map((source) => renderSource(source, false))}
          </ul>
        </section>
      )}
      {unlinked.length > 0 && (
        <details className="ae-sources-group ae-sources-unlinked">
          <summary className="ae-sources-summary">
            <span>{t('unitResults.sources.unlinkedGroup')}</span>
            <span className="ae-sources-count">{unlinked.length}</span>
          </summary>
          <div className="ae-sources-unlinked-body">
            <ul className="unit-results-source-list">
              {unlinked.map((source) => renderSource(source, true))}
            </ul>
            {hasLinkableUnlinked && !canLink && onLinkSource && (
              <p className="ae-sources-hint">{t('unitResults.sources.selectUnitHint')}</p>
            )}
            {hasNonLinkableUnlinked && (
              <p className="ae-sources-hint">{t('unitResults.sources.nonLinkableHint')}</p>
            )}
          </div>
        </details>
      )}
    </div>
  );
};

export default UnitSourcesList;
