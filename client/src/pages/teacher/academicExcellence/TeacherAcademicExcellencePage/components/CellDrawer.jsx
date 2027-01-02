import { useEffect, useRef } from 'react';
import SideDrawer from './SideDrawer';
import DrawerNav from './DrawerNav';
import StatusSummary from './StatusSummary';
import NextStepCard from './NextStepCard';
import InfoTip from './InfoTip';
import TeacherCheckControl from './TeacherCheckControl';
import EvidenceHistory from './EvidenceHistory';
import { practiceOf, practiceSentence } from '../utils/skillpathPractice';
import TeachingDrawerContent from './TeachingDrawerContent';
import {
  currentLevelOf,
  decisionPresentation,
  isAlmostThere,
  isLowerPrecision,
  levelBands,
  levelStatusGap,
  passMarkFor,
  reportedBadges,
  exactReportedLevel,
  reportedLevelPresentation,
  sourceTypeLabelKey,
  statusPresentation,
  studentNextStepKey
} from '../utils/unitResultsPresentation';
import {
  arrowMove,
  classMetShare,
  clampPercent,
  formatDrawerDate,
  neighbourId,
  teacherCheckScoreOf
} from '../utils/cellDrawerPresentation';
import './CellDrawerEvidence.css';

const isTypingTarget = (node) => {
  const tag = node?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || node?.isContentEditable === true;
};

