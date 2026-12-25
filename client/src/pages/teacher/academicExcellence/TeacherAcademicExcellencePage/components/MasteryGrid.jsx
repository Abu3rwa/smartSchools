import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HiChevronLeft, HiChevronRight } from 'react-icons/hi';
import StatusCell from './StatusCell';
import { currentLevelOf, isAlmostThere, meetsAnchor } from '../utils/unitResultsPresentation';
import { reportedTally } from '../utils/classSummary';
import { shortCodes } from '../../../../../utils/standardCodes';
import { formatDrawerDate } from '../utils/cellDrawerPresentation';
import { practiceLines, practiceOf, practiceSentence } from '../utils/skillpathPractice';

const COLUMN_MOVES = {
  ArrowRight: [0, 1],
  ArrowLeft: [0, -1],
  ArrowDown: [1, 0],
  ArrowUp: [-1, 0]
};

const MasteryGrid = ({
  visibleStrands,
  visibleStandards,
  rows,
  standardsWithStats,
  reportedStats,
  mode,
  levelCount,
  policy,
  developingPercent,
  teachingStatus = null,
  t,
  onOpenCell,
  onToggleStrand,
  onOpenStandard,
  onOpenStudent,
  lastResultDates,
  language = 'en'
}) => {
  const wrapRef = useRef(null);
  const dragRef = useRef(null);
  const suppressClickRef = useRef(false);
  const groupRefs = useRef(new Map());
  const [edges, setEdges] = useState({ left: false, right: false });

  const indexById = useMemo(
    () => new Map(visibleStandards.map((standard, index) => [String(standard.id), index])),
    [visibleStandards]
  );
  const statById = useMemo(
    () => new Map(standardsWithStats.map((stat) => [String(stat.standard.id), stat])),
    [standardsWithStats]
  );

  // Math.abs reads the scroll distance from the start edge in both
  // directions: RTL scrollLeft runs negative, LTR positive.
  const updateEdges = useCallback(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const position = Math.abs(wrap.scrollLeft);
    const left = position > 1;
    const right = position + wrap.clientWidth < wrap.scrollWidth - 1;
    setEdges((previous) => (
      previous.left === left && previous.right === right ? previous : { left, right }
    ));
  }, []);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return undefined;
    updateEdges();
    wrap.addEventListener('scroll', updateEdges, { passive: true });
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateEdges) : null;
    observer?.observe(wrap);
    return () => {
      wrap.removeEventListener('scroll', updateEdges);
      observer?.disconnect();
    };
  }, [updateEdges, visibleStandards, rows.length]);

  // Plain wheel scrolls the list first and continues sideways at the edge;
  // Shift+wheel stays native. A native listener is required to preventDefault.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return undefined;
    const onWheel = (event) => {
      if (event.shiftKey) return;
      if (wrap.scrollWidth <= wrap.clientWidth + 1) return;
      const rtl = getComputedStyle(wrap).direction === 'rtl';
      const forward = (amount) => {
        wrap.scrollLeft += rtl ? -amount : amount;
      };
      const canScrollY = wrap.scrollHeight > wrap.clientHeight + 1;
      if (!canScrollY) {
        if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
        event.preventDefault();
        forward(event.deltaY);
        return;
      }
      const atEdge = (event.deltaY > 0 && wrap.scrollTop + wrap.clientHeight >= wrap.scrollHeight - 1)
        || (event.deltaY < 0 && wrap.scrollTop <= 0);
      if (!atEdge) return;
      event.preventDefault();
      forward(event.deltaY);
    };
    wrap.addEventListener('wheel', onWheel, { passive: false });
    return () => wrap.removeEventListener('wheel', onWheel);
  }, []);

  // Scroll distance to each strand measured from the start edge, so the same
  // math works for both text directions.
  const scrollToStrand = (direction) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rtl = getComputedStyle(wrap).direction === 'rtl';
    const maxScroll = wrap.scrollWidth - wrap.clientWidth;
    const studentWidth = wrap.querySelector('.ae-student-col')?.offsetWidth || 0;
    const tableRect = wrap.querySelector('.ae-grid')?.getBoundingClientRect();
    if (!tableRect) return;
    // Measure from the table, not offsetLeft: cells inside the scrolled wrapper
    // shift with scrollLeft, while their distance from the start edge does not.
    const distanceFromStart = (element) => {
      const rect = element.getBoundingClientRect();
      const fromStart = rtl ? tableRect.right - rect.right : rect.left - tableRect.left;
      return Math.min(maxScroll, Math.max(0, fromStart - studentWidth));
    };
    const starts = [...groupRefs.current.values()]
      .map(distanceFromStart)
      .sort((a, b) => a - b);
    // In RTL the start edge scrolls to a negative scrollLeft; abs() is the
    // distance from that edge in both directions.
    const current = Math.abs(wrap.scrollLeft);
    const target = direction > 0
      ? starts.find((value) => value > current + 8)
      : [...starts].reverse().find((value) => value < current - 8);
    const targetPosition = target ?? (direction > 0 ? maxScroll : 0);
    const reduced = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    wrap.scrollTo({
      left: rtl ? -targetPosition : targetPosition,
      behavior: reduced ? 'auto' : 'smooth'
    });
  };

  // Drag to pan, but only after a real movement so a plain click still opens
  // the drawer.
  const handlePointerDown = (event) => {
    if (event.button !== 0) return;
    const wrap = wrapRef.current;
    if (!wrap || wrap.scrollWidth <= wrap.clientWidth + 1) return;
    dragRef.current = { x: event.clientX, left: wrap.scrollLeft, moved: false };
  };

  const handlePointerMove = (event) => {
    const drag = dragRef.current;
    const wrap = wrapRef.current;
    if (!drag || !wrap) return;
    const dx = event.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 5) return;
    drag.moved = true;
    wrap.classList.add('is-panning');
    const rtl = getComputedStyle(wrap).direction === 'rtl';
    wrap.scrollLeft = rtl ? drag.left + dx : drag.left - dx;
  };

  const endDrag = () => {
    const drag = dragRef.current;
    const wrap = wrapRef.current;
    if (drag?.moved) suppressClickRef.current = true;
    dragRef.current = null;
    wrap?.classList.remove('is-panning');
  };

  const handleClickCapture = (event) => {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    event.stopPropagation();
    event.preventDefault();
  };

  // Crosshair column highlight touches the DOM directly so hovering never
  // re-renders the memoized cells.
  const handlePointerOver = (event) => {
    const cell = event.target.closest?.('[data-col]');
    const wrap = wrapRef.current;
    if (!cell || !wrap) return;
    const column = cell.dataset.col;
    if (wrap.dataset.hoverCol === column) return;
    wrap.querySelectorAll('.is-col-hover').forEach((element) => element.classList.remove('is-col-hover'));
    wrap.querySelectorAll(`[data-col="${column}"]`).forEach((element) => element.classList.add('is-col-hover'));
    wrap.dataset.hoverCol = column;
  };

  const clearHover = () => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    wrap.querySelectorAll('.is-col-hover').forEach((element) => element.classList.remove('is-col-hover'));
    delete wrap.dataset.hoverCol;
  };

  const handleKeyDown = (event) => {
    const cell = event.target.closest?.('td[data-cell]');
    if (!cell) return;
    const move = COLUMN_MOVES[event.key];
    if (!move) return;
    event.preventDefault();
    // Arrow keys follow what the teacher sees, so horizontal moves flip in RTL.
    const rtl = getComputedStyle(cell).direction === 'rtl';
    const row = Number(cell.dataset.row) + move[0];
    const column = Number(cell.dataset.col) + (rtl ? -move[1] : move[1]);
    wrapRef.current
      ?.querySelector(`td[data-cell][data-row="${row}"][data-col="${column}"]`)
      ?.focus();
  };

  const reportedMode = mode === 'reported';
  const teachingOn = teachingStatus?.enabled === true;
  const columnCount = visibleStandards.length + 3;
  const thereKey = levelCount > meetsAnchor(levelCount) ? 'unitResults.grid.there' : 'unitResults.grid.thereMeets';
  const codes = useMemo(() => shortCodes(visibleStandards), [visibleStandards]);

  // One row's last column: what the student has reached, in the view on screen.
  const rowTotal = (row) => {
    if (!reportedMode) {
      return {
        reached: row.mastered,
        of: row.assessed,
        text: t('unitResults.grid.metOfAssessedLong', { met: row.mastered, assessed: row.assessed, total: visibleStandards.length })
      };
    }
    const { there, total } = reportedTally(row.cells, levelCount);
    return { reached: there, of: total, text: t('unitResults.grid.thereOf', { there, total }) };
  };

  // One column's share, over the whole class.
  const footStat = (standardId) => {
    if (reportedMode) {
      const stat = reportedStats?.get(standardId);
      return stat?.total > 0
        ? { percent: stat.percent, title: t('unitResults.grid.thereOf', stat) }
        : { percent: null, title: t('unitResults.reportedLevels.none') };
    }
    const stat = statById.get(standardId);
    return {
      percent: stat?.percent ?? 0,
      title: stat ? t('unitResults.grid.metPercentCell', { met: stat.met, total: stat.total, assessed: stat.assessed }) : ''
    };
  };

  return (
    <div className="ae-grid-shell">
      {edges.left && <div className="ae-fade start" aria-hidden="true" />}
      {edges.right && <div className="ae-fade end" aria-hidden="true" />}
      {edges.left && (
        <button
          type="button"
          className="ae-scroll-arrow start"
          onClick={() => scrollToStrand(-1)}
          aria-label={t('unitResults.grid.scrollPrev')}
        >
          <HiChevronLeft aria-hidden="true" />
        </button>
      )}
      {edges.right && (
        <button
          type="button"
          className="ae-scroll-arrow end"
          onClick={() => scrollToStrand(1)}
          aria-label={t('unitResults.grid.scrollNext')}
        >
          <HiChevronRight aria-hidden="true" />
        </button>
      )}

      <div
        ref={wrapRef}
        className={`ae-grid-wrap${edges.left ? ' is-scrolled-x' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={(event) => { endDrag(); clearHover(); }}
        onPointerOver={handlePointerOver}
        onClickCapture={handleClickCapture}
        onKeyDown={handleKeyDown}
      >
        <table
          className="ae-grid"
          role="grid"
          aria-label={mode === 'reported' ? t('unitResults.grid.reportedTitle') : t('unitResults.grid.title')}
          aria-rowcount={rows.length + 3}
          aria-colcount={columnCount}
        >
          <colgroup>
            <col className="ae-col-student" />
            {visibleStandards.map((standard) => (
              <col key={standard.id} className="ae-col-standard" />
            ))}
            <col className="ae-col-practice" />
            <col className="ae-col-met" />
          </colgroup>
          <thead>
            <tr role="row" aria-rowindex={1}>
              <th scope="col" rowSpan={2} className="ae-student-col ae-corner" role="columnheader" aria-colindex={1}>
                {t('unitResults.grid.student')}
              </th>
              {visibleStrands.map((strand) => (
                <th
                  key={strand.key}
                  scope="colgroup"
                  colSpan={strand.standards.length}
                  className="ae-group-head"
                  role="columnheader"
                  ref={(element) => {
                    if (element) groupRefs.current.set(strand.key, element);
                    else groupRefs.current.delete(strand.key);
                  }}
                >
                  <button
                    type="button"
                    className="ae-group-toggle"
                    onClick={() => onToggleStrand(strand.key)}
                    aria-label={t('unitResults.grid.hideStrand', { strand: strand.key })}
                    title={t('unitResults.grid.hideStrand', { strand: strand.key })}
                  >
                    {strand.key}
                    <span className="ae-group-count" aria-hidden="true">{strand.standards.length}</span>
                  </button>
                </th>
              ))}
              <th
                scope="col"
                rowSpan={2}
                className="ae-practice-col"
                role="columnheader"
                aria-colindex={columnCount - 1}
                title={t('unitResults.skillpath.hint')}
              >
                {t('unitResults.skillpath.column')}
              </th>
              <th
                scope="col"
                rowSpan={2}
                className="ae-met-col"
                role="columnheader"
                aria-colindex={columnCount}
                title={t(reportedMode ? 'unitResults.grid.thereHint' : 'unitResults.grid.metCountHint')}
              >
                {t(reportedMode ? thereKey : 'unitResults.grid.metCount')}
              </th>
            </tr>
            <tr role="row" aria-rowindex={2}>
              {visibleStandards.map((standard, column) => {
                const code = standard.code || standard.name;
                const lastResultAt = lastResultDates?.get(String(standard.id));
                const fullName = [
                  [standard.code, standard.name].filter(Boolean).join(' — '),
                  lastResultAt ? t('responses.lastResult', { date: formatDrawerDate(lastResultAt, language) }) : ''
                ].filter(Boolean).join('\n');
                const label = (
                  <>
                    <span className="ae-col-code">
                      {standard.isPriority && <span className="ae-star" aria-hidden="true">★</span>}
                      <bdi>{codes.get(String(standard.id))}</bdi>
                    </span>
                    {standard.code && standard.name && <span className="ae-col-name" dir="auto">{standard.name}</span>}
                  </>
                );
                return (
                  <th
                    key={standard.id}
                    scope="col"
                    role="columnheader"
                    aria-colindex={column + 2}
                    data-col={column}
                    className={`ae-col-head${standard.isPriority ? ' is-priority' : ''}`}
                    title={fullName}
                    tabIndex={-1}
                  >
                    {onOpenStandard ? (
                      <button
                        type="button"
                        className="ae-col-decide"
                        onClick={() => onOpenStandard(standard.id)}
                        title={[fullName, t('unitResults.decisions.openFor', { code })].filter(Boolean).join('\n')}
                        aria-label={t('unitResults.decisions.openFor', { code })}
                      >
                        {label}
                      </button>
                    ) : label}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {rows.length === 0 && (
              <tr role="row">
                <td className="ae-grid-empty" colSpan={columnCount} role="gridcell" tabIndex={0}>
                  {t('unitResults.tools.noMatches')}
                </td>
              </tr>
            )}
            {rows.map((row, rowIndex) => {
              const total = rowTotal(row);
              const practice = practiceOf(row.cells);
              const practiceShown = practiceLines(practice, t);
              return (
              <tr key={row.student.id} role="row" aria-rowindex={rowIndex + 3}>
                <th scope="row" className="ae-student-col" role="rowheader">
                  {onOpenStudent && row.notYet > 0 ? (
                    <button
                      type="button"
                      className="ae-student-name ae-text-btn"
                      title={t('unitResults.grid.openStudent', { name: row.student.name })}
                      onClick={() => onOpenStudent(String(row.student.id))}
                    >
                      {row.student.name}
                    </button>
                  ) : (
                    <span className="ae-student-name" title={row.student.name || row.student.id}>
                      {row.student.name || row.student.id}
                    </span>
                  )}
                  <span className="ae-flags">
                    {row.student.flags?.absences > 0 && (
                      <span className="ae-flag" title={t('unitResults.flags.absences')}>
                        {t('unitResults.flags.absencesShort')} {row.student.flags.absences}
                      </span>
                    )}
                    {row.student.flags?.hasSupportCase && (
                      <span className="ae-flag support" title={t('unitResults.flags.support')}>
                        {t('unitResults.flags.supportShort')}
                      </span>
                    )}
                  </span>
                </th>

                {visibleStandards.map((standard, column) => {
                  const index = indexById.get(String(standard.id));
                  const cell = index === undefined ? null : row.cells[index];
                  return (
                    <StatusCell
                      key={standard.id}
                      level={currentLevelOf(cell)}
                      almost={isAlmostThere(cell, developingPercent)}
                      reported={cell?.reported || null}
                      support={row.support?.[column] || null}
                      mode={mode}
                      levelCount={levelCount}
                      policy={policy}
                      latest={cell?.latest || null}
                      score={teachingOn ? (cell?.teachingStatus?.view ?? null) : undefined}
                      scoreDisplay={teachingStatus?.scoreDisplay}
                      studentId={row.student.id}
                      standardId={standard.id}
                      studentName={row.student.name || row.student.id}
                      standardCode={standard.code || standard.name || ''}
                      rowIndex={rowIndex}
                      colIndex={column}
                      tabIndex={rowIndex === 0 && column === 0 ? 0 : -1}
                      language={language}
                      t={t}
                      onOpen={onOpenCell}
                    />
                  );
                })}

                <td
                  className={`ae-practice-col${practice.answered === 0 ? ' is-none' : ''}`}
                  role="gridcell"
                  aria-colindex={columnCount - 1}
                  aria-label={`${row.student.name || row.student.id}: ${t('unitResults.skillpath.column')}, ${practiceSentence(practice, t)}`}
                >
                  <span className="ae-practice-done">{practiceShown.done}</span>
                  {practiceShown.how && <span className="ae-practice-how">{practiceShown.how}</span>}
                </td>

                <td
                  className="ae-met-col"
                  role="gridcell"
                  aria-colindex={columnCount}
                  aria-label={`${row.student.name || row.student.id}: ${total.text}`}
                  title={total.text}
                >
                  <bdi dir="ltr">
                    <span className="ae-met-value">{total.reached}</span>
                    <span className="ae-met-total">/{total.of}</span>
                  </bdi>
                </td>
              </tr>
              );
            })}
          </tbody>

          <tfoot>
            <tr role="row" aria-rowindex={rows.length + 3}>
              <th
                scope="row"
                className="ae-student-col ae-foot-label"
                title={t(reportedMode ? 'unitResults.grid.therePercentHint' : 'unitResults.grid.metPercentHint')}
              >
                {t(reportedMode ? thereKey : 'unitResults.grid.metPercent')}
              </th>
              {visibleStandards.map((standard, column) => {
                const { percent, title } = footStat(String(standard.id));
                return (
                  <td
                    key={standard.id}
                    className="ae-foot-stat"
                    role="gridcell"
                    aria-colindex={column + 2}
                    data-col={column}
                    title={title}
                    aria-label={`${standard.code || standard.name}: ${percent === null ? title : `${percent}%`}`}
                  >
                    {percent === null ? '–' : <bdi dir="ltr">{percent}%</bdi>}
                    {percent !== null && (
                      <span className="ae-foot-bar" aria-hidden="true"><span style={{ width: `${percent}%` }} /></span>
                    )}
                  </td>
                );
              })}
              <td className="ae-practice-col" role="gridcell" aria-colindex={columnCount - 1} />
              <td className="ae-met-col" role="gridcell" aria-colindex={columnCount} />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};

export default MasteryGrid;
