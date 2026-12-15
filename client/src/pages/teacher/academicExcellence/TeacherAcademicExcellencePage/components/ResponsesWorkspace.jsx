import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiChevronLeft, HiStar } from 'react-icons/hi';
import useFocusTrap from '../../../../../hooks/useFocusTrap';
import StandardDecisionCard from './StandardDecisionCard';
import UnitSourcesList from './UnitSourcesList';
import { LANE_HINT_KEYS, LANE_LABEL_KEYS, groupByLane, laneCounts } from '../utils/decisionQueue';
import './ResponsesWorkspace.css';

const LANE_TONES = {
  needs_decision: 'needs',
  ready_to_close: 'ready',
  support_running: 'running',
  on_track: 'ontrack',
  not_enough: 'waiting'
};

const formatMoment = (value, language) => {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(language || 'en', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit'
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
};

const QueueItem = ({ card, active, onSelect, t }) => {
  const { standard, summary, lane } = card;
  const met = Number(summary?.met) || 0;
  const notYet = Number(summary?.notYet) || 0;
  const assessed = met + notYet;
  return (
    <button
      type="button"
      className={`ae-queue-item tone-${LANE_TONES[lane] || 'waiting'}${active ? ' is-active' : ''}`}
      aria-current={active ? 'true' : undefined}
      onClick={() => onSelect(String(standard.id))}
    >
      <span className="ae-queue-item-top">
        {standard.isPriority && (
          <HiStar className="unit-results-star" aria-label={t('unitResults.priority')} />
        )}
        <span className="ae-queue-item-code" dir="auto">{standard.code || standard.name}</span>
        <span className="ae-queue-item-lane">{t(LANE_LABEL_KEYS[lane])}</span>
      </span>
      {standard.code && standard.name && (
        <span className="ae-queue-item-name" dir="auto">{standard.name}</span>
      )}
      <span className="ae-queue-item-counts">
        <span>{t('responses.itemCounts', { met, notYet, assessed })}</span>
      </span>
    </button>
  );
};

/**
 * The Responses queue: one lane list, one standard at a time. Desktop shows
 * both panes; a phone shows the lane list full screen, then the standard full
 * screen with a back button and one sticky main action. Every number on screen
 * comes from the unit-results engine; this view only organizes it.
 */
const ResponsesWorkspace = ({
  open,
  narrow,
  cards = [],
  students = [],
  units = [],
  unitKey = '',
  unitsLoading = false,
  onSelectUnit,
  loading = false,
  error = '',
  onRetry,
  cyclesError = false,
  activeStandardId = '',
  preferDetail = false,
  onSelectStandard,
  onClose,
  readOnly = false,
  hasUnits = true,
  busyStandardId = '',
  closingStandardId = '',
  onDecide,
  onUndo,
  onCloseCycle,
  onExplain,
  onMakeGroup,
  onAssignPractice,
  onAcceptAnswer,
  onOpenStudent,
  onFlagQuestion,
  onUnflagQuestion,
  questionFlagBusyKey = '',
  reteachFor,
  bulkCandidates = [],
  onBulkMoveOn,
  bulkBusy = false,
  aiExplainOn = false,
  aiExplainBusy = false,
  onToggleAiExplain,
  previousVisitAt = null,
  sinceParts = [],
  sources = [],
  standards = [],
  onLinkSource,
  linkSourceBusyKey = '',
  t
}) => {
  const { i18n } = useTranslation('curriculumLoop');
  const sheetRef = useRef(null);
  // The workspace is mounted fresh each time it opens, so the phone starts on
  // the lane list (or straight on the chosen standard when one was clicked).
  const [phoneDetail, setPhoneDetail] = useState(Boolean(preferDetail));
  const [activePart, setActivePart] = useState('');

  useFocusTrap({
    active: open,
    containerRef: sheetRef,
    onEscape: onClose
  });

  useEffect(() => {
    if (!open) return undefined;
    document.body.classList.add('ae-drawer-open');
    return () => document.body.classList.remove('ae-drawer-open');
  }, [open]);

  if (!open) return null;

  // A "since you last looked" part narrows the same queue the card numbers
  // come from. A standard can sit in more than one part, so the filter is a
  // union of ids, never a second tally.
  const activeSincePart = activePart
    ? sinceParts.find((part) => part.part === activePart) || null
    : null;
  const filteredStandardIds = activeSincePart
    ? new Set(activeSincePart.standardIds.map(String))
    : null;
  const visibleCards = filteredStandardIds
    ? cards.filter((card) => filteredStandardIds.has(String(card.standard.id)))
    : cards;
  const visibleBulkCandidates = filteredStandardIds
    ? bulkCandidates.filter((candidate) => filteredStandardIds.has(String(candidate.standard.id)))
    : bulkCandidates;

  const activeCard = visibleCards.find((card) => String(card.standard.id) === String(activeStandardId))
    || visibleCards[0]
    || null;

  const toggleSincePart = (part) => {
    const next = activePart === part.part ? '' : part.part;
    setActivePart(next);
    if (!next) return;
    const ids = new Set(part.standardIds.map(String));
    const activeId = activeCard ? String(activeCard.standard.id) : '';
    if (!ids.has(activeId)) {
      const first = cards.find((card) => ids.has(String(card.standard.id)));
      if (first) onSelectStandard?.(String(first.standard.id));
    }
  };

  const groups = groupByLane(visibleCards).filter((group) => group.cards.length > 0);
  const counts = laneCounts(visibleCards);
  const visitLine = previousVisitAt ? t('responses.lastLooked', { when: formatMoment(previousVisitAt, i18n.language) }) : '';

  const selectCard = (standardId) => {
    onSelectStandard?.(standardId);
    if (narrow) setPhoneDetail(true);
  };

  const renderList = () => (
    <div className="ae-queue-list" role="region" aria-label={t('responses.title')}>
      {previousVisitAt && (
        <p className="ae-queue-lastseen-inline">{visitLine}</p>
      )}
      {sinceParts.length > 0 && (
        <div className="ae-since" role="group" aria-label={t('responses.sinceLastLook.title')}>
          <p className="ae-since-title">{t('responses.sinceLastLook.title')}</p>
          <div className="ae-since-chips">
            {sinceParts.map((part) => (
              <button
                key={part.part}
                type="button"
                className={`ae-since-chip${activePart === part.part ? ' is-active' : ''}`}
                aria-pressed={activePart === part.part}
                title={t(`responses.sinceLastLook.hint.${part.part}`)}
                onClick={() => toggleSincePart(part)}
              >
                <span>{t(`responses.sinceLastLook.part.${part.part}`)}</span>
                <span className="ae-since-count">{part.count}</span>
              </button>
            ))}
          </div>
          {activeSincePart && (
            <div className="ae-since-filter">
              <p>
                {t('responses.sinceLastLook.filtering', {
                  label: t(`responses.sinceLastLook.part.${activeSincePart.part}`),
                  n: visibleCards.length
                })}
              </p>
              <button type="button" className="teacher-ae-btn" onClick={() => setActivePart('')}>
                {t('responses.sinceLastLook.clear')}
              </button>
            </div>
          )}
        </div>
      )}
      <p className="ae-queue-summary">
        {t('responses.summary', {
          needs: counts.needs_decision,
          running: counts.support_running + counts.ready_to_close
        })}
      </p>
      {visibleBulkCandidates.length > 0 && !readOnly && (
        <div className="ae-queue-bulk">
          <p className="ae-queue-bulk-hint">{t('responses.bulkMoveOn.hint', { n: visibleBulkCandidates.length })}</p>
          <button
            type="button"
            className="teacher-ae-btn"
            onClick={onBulkMoveOn}
            disabled={bulkBusy}
          >
            {bulkBusy
              ? t('responses.bulkMoveOn.working')
              : t('responses.bulkMoveOn.action', { n: visibleBulkCandidates.length })}
          </button>
        </div>
      )}
      {activeSincePart && visibleCards.length === 0 ? (
        <div className="ae-state">
          <p className="ae-state-title">{t('responses.sinceLastLook.empty')}</p>
          <p className="ae-state-hint">{t('responses.sinceLastLook.emptyHint')}</p>
          <button type="button" className="teacher-ae-btn" onClick={() => setActivePart('')}>
            {t('responses.sinceLastLook.clear')}
          </button>
        </div>
      ) : groups.map((group) => (
        <section key={group.lane} className="ae-queue-lane" aria-label={t(LANE_LABEL_KEYS[group.lane])}>
          <header className="ae-queue-lane-head">
            <h3>{t(LANE_LABEL_KEYS[group.lane])}</h3>
            <span className="ae-queue-lane-count">{group.cards.length}</span>
          </header>
          <p className="ae-queue-lane-hint">{t(LANE_HINT_KEYS[group.lane])}</p>
          {group.cards.map((card) => (
            <QueueItem
              key={card.standard.id}
              card={card}
              active={Boolean(activeCard) && String(card.standard.id) === String(activeCard.standard.id)}
              onSelect={selectCard}
              t={t}
            />
          ))}
        </section>
      ))}
      <div className="ae-queue-pref">
        <label className="ae-ai-explain-toggle">
          <input
            type="checkbox"
            checked={aiExplainOn}
            disabled={aiExplainBusy || !onToggleAiExplain}
            onChange={(event) => onToggleAiExplain?.(event.target.checked)}
          />
          <span>{t('aiExplain.toggle')}</span>
        </label>
        <p className="ae-drawer-muted">{t('aiExplain.hint')}</p>
      </div>
    </div>
  );

  const renderDetail = () => {
    if (!activeCard) {
      return <p className="unit-results-muted">{t('responses.empty')}</p>;
    }
    const { standard, summary, cycle, lane, why } = activeCard;
    const busy = busyStandardId === String(standard.id) || closingStandardId === String(standard.id);
    const unitList = Array.isArray(units) ? units : [];
    return (
      <div className="ae-queue-detail">
        {narrow && (
          <button
            type="button"
            className="ae-queue-back"
            onClick={() => setPhoneDetail(false)}
          >
            <HiChevronLeft aria-hidden="true" />
            <span>{t('responses.backToList')}</span>
          </button>
        )}
        {readOnly && (
          <div className="ae-queue-unit">
            {unitList.length > 0 ? (
              <>
                <label className="ae-queue-unit-label" htmlFor="ae-queue-unit-select">
                  {t('responses.unitPicker.label')}
                </label>
                <select
                  id="ae-queue-unit-select"
                  className="ae-queue-unit-select"
                  value={unitKey || ''}
                  disabled={unitsLoading}
                  onChange={(event) => {
                    if (event.target.value) onSelectUnit?.(event.target.value);
                  }}
                >
                  <option value="">{t('responses.unitPicker.placeholder')}</option>
                  {unitList.map((unit) => (
                    <option key={unit.key} value={unit.key}>
                      {unit.title || unit.key}
                    </option>
                  ))}
                </select>
                <p className="ae-queue-unit-hint">{t('responses.unitPicker.hint')}</p>
              </>
            ) : (
              <p className="ae-drawer-muted">
                {t(hasUnits ? 'responses.unitPicker.loading' : 'unitResults.all.recordHintNoUnit')}
              </p>
            )}
          </div>
        )}
        {cyclesError && <p className="unit-results-muted">{t('reteach.historyUnavailable')}</p>}
        <StandardDecisionCard
          key={standard.id}
          standard={standard}
          summary={summary}
          students={students}
          t={t}
          cycle={cycle}
          lane={lane}
          why={why}
          recheckUse={activeCard.recheck || null}
          readOnly={readOnly}
          hideReadOnlyHint
          busy={busy}
          language={i18n.language}
          onDecide={(choice, studentIds, note, followUpDate) => onDecide?.(
            standard,
            summary,
            choice,
            studentIds,
            note,
            followUpDate
          )}
          onUndo={onUndo}
          onCloseCycle={onCloseCycle}
          onExplain={onExplain ? () => onExplain(standard) : undefined}
          onMakeGroup={onMakeGroup ? () => onMakeGroup(standard, summary) : undefined}
          onAssignPractice={onAssignPractice
            ? () => onAssignPractice(standard, summary, cycle)
            : undefined}
          onAcceptAnswer={onAcceptAnswer
            ? (item, answer) => onAcceptAnswer(standard, item, answer)
            : undefined}
          onOpenStudent={onOpenStudent
            ? (studentId) => onOpenStudent(studentId, standard.id)
            : undefined}
          onFlagQuestion={onFlagQuestion
            ? (item) => onFlagQuestion(standard, item)
            : undefined}
          onUnflagQuestion={onUnflagQuestion
            ? (item) => onUnflagQuestion(standard, item)
            : undefined}
          questionFlagBusyKey={questionFlagBusyKey}
          reteach={reteachFor ? reteachFor(standard, summary, cycle) : null}
        />
        {sources.length > 0 && (
          <section className="ae-drawer-section">
            <h3>{t('unitResults.sources.title')}</h3>
            <UnitSourcesList
              sources={sources}
              standards={standards}
              language={i18n.language}
              canLink={!readOnly && Boolean(unitKey)}
              busyKey={linkSourceBusyKey}
              onLinkSource={onLinkSource}
              t={t}
            />
          </section>
        )}
      </div>
    );
  };

  return (
    <div
      className="ae-queue-backdrop"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div
        ref={sheetRef}
        className="ae-queue-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={t('responses.title')}
        tabIndex={-1}
        data-testid="ae-responses-workspace"
      >
        <header className="ae-queue-head">
          <div className="ae-queue-head-text">
            <h2>{t('responses.title')}</h2>
            {visitLine && !narrow && <p className="ae-queue-lastseen">{visitLine}</p>}
          </div>
          <button
            type="button"
            className="ae-icon-btn ae-queue-close"
            onClick={onClose}
            aria-label={t('responses.close')}
          >
            ×
          </button>
        </header>
        <div className="ae-queue-body">
          {error ? (
            <div className="ae-state ae-state-error" role="alert">
              <p>{error || t('unitResults.loadFailed')}</p>
              <button type="button" className="teacher-ae-btn" onClick={onRetry}>
                {t('unitResults.retry')}
              </button>
            </div>
          ) : loading ? (
            <div className="ae-skeleton ae-panel-skeleton" role="status" aria-label={t('responses.loading')}>
              {Array.from({ length: 5 }, (_, index) => (
                <div className="ae-skeleton-row" key={index}>
                  <span className="ae-skeleton-bar name" />
                  <span className="ae-skeleton-bar wide" />
                </div>
              ))}
            </div>
          ) : cards.length === 0 ? (
            <div className="ae-state">
              <p className="ae-state-title">{t('responses.empty')}</p>
              <p className="ae-state-hint">{t('responses.emptyHint')}</p>
            </div>
          ) : narrow ? (
            phoneDetail ? renderDetail() : renderList()
          ) : (
            <div className="ae-queue-panes">
              {renderList()}
              {renderDetail()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ResponsesWorkspace;