const CellDrawerBody = ({
  target,
  mode,
  levelCount,
  policy,
  t,
  language = 'en',
  canDecide,
  unitNote = '',
  canOverride,
  busy,
  savedChoice,
  history = [],
  historyLoading = false,
  historyError = '',
  studentOrder = [],
  standardOrder = [],
  onNavigate,
  onRecord,
  onCopyPrompt,
  onCopyStandardPrompt,
  teachingSettings = null,
  onGivePractice,
  onTeachAgain,
  onReportQuiz,
  onOverride,
  onSetAside,
  onUndoSetAside,
  onTeacherCheck,
  onFlagQuestion,
  onRetryHistory,
  canManageEvidence = false,
  supportStage = '',
  evidenceBusyId = '',
  flagBusyKey = '',
  teacherCheckBusy = false,
  onClose
}) => {
  const { student, standard, cell, summary } = target;
  const headingRef = useRef(null);

  const prevStudent = neighbourId(studentOrder, student.id, -1);
  const nextStudent = neighbourId(studentOrder, student.id, 1);
  const prevStandard = neighbourId(standardOrder, standard.id, -1);
  const nextStandard = neighbourId(standardOrder, standard.id, 1);

  const move = (axis, id) => {
    if (!id || !onNavigate) return;
    if (axis === 'student') onNavigate(id, standard.id);
    else onNavigate(student.id, id);
  };

  // ↑ ↓ change student, ← → change standard. Typing fields keep their keys.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (isTypingTarget(event.target)) return;
      const action = arrowMove(event.key, { rtl: document.documentElement.dir === 'rtl' });
      if (!action) return;
      const id = action.axis === 'student'
        ? neighbourId(studentOrder, student.id, action.step)
        : neighbourId(standardOrder, standard.id, action.step);
      if (!id) return;
      event.preventDefault();
      if (action.axis === 'student') onNavigate?.(id, standard.id);
      else onNavigate?.(student.id, id);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [studentOrder, standardOrder, student.id, standard.id, onNavigate]);

  const teachingView = cell?.teachingStatus?.view || null;
  const level = currentLevelOf(cell);
  const almost = isAlmostThere(cell, levelBands(policy).developing);
  const presentation = statusPresentation(level, { almost });
  const gap = levelStatusGap(cell, levelCount);
  const sourceName = (title, sourceType) => title
    || (sourceType ? t(sourceTypeLabelKey(sourceType)) : t('unitResults.drawer.noSource'));
  const correctCount = Number(cell?.latest?.correctCount);
  const questionCount = Number(cell?.latest?.questionCount);
  const hasTally = Number.isFinite(correctCount) && Number.isFinite(questionCount) && questionCount > 0;
  const reported = cell?.reported || null;
  const reportedPresentation = reportedLevelPresentation(reported?.level, levelCount);
  const badges = reportedBadges(reported || {});
  const decision = decisionPresentation(summary?.decision);
  const share = classMetShare(summary);
  const assessed = share.assessed;
  const canAct = canDecide && assessed > 0 && !busy && !savedChoice;
  const needsWork = level === 'not_yet' || level === 'approaching';

  const latest = cell?.latest || null;
  const percent = clampPercent(latest?.percent);
  const metaLine = latest
    ? [
      hasTally ? t('unitResults.drawer.correctShort', { correct: correctCount, total: questionCount }) : '',
      sourceName(latest.sourceTitle, latest.sourceType),
      formatDrawerDate(latest.date, language)
    ].filter(Boolean).join(' · ')
    : '';

  // The latest teacher check comes back through the same history the drawer
  // already loaded; a 0–4 score is stored as score × 25 percent.
  const latestTeacherCheck = (Array.isArray(history) ? history : [])
    .find((entry) => entry.sourceType === 'teacher_check' && !entry.setAside) || null;
  const teacherCheckScore = teacherCheckScoreOf(latestTeacherCheck);

  const quantity = (value, oneKey, manyKey) => {
    const n = Number(value) || 0;
    return t(n === 1 ? oneKey : manyKey, { n });
  };

  const gapNeedsWorkTitle = t('unitResults.drawer.actionNeedsWork');
  const studentActions = [
    onGivePractice && {
      key: 'practice',
      label: t('responses.verbs.practice'),
      primary: needsWork,
      disabled: !canDecide || busy || !needsWork,
      disabledTitle: gapNeedsWorkTitle,
      onClick: () => onGivePractice(student.id)
    },
    onTeachAgain && {
      key: 'teach',
      label: t('responses.verbs.teach'),
      disabled: !canDecide || busy || !needsWork,
      disabledTitle: gapNeedsWorkTitle,
      onClick: () => onTeachAgain(student.id)
    },
    onReportQuiz && {
      key: 'recheck',
      label: t('responses.verbs.reportQuiz'),
      disabled: !canDecide || busy,
      onClick: onReportQuiz
    }
  ].filter(Boolean);

  const moreActions = canDecide
    ? [
      {
        key: 'move_on',
        label: t('unitResults.decisions.moveOn'),
        disabled: !canAct,
        onClick: () => onRecord('move_on')
      },
      onCopyPrompt && {
        key: 'prompt',
        label: t('prompt.menuButton'),
        disabled: !canAct || !(Number(summary?.notYet) > 0),
        onClick: onCopyPrompt
      }
    ].filter(Boolean)
    : [];
  if (mode === 'reported' && onOverride && canOverride && !busy) {
    moreActions.push({ key: 'override', label: t('unitResults.drawer.override'), onClick: onOverride });
  }

  // Help that is already on its way replaces the class suggestion.
  const suggestion = supportStage
    ? { short: t('responses.lanes.supportRunning'), full: t(`responses.stage.${supportStage}`) }
    : { short: t(`unitResults.responseTag.${summary?.decision || 'none'}`), full: t(decision.labelKey) };
  const wholeClass = {
    summary: share.percent === null
      ? t('unitResults.drawer.wholeClassNone')
      : t('unitResults.drawer.wholeClassLine', {
        percent: share.percent,
        suggestion: suggestion.short
      }),
    detail: share.percent === null
      ? t('unitResults.decision.noEvidenceYet')
      : t('unitResults.drawer.wholeClassDetail', { met: share.met, assessed }),
    suggestion: suggestion.full
  };

  const heading = (
    <div className="ae-drawer-heading">
      <span className="ae-drawer-kicker">{t('unitResults.drawer.title')}</span>
      <h2 className="ae-drawer-student" ref={headingRef} tabIndex={-1} dir="auto">
        {student.name || student.id}
      </h2>
      <p className="ae-drawer-standard" dir="auto">
        {standard.code && <strong>{standard.code}</strong>}
        {standard.code && standard.name ? ' · ' : ''}
        {standard.name}
      </p>
    </div>
  );

  const nav = (
    <DrawerNav
      t={t}
      studentId={student.id}
      standardId={standard.id}
      studentOrder={studentOrder}
      standardOrder={standardOrder}
      prevStudent={prevStudent}
      nextStudent={nextStudent}
      prevStandard={prevStandard}
      nextStandard={nextStandard}
      onMove={move}
    />
  );

  return (
    <SideDrawer
      open
      title={t('unitResults.drawer.title')}
      closeLabel={t('unitResults.drawer.close')}
      onClose={onClose}
      testId="ae-cell-drawer"
      heading={heading}
      headerExtra={nav}
      initialFocusRef={headingRef}
      scrollKey={`${student.id}:${standard.id}`}
      variant={teachingView ? 'teaching' : ''}
    >
      {unitNote && <p className="ae-no-unit-note" role="note">{unitNote}</p>}
      {teachingView ? (
        <TeachingDrawerContent
          key={`${student.id}:${standard.id}`}
          target={target}
          mode={mode}
          levelCount={levelCount}
          teachingSettings={teachingSettings}
          t={t}
          language={language}
          canDecide={canDecide}
          canOverride={canOverride}
          busy={busy}
          savedChoice={savedChoice}
          history={history}
          historyLoading={historyLoading}
          historyError={historyError}
          onRecord={onRecord}
          onCopyStandardPrompt={onCopyStandardPrompt}
          onGivePractice={onGivePractice}
          onTeachAgain={onTeachAgain}
          onReportQuiz={onReportQuiz}
          onOverride={onOverride}
          onSetAside={onSetAside}
          onUndoSetAside={onUndoSetAside}
          onTeacherCheck={onTeacherCheck}
          onFlagQuestion={onFlagQuestion}
          onRetryHistory={onRetryHistory}
          canManageEvidence={canManageEvidence}
          evidenceBusyId={evidenceBusyId}
          flagBusyKey={flagBusyKey}
          teacherCheckBusy={teacherCheckBusy}
        />
      ) : (
        <>
          <StatusSummary
            t={t}
            presentation={presentation}
            reportedPresentation={reportedPresentation}
            reportedExact={reportedPresentation.tone === 'none' ? '' : exactReportedLevel(reported, policy)}
            reportBadges={badges}
            percent={percent}
            passMark={passMarkFor(standard)}
            metaLine={metaLine}
            lowerPrecision={isLowerPrecision(latest?.precision)}
            reported={reported}
            language={language}
          />

          <NextStepCard
            t={t}
            text={t(studentNextStepKey(cell, { almost }))}
            actions={studentActions}
            moreActions={moreActions}
            statusText={busy ? t('unitResults.drawer.saving') : ''}
            savedText={savedChoice ? t('unitResults.drawer.saved') : ''}
            wholeClass={wholeClass}
          />

          {cell && (
            <p className="ae-quick-stats">
              <span>{quantity(cell.evidenceCount, 'unitResults.drawer.stats.workOne', 'unitResults.drawer.stats.workMany')}</span>
              <span aria-hidden="true"> · </span>
              <span>{quantity(cell.occasions, 'unitResults.drawer.stats.daysOne', 'unitResults.drawer.stats.daysMany')}</span>
              <span aria-hidden="true"> · </span>
              <span>{quantity(cell.scoredPoints, 'unitResults.drawer.stats.questionsOne', 'unitResults.drawer.stats.questionsMany')}</span>
              <InfoTip
                text={[
                  t('unitResults.drawer.evidencePointsHint'),
                  t('unitResults.drawer.occasionsHint'),
                  t('unitResults.drawer.scoredPointsHint')
                ].join(' ')}
                label={t('unitResults.drawer.infoLabel', { name: t('unitResults.drawer.stats.label') })}
              />
            </p>
          )}

          {mode === 'practice' && practiceOf(cell).answered > 0 && (
            <p className="ae-drawer-muted ae-drawer-practice">
              {t('unitResults.skillpath.column')}: {practiceSentence(practiceOf(cell), t)}
            </p>
          )}

          {gap && (
            <details className="ae-next-more ae-gap">
              <summary>{t('unitResults.drawer.gapWhy')}</summary>
              <p className="ae-drawer-muted" role="note">
                {t(gap.key, {
                  ...gap.values,
                  latestSource: sourceName(gap.values.latestSource, latest?.sourceType),
                  reportSource: sourceName(gap.values.reportSource, null)
                })}
              </p>
            </details>
          )}

          {onTeacherCheck && !historyLoading && (
            <TeacherCheckControl
              key={`${student.id}:${standard.id}`}
              currentScore={teacherCheckScore}
              currentDate={formatDrawerDate(latestTeacherCheck?.date, language)}
              initialCountsYear={latestTeacherCheck?.countsYear === true}
              busy={teacherCheckBusy}
              t={t}
              onSave={onTeacherCheck}
            />
          )}

          <EvidenceHistory
            history={history}
            loading={historyLoading}
            error={historyError}
            t={t}
            language={language}
            canManage={canManageEvidence}
            onSetAside={onSetAside}
            onUndoSetAside={onUndoSetAside}
            busyId={evidenceBusyId}
            onFlagQuestion={onFlagQuestion ? (question) => onFlagQuestion(standard, question) : undefined}
            flagBusyKey={flagBusyKey}
            onRetry={onRetryHistory}
          />
        </>
      )}
    </SideDrawer>
  );
};

const CellDrawer = (props) => (props.target ? <CellDrawerBody {...props} /> : null);

export default CellDrawer;
