import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  barSegments,
  displayQuestion,
  formatAnswerValue,
  formatCorrectAnswer,
  isCorrectAnswer,
  itemKey,
  mostCommonWrongAnswers,
  roundedPercent,
  sortItems,
  splitTemplate
} from '../utils/itemAnalysisView';

const REGRADABLE_SOURCE_TYPES = ['in_app_quiz', 'standards_practice', 'standards_test'];

const ItemCard = ({
  item,
  t,
  studentsById,
  totalStudents = 0,
  readOnly = false,
  onAcceptAnswer,
  onOpenStudent,
  onFlagQuestion,
  onUnflagQuestion,
  flagBusyKey = ''
}) => {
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
  const wrongStudents = [];
  const seenStudents = new Set();
  for (const studentId of Array.isArray(item.wrongStudentIds) ? item.wrongStudentIds : []) {
    const key = String(studentId);
    if (seenStudents.has(key)) continue;
    const student = studentsById.get(key);
    if (!student?.name) continue;
    seenStudents.add(key);
    wrongStudents.push({ id: key, name: student.name });
  }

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

  const correctText = formatCorrectAnswer(item, t);
  const wrongChoices = mostCommonWrongAnswers(item);
  const wrongTag = wrongChoices.length > 1
    ? t('unitResults.itemAnalysis.mostCommonWrongs', {
      answers: wrongChoices.map((option) => formatAnswerValue(item, option, t)).join(', ')
    })
    : wrongChoices.length === 1
      ? t('unitResults.itemAnalysis.mostCommonWrong', {
        answer: formatAnswerValue(item, wrongChoices[0], t)
      })
      : '';

  const flagged = Boolean(item.flagged);
  const flagKey = `flag:${item.questionKey}`;
  const unflagKey = `unflag:${item.questionKey}`;
  const flagBusy = flagBusyKey === flagKey;
  const unflagBusy = flagBusyKey === unflagKey;
  const totalForAnswers = Math.max(Number(totalStudents) || 0, answers);

  return (
    <li className={`unit-results-item ae-item-card${flagged ? ' is-flagged' : ''}`}>
      <div className="ae-item-head">
        <div className="ae-item-heading">
          {display.meta && <span className="ae-item-meta">{display.meta}</span>}
          {!display.hasText && <span className="ae-item-missing">{display.fallback}</span>}
        </div>
        <div className="ae-item-stats">
          <span className="ae-item-stat">
            {t('unitResults.itemAnalysis.incorrectSummary', { percent, incorrect, answers })}
          </span>
          {totalForAnswers > 0 && (
            <span
              className="ae-item-answered"
              title={t('unitResults.itemAnalysis.answeredHint')}
            >
              {t('unitResults.itemAnalysis.answeredOf', { answers, total: totalForAnswers })}
            </span>
          )}
        </div>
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
          {correctText && (
            <span className="ae-item-correcttag">
              {t('unitResults.itemAnalysis.correctAnswer', { answer: correctText })}
            </span>
          )}
          {wrongTag && <span className="ae-item-wrongtag">{wrongTag}</span>}
          {flagged && (
            <span className="ae-item-flaggedtag">{t('unitResults.itemAnalysis.flag.flagged')}</span>
          )}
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
          {wrongStudents.length > 0 && (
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
          {!readOnly && !flagged && onFlagQuestion && (
            <button
              type="button"
              className="ae-item-action ae-item-flag"
              title={t('unitResults.itemAnalysis.flag.title')}
              disabled={flagBusy}
              onClick={() => onFlagQuestion(item)}
            >
              {t(flagBusy
                ? 'unitResults.itemAnalysis.flag.flagging'
                : 'unitResults.itemAnalysis.flag.action')}
            </button>
          )}
          {!readOnly && flagged && onUnflagQuestion && item.flagId && (
            <button
              type="button"
              className="ae-item-action"
              disabled={unflagBusy}
              onClick={() => onUnflagQuestion(item)}
            >
              {t(unflagBusy
                ? 'unitResults.itemAnalysis.flag.unflagging'
                : 'unitResults.itemAnalysis.flag.unflag')}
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
              const isCorrect = isCorrectAnswer(item, entry.option);
              return (
                <li
                  key={optionKey}
                  className={`ae-item-breakdown-row${isCorrect ? ' is-correct' : ''}`}
                >
                  <span className="ae-item-breakdown-label" dir="auto">
                    {formatAnswerValue(item, entry.option, t)}
                    {isCorrect && (
                      <span className="ae-item-breakdown-correcttag">
                        {t('unitResults.itemAnalysis.correctRow')}
                      </span>
                    )}
                  </span>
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

      {studentsOpen && wrongStudents.length > 0 && (
        <div id={`${baseId}-students`} className="ae-item-students">
          <span className="ae-item-students-title">{t('unitResults.itemAnalysis.studentsTitle')}</span>
          <ul>
            {wrongStudents.map((student) => (
              <li key={student.id}>
                {onOpenStudent ? (
                  <button
                    type="button"
                    className="ae-item-student-chip is-button"
                    title={t('unitResults.itemAnalysis.openStudentHint')}
                    onClick={() => onOpenStudent(student.id)}
                  >
                    {student.name}
                  </button>
                ) : (
                  <span className="ae-item-student-chip">{student.name}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
};

const ItemAnalysisPanel = ({
  items,
  students = [],
  t,
  readOnly = false,
  onAcceptAnswer,
  onOpenStudent,
  onFlagQuestion,
  onUnflagQuestion,
  questionFlagBusyKey = ''
}) => {
  const [sortMode, setSortMode] = useState('incorrect');
  const rows = useMemo(() => sortItems(items, sortMode), [items, sortMode]);
  const studentsById = useMemo(
    () => new Map((Array.isArray(students) ? students : []).map((student) => [String(student.id), student])),
    [students]
  );
  const totalStudents = Array.isArray(students) ? students.length : 0;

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
            totalStudents={totalStudents}
            readOnly={readOnly}
            onAcceptAnswer={onAcceptAnswer}
            onOpenStudent={onOpenStudent}
            onFlagQuestion={onFlagQuestion}
            onUnflagQuestion={onUnflagQuestion}
            flagBusyKey={questionFlagBusyKey}
          />
        ))}
      </ul>
    </div>
  );
};

export default ItemAnalysisPanel;
