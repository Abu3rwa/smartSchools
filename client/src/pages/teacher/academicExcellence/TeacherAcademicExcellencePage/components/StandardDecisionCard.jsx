import { HiStar } from 'react-icons/hi';
import ItemAnalysisPanel from './ItemAnalysisPanel';
import ReteachActionMenu from './ReteachActionMenu';
import { decisionPresentation } from '../utils/unitResultsPresentation';

const StandardDecisionCard = ({ standard, summary, t, reteach }) => {
  const met = summary?.met ?? 0;
  const notYet = summary?.notYet ?? 0;
  const noEvidence = summary?.noEvidence ?? 0;
  const assessed = met + notYet;
  const decision = decisionPresentation(summary?.decision);

  return (
    <article className="unit-results-decision-card">
      <header className="unit-results-decision-header">
        <div className="unit-results-decision-title">
          {standard.isPriority && (
            <HiStar className="unit-results-star" aria-label={t('unitResults.priority')} />
          )}
          <strong>{standard.code || standard.name}</strong>
          {standard.code && standard.name && (
            <span className="unit-results-decision-name">{standard.name}</span>
          )}
        </div>
        <div className="unit-results-counts">
          <span className="unit-results-count met">{t('unitResults.counts.met')} {met}</span>
          <span className="unit-results-count not_yet">{t('unitResults.counts.notYet')} {notYet}</span>
          <span className="unit-results-count no_evidence">
            {t('unitResults.counts.noEvidence')} {noEvidence}
          </span>
        </div>
      </header>

      {assessed === 0 ? (
        <p className="unit-results-muted">{t('unitResults.decision.noEvidenceYet')}</p>
      ) : (
        <p className={`unit-results-decision-text ${decision.tone}`}>
          <span className="unit-results-decision-label">{t('unitResults.decision.title')}:</span>{' '}
          {t(decision.labelKey)}
        </p>
      )}

      {assessed > 0 && <ItemAnalysisPanel items={summary?.itemAnalysis} t={t} />}

      {notYet > 0 && reteach && (
        <ReteachActionMenu
          t={t}
          busy={reteach.busy}
          onPlanLesson={reteach.onPlanLesson}
          onAssignPractice={reteach.onAssignPractice}
          onScheduleRecheck={reteach.onScheduleRecheck}
        />
      )}
    </article>
  );
};

export default StandardDecisionCard;
