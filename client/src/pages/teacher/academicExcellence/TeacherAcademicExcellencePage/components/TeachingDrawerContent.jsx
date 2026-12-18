import { useEffect, useMemo, useRef, useState } from 'react';
import ScoreHero from './ScoreHero';
import TeachingNextStep from './TeachingNextStep';
import ScoreTrend from './ScoreTrend';
import EvidenceGroups from './EvidenceGroups';
import TeacherCheckControl from './TeacherCheckControl';
import {
  levelStatusGap,
  reportedBadges,
  reportedLevelPresentation,
  sourceTypeLabelKey,
  studentNextStepKey
} from '../utils/unitResultsPresentation';
import { classMetShare, formatDrawerDate, teacherCheckScoreOf } from '../utils/cellDrawerPresentation';
import {
  actionSetFor,
  bandsOf,
  buildEvidenceRows,
  heroStateOf,
  promptGroupFor,
  trendSeries
} from '../utils/teachingDrawer';
import './TeachingDrawer.css';

const isRtl = (language) => (typeof document !== 'undefined' && document.documentElement.dir
  ? document.documentElement.dir === 'rtl'
  : language === 'ar');

/**
 * The drawer's body when the new scoring is on: hero, next step, score over
 * time, the evidence grouped by whether it counts, and quiet footer links for
 * a teacher check and the report card override.
 */
