import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  barSegments,
  blankAnswerParts,
  displayQuestion,
  itemKey,
  optionLabel,
  quoteAnswer,
  roundedPercent,
  sortItems,
  splitTemplate
} from '../utils/itemAnalysisView';

const formatBlankParts = (parts, t) => parts
  .map((part) => t('unitResults.itemAnalysis.blankAnswer', { number: part.number, value: part.value }))
  .join(' · ');

const REGRADABLE_SOURCE_TYPES = ['in_app_quiz', 'standards_practice', 'standards_test'];

// A fill-in answer keeps its blank labels; any other answer gets exactly one
// set of quotes, with an option letter when the question carries one.
const answerText = (item, option, t, { withLabel = true } = {}) => {
  const parts = blankAnswerParts(option);
  if (parts) return formatBlankParts(parts, t);
  const label = withLabel ? optionLabel(item, option) : '';
  const quoted = quoteAnswer(option);
  return label ? `${label} · ${quoted}` : quoted;
};

const ItemCard = ({ item, t, studentsById, readOnly = false, onAcceptAnswer }) => {
  const baseId = useId();
  const textRef = useRef(null);
  const [textOpen, setTextOpen] = useState(false);
  const [textOverflow, setTextOverflow] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [studentsOpen, setStudentsOpen] = useState(false);
  const [acceptingOption, setAcceptingOption] = useState(null);

  const display = displayQuestion(item, t);
  const percent = roundedPercent(item.incorrectPercent);
  const answers = Number(item.answers) || 0;
  const incorrect = Number(item.incorrect) || 0;
  const bar = barSegments(item);
  const segments = splitTemplate(display.text);
  const chosen = item.mostChosenWrong?.chosenOption;
  const breakdown = Array.isArray(item.optionBreakdown) ? item.optionBreakdown : [];
  const wrongCounts = new Map(
    (Array.isArray(item.wrongAnswers) ? item.wrongAnswers : [])
      .map((entry) => [String(entry.option), Number(entry.count) || 0])
  );
  const canRegrade = (Array.isArray(item.sourceTypes) ? item.sourceTypes : [])
    .some((sourceType) => REGRADABLE_SOURCE_TYPES.includes(String(sourceType)));
  const hasWrongOption = breakdown.some(
    (entry) => (wrongCounts.get(String(entry.option)) || 0) > 0
  );
  const acceptAnswer = async (option) => {
    if (!onAcceptAnswer || acceptingOption) return;
    setAcceptingOption(String(option));
    try {
      await onAcceptAnswer(item, option);
    } finally {
      setAcceptingOption(null);
    }
  };
  const wrongNames = [...new Set(
    (Array.isArray(item.wrongStudentIds) ? item.wrongStudentIds : [])
      .map((studentId) => studentsById.get(String(studentId))?.name)
      .filter(Boolean)
  )];

  // "Show more" appears only when the clamped text really needs two lines;
  // measuring the rendered box keeps that honest at every panel width.
  useLayoutEffect(() => {
    if (textOpen) return undefined;
    const node = textRef.current;
    if (!node) return undefined;
    const measure = () => setTextOverflow(node.scrollHeight > node.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [display.text, textOpen]);

  const canExpandText = display.hasText && textOverflow;

  const wrongTag = chosen
    ? t('unitResults.itemAnalysis.mostCommonWrong', {
      answer: answerText(item, chosen, t, { withLabel: false })
    })
    : '';

  return (
    <li className="unit-results-item ae-item-card">
      <div className="ae-item-head">
        <div className="ae-item-heading">
          {display.meta && <span className="ae-item-meta">{display.meta}</span>}
          {!display.hasText && <span className="ae-item-missing">{display.fallback}</span>}
        </div>
        <span className="ae-item-stat">
          {t('unitResults.itemAnalysis.incorrectSummary', { percent, incorrect, answers })}
        </span>
      </div>

      {display.hasText && (
        <p
          id={`${baseId}-text`}
          dir="auto"
          ref={textRef}
          className={`ae-item-text${!textOpen ? ' is-clamped' : ''}`}
        >
          {segments.map((segment, segmentIndex) => (
            segment.type === 'blank' ? (
              <span
                key={segmentIndex}
                className="ae-item-blank"
                title={t('unitResults.itemAnalysis.blankLabel', { number: segment.number })}
              >
                {`[ ${segment.number} ]`}
              </span>
            ) : (
              <span key={segmentIndex}>{segment.value}</span>
            )
          ))}
        </p>
      )}

      <div
        className="ae-item-bar"
        role="img"
        aria-label={t('unitResults.itemAnalysis.barLabel', { percent, incorrect, answers })}
      >
        <span className="ae-item-bar-part is-incorrect" style={{ width: `${bar.incorrect}%` }} />
        <span className="ae-item-bar-part is-correct" style={{ width: `${bar.correct}%` }} />
      </div>

      <div className="ae-item-footer">
        <div className="ae-item-tags">
          {wrongTag && <span className="ae-item-wrongtag">{wrongTag}</span>}
        </div>
        <div className="ae-item-actions">
          {canExpandText && (
            <button
              type="button"
              className="ae-item-action"
              aria-expanded={textOpen}
              aria-controls={`${baseId}-text`}
              onClick={() => setTextOpen((value) => !value)}
            >
              {t(textOpen ? 'unitResults.itemAnalysis.showLess' : 'unitResults.itemAnalysis.showMore')}
            </button>
          )}
          {breakdown.length > 0 && (
            <button
              type="button"
              className="ae-item-action"
              aria-expanded={detailsOpen}
              aria-controls={`${baseId}-breakdown`}
              onClick={() => setDetailsOpen((value) => !value)}
            >
              {t(detailsOpen
                ? 'unitResults.itemAnalysis.breakdownHide'
                : 'unitResults.itemAnalysis.breakdownShow')}
            </button>
          )}
          {wrongNames.length > 0 && (
            <button
              type="button"
              className="ae-item-action"
              aria-expanded={studentsOpen}
              aria-controls={`${baseId}-students`}
              onClick={() => setStudentsOpen((value) => !value)}
            >
              {t(studentsOpen
                ? 'unitResults.itemAnalysis.studentsHide'
                : 'unitResults.itemAnalysis.studentsShow')}
            </button>
          )}
        </div>
      </div>

      {detailsOpen && breakdown.length > 0 && (
        <>
          <ul id={`${baseId}-breakdown`} className="ae-item-breakdown">
            {breakdown.map((entry) => {
              const entryPercent = roundedPercent(entry.percent);
              const optionKey = String(entry.option);
              const wrongCount = wrongCounts.get(optionKey) || 0;
              const accepting = acceptingOption === optionKey;
              return (
                <li key={optionKey} className="ae-item-breakdown-row">
                  <span className="ae-item-breakdown-label" dir="auto">{answerText(item, entry.option, t)}</span>
                  <span className="ae-item-breakdown-value">
                    {t('unitResults.itemAnalysis.breakdownValue', {
                      n: entry.count,
                      percent: entryPercent
                    })}
                  </span>
                  <span className="ae-item-breakdown-track" aria-hidden="true">
                    <span style={{ width: `${entryPercent}%` }} />
                  </span>
                  {wrongCount > 0 && !readOnly && (
                    <span className="ae-item-breakdown-accept">
                      <button
                        type="button"
                        className="ae-item-accept"
                        disabled={!canRegrade || Boolean(acceptingOption)}
                        title={t(canRegrade
                          ? 'unitResults.itemAnalysis.accept.title'
                          : 'unitResults.itemAnalysis.accept.unsupported')}
                        onClick={() => acceptAnswer(entry.option)}
                      >
                        {t(accepting
                          ? 'unitResults.itemAnalysis.accept.accepting'
                          : 'unitResults.itemAnalysis.accept.action')}
                      </button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {!readOnly && !canRegrade && hasWrongOption && (
            <p className="ae-item-accept-note">{t('unitResults.itemAnalysis.accept.unsupported')}</p>
          )}
        </>
      )}

      {studentsOpen && wrongNames.length > 0 && (
        <div id={`${baseId}-students`} className="ae-item-students">
          <span className="ae-item-students-title">{t('unitResults.itemAnalysis.studentsTitle')}</span>
          <ul>
            {wrongNames.map((name) => <li key={name}>{name}</li>)}
          </ul>
        </div>
      )}
    </li>
  );
};

const ItemAnalysisPanel = ({ items, students = [], t, readOnly = false, onAcceptAnswer }) => {
  const [sortMode, setSortMode] = useState('incorrect');
  const rows = useMemo(() => sortItems(items, sortMode), [items, sortMode]);
  const studentsById = useMemo(
    () => new Map((Array.isArray(students) ? students : []).map((student) => [String(student.id), student])),
    [students]
  );

  if (rows.length === 0) {
    return <p className="unit-results-muted">{t('unitResults.itemAnalysis.empty')}</p>;
  }

  return (
    <div className="unit-results-item-analysis">
      <div className="ae-item-analysis-head">
        <h4 className="unit-results-item-title">{t('unitResults.itemAnalysis.title')}</h4>
        {rows.length > 1 && (
          <label className="ae-item-sort">
            <span>{t('unitResults.itemAnalysis.sortLabel')}</span>
            <select value={sortMode} onChange={(event) => setSortMode(event.target.value)}>
              <option value="incorrect">{t('unitResults.itemAnalysis.sortIncorrect')}</option>
              <option value="order">{t('unitResults.itemAnalysis.sortOrder')}</option>
            </select>
          </label>
        )}
      </div>
      <ul className="unit-results-item-list">
        {rows.map((item, index) => (
          <ItemCard
            key={itemKey(item, index)}
            item={item}
            t={t}
            studentsById={studentsById}
            readOnly={readOnly}
            onAcceptAnswer={onAcceptAnswer}
          />
        ))}
      </ul>
    </div>
  );
};

export default ItemAnalysisPanel;
