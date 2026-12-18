import { useId, useState } from 'react';
import { sourceTypeLabelKey } from '../utils/unitResultsPresentation';
import { formatDrawerDate } from '../utils/cellDrawerPresentation';

const TEACHING_STATUS_KEYS = {
  not_yet: 'notYet',
  approaching: 'approaching',
  meets: 'meets',
  exceeds: 'exceeds'
};

const scoreText = (value) => (Number.isFinite(Number(value)) ? Number(value).toFixed(2) : '');

// New scoring only: every source behind this student's score, newest first,
// with right/total, whether the score used it and why not. Folded by default
// because the history above already lists the work itself.
const EvidenceBehindScore = ({ view, evidence, t, language }) => {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const statusKey = TEACHING_STATUS_KEYS[view?.status || view?.leaning];
  const statusLabel = statusKey ? t(`unitResults.teaching.status.${statusKey}`) : '';
  let summaryLine = t('unitResults.teaching.notCountedHint');
  if (view?.state === 'scored') {
    summaryLine = t('unitResults.evidenceList.scored', {
      status: statusLabel,
      score: scoreText(view.scale4),
      percent: Math.round(Number(view.percent) || 0),
      used: view.sourcesUsed,
      questions: view.questionsUsed
    });
  } else if (view?.state === 'early_read') {
    summaryLine = t('unitResults.evidenceList.earlyRead', {
      status: statusLabel,
      score: scoreText(view.scale4),
      percent: Math.round(Number(view.percent) || 0),
      needed: view.questionsNeeded
    });
  }
  const list = Array.isArray(evidence) ? evidence : [];
  return (
    <section className="ae-drawer-section ae-evidence-list" aria-label={t('unitResults.evidenceList.title')}>
      <button
        type="button"
        className="ae-section-toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="ae-work-chevron" aria-hidden="true">{open ? '▾' : '▸'}</span>
        {t('unitResults.evidenceList.title')}
      </button>
      {open && (
        <div id={panelId}>
          <p className="ae-drawer-muted">{summaryLine}</p>
          {list.length === 0 ? (
            <p className="ae-drawer-muted">{t('unitResults.evidenceList.empty')}</p>
          ) : (
            <ul className="ae-evidence-items">
              {list.map((item, index) => (
                <li
                  key={`${item.sourceType}:${item.sourceTitle}:${item.date}:${index}`}
                  className={item.counted ? 'is-counted' : 'is-not-counted'}
                >
                  <div className="ae-evidence-line">
                    <strong dir="auto">{item.sourceTitle || t(sourceTypeLabelKey(item.sourceType))}</strong>
                    <span className="ae-evidence-type">{t(sourceTypeLabelKey(item.sourceType))}</span>
                  </div>
                  <div className="ae-evidence-line">
                    <span>{formatDrawerDate(item.date, language) || t('unitResults.evidenceList.noDate')}</span>
                    <span>
                      {item.possible > 0
                        ? t('unitResults.evidenceList.rightOf', {
                          correct: item.correct,
                          total: item.possible,
                          percent: Math.round(Number(item.percent) || 0)
                        })
                        : t('unitResults.evidenceList.noPoints')}
                    </span>
                  </div>
                  <div className="ae-evidence-line">
                    <span className={item.counted ? 'ae-evidence-used' : 'ae-evidence-skipped'}>
                      {item.counted
                        ? t('unitResults.evidenceList.counted')
                        : t(`unitResults.evidenceList.reason.${item.reason || 'beyond_sources'}`)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};

export default EvidenceBehindScore;