const TeachingDrawerContent = ({
  target,
  mode,
  levelCount,
  teachingSettings,
  t,
  language = 'en',
  canDecide,
  canOverride,
  busy,
  savedChoice,
  history = [],
  historyLoading = false,
  historyError = '',
  onRecord,
  onSupportPack,
  onCopyStandardPrompt,
  onAddToGroup,
  onAssignPractice,
  onScheduleRecheck,
  onOverride,
  onSetAside,
  onUndoSetAside,
  onTeacherCheck,
  onFlagQuestion,
  onRetryHistory,
  canManageEvidence = false,
  evidenceBusyId = '',
  flagBusyKey = '',
  teacherCheckBusy = false
}) => {
  const { student, standard, cell, summary } = target;
  const view = cell?.teachingStatus?.view || null;
  const evidence = cell?.teachingStatus?.evidence;
  const state = heroStateOf(view);
  const stale = state !== 'none' && view?.stale === true;
  const bands = useMemo(() => bandsOf(teachingSettings), [teachingSettings]);
  const staleWeeks = Number(teachingSettings?.staleWeeks) || 4;
  const minQuestions = Number(teachingSettings?.minQuestions) || 0;

  const [checkOpen, setCheckOpen] = useState(false);

  const [checkRequest, setCheckRequest] = useState(0);
  const checkRef = useRef(null);

  // Opening the teacher check (or asking for it again) brings it into view
  // and puts focus on its first score button.
  useEffect(() => {
    if (!checkRequest) return undefined;
    const frame = requestAnimationFrame(() => {
      const node = checkRef.current;
      if (!node) return;
      node.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      node.querySelector('button:not([disabled])')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [checkRequest]);

  const rows = useMemo(
    () => buildEvidenceRows(historyLoading ? [] : evidence, history, { stale }),
    [evidence, history, historyLoading, stale]
  );
  const points = useMemo(
    () => trendSeries(rows, { bands, state, stale }),
    [rows, bands, state, stale]
  );

  const share = classMetShare(summary);
  const canAct = canDecide && share.assessed > 0 && !busy && !savedChoice;
  const openCheck = onTeacherCheck
    ? () => {
      setCheckOpen(true);
      setCheckRequest((value) => value + 1);
    }
    : null;

  const supportPack = onSupportPack && {
    key: 'pack',
    label: t('supportPack.build'),
    primary: true,
    disabled: !canAct,
    onClick: () => onSupportPack(student.id)
  };
  const addToGroup = (primary) => onAddToGroup && {
    key: 'group',
    label: t('unitResults.drawer.addToGroup'),
    primary,
    disabled: !canDecide || busy,
    onClick: () => onAddToGroup(student.id)
  };
  const recheck = onScheduleRecheck && {
    key: 'recheck',
    label: t('unitResults.drawer.markRecheck'),
    disabled: !canDecide || busy,
    onClick: () => onScheduleRecheck(student.id)
  };
  const practice = (primary = false) => onAssignPractice && {
    key: 'practice',
    label: t('reteach.assignPractice'),
    primary,
    disabled: !canDecide || busy,
    onClick: () => onAssignPractice(student.id)
  };
  const teacherCheck = openCheck && {
    key: 'check',
    label: t('unitResults.drawer.teacherCheck'),
    primary: true,
    disabled: busy,
    onClick: openCheck
  };

  const set = actionSetFor(state);
  let actions = [];
  let moreActions = [];
  let lockedAction = null;
  let withPrompt = false;
  if (set === 'support') {
    actions = [supportPack, addToGroup(false), recheck];
    withPrompt = true;
    moreActions = canDecide
      ? [
        { key: 'move_on', label: t('unitResults.decisions.moveOn'), disabled: !canAct, onClick: () => onRecord('move_on') },
        { key: 'support', label: t('unitResults.drawer.supportStudent'), disabled: !canAct, onClick: () => onRecord('support') }
      ]
      : [];
  } else if (set === 'group') {
    actions = [addToGroup(true), recheck];
    withPrompt = true;
  } else if (set === 'practice') {
    actions = [practice(false)];
    withPrompt = true;
  } else if (set === 'early') {
    actions = [practice(false)];
    if (onSupportPack) {
      const needed = Number(view?.questionsNeeded) || 0;
      lockedAction = {
        label: t('supportPack.build'),
        caption: [
          t('unitResults.teaching.earlyReadHint', { count: minQuestions || (Number(view?.questionsUsed) || 0) + needed }),
          needed > 0 ? t('unitResults.teaching.questionsNeeded', { count: needed }) : ''
        ].filter(Boolean).join(' ')
      };
    }
  } else {
    actions = [teacherCheck, practice(false)];
  }
  actions = actions.filter(Boolean);

  const promptGroup = withPrompt && canDecide && onCopyStandardPrompt ? promptGroupFor(state, summary) : null;
  const copyPrompt = promptGroup ? (kind) => onCopyStandardPrompt(promptGroup, kind) : null;

  const report = reportedLevelPresentation(cell?.reported?.level, levelCount);
  const gap = levelStatusGap(cell, levelCount);
  const sourceName = (title, sourceType) => title
    || (sourceType ? t(sourceTypeLabelKey(sourceType)) : t('unitResults.drawer.noSource'));

  const latestTeacherCheck = (Array.isArray(history) ? history : [])
    .find((entry) => entry.sourceType === 'teacher_check' && !entry.setAside) || null;

  const showOverride = mode === 'reported' && onOverride && canOverride && !busy;
  const footerLinks = [
    state !== 'none' && openCheck && { key: 'check', label: t('unitResults.drawer.teacherCheck'), onClick: openCheck },
    showOverride && { key: 'override', label: t('unitResults.drawer.override'), onClick: onOverride }
  ].filter(Boolean);

  const currentScore = state !== 'none' && Number.isFinite(Number(view?.scale4)) ? Number(view.scale4) : null;

  return (
    <>
      <ScoreHero
        t={t}
        view={view}
        state={state}
        bands={bands}
        staleWeeks={staleWeeks}
        reportLabelKey={report.labelKey}
        reportBadges={reportedBadges(cell?.reported || {})}
      />

      {gap && (
        <details className="ae-td-more ae-td-gap">
          <summary>{t('unitResults.drawer.gapWhy')}</summary>
          <p className="ae-drawer-muted" role="note">
            {t(gap.key, {
              ...gap.values,
              latestSource: sourceName(gap.values.latestSource, cell?.latest?.sourceType),
              reportSource: sourceName(gap.values.reportSource, null)
            })}
          </p>
        </details>
      )}

      <TeachingNextStep
        t={t}
        text={t(studentNextStepKey(cell), { n: Number(view?.questionsNeeded) || 0 })}
        actions={actions}
        lockedAction={lockedAction}
        onCopyPrompt={copyPrompt}
        promptDisabled={busy}
        moreActions={moreActions}
        statusText={busy ? t('unitResults.drawer.saving') : ''}
        savedText={savedChoice ? t('unitResults.drawer.saved') : ''}
      />

      <ScoreTrend
        t={t}
        language={language}
        points={historyLoading ? [] : points}
        currentScore={currentScore}
        rtl={isRtl(language)}
      />

      <EvidenceGroups
        rows={rows}
        early={state === 'early'}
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

      {checkOpen && onTeacherCheck && !historyLoading && (
        <div ref={checkRef} className="ae-td-check">
          <TeacherCheckControl
            currentScore={teacherCheckScoreOf(latestTeacherCheck)}
            currentDate={formatDrawerDate(latestTeacherCheck?.date, language)}
            initialCountsYear={latestTeacherCheck?.countsYear === true}
            busy={teacherCheckBusy}
            t={t}
            onSave={onTeacherCheck}
          />
        </div>
      )}

      {footerLinks.length > 0 && (
        <nav className="ae-td-footlinks" aria-label={t('unitResults.drawer.moreActions')}>
          {footerLinks.map((link, index) => (
            <span key={link.key} className="ae-td-footitem">
              {index > 0 && <span className="ae-td-sep" aria-hidden="true">·</span>}
              <button
                type="button"
                className="ae-td-link"
                aria-expanded={link.key === 'check' ? checkOpen : undefined}
                onClick={link.onClick}
              >
                {link.label}
              </button>
            </span>
          ))}
        </nav>
      )}
    </>
  );
};

export default TeachingDrawerContent;
