import { Suspense, lazy, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { HiOutlineArrowUturnLeft, HiOutlineInbox, HiOutlineRectangleStack } from 'react-icons/hi2';
import { LANGUAGE_OPTIONS, REPORT_TYPE_OPTIONS, DRAFT_STATUSES } from './constants';
import StudentSelectionSection from './components/StudentSelectionSection';
import ReportConfigurationSection from './components/ReportConfigurationSection';
import SourcesSection from './components/SourcesSection';
import SectionsSection from './components/SectionsSection';
import EmailRecipientsSection from './components/EmailRecipientsSection';
import CustomPromptSection from './components/CustomPromptSection';
import TeacherRemarkSection from './components/TeacherRemarkSection';
import ReportStepper from './components/ReportStepper';
import ReportSummary from './components/ReportSummary';
import DataUsedPanel from './components/DataUsedPanel';
import ReportActionBar from './components/ReportActionBar';
import PreviewPlaceholder from './components/PreviewPlaceholder';
import ConfirmDialog from './components/ConfirmDialog';
import useAdvancedReportGenerator from './hooks/useAdvancedReportGenerator';
import usePageWidth from './utils/usePageWidth';
import { STEP_KEYS, barActions, compactPane, stepBlocker } from './utils/workspaceSteps';
import {
  canUseSchoolScope as userCanUseSchoolScope,
  deliveryRowCopy,
  deliveryRowDot,
  deliveryRows,
  statusChip
} from './reportDeliveryUi';
import './AdvancedReportGenerator.css';

// Only needed once there is a draft, a list to read or a template to change.
const ReportPreview = lazy(() => import('./components/ReportPreview'));
const DraftListPanel = lazy(() => import('./components/DraftListPanel'));
const TemplateSettingsModal = lazy(() => import('./components/TemplateSettingsModal'));

const PanelSkeleton = ({ className = '' }) => (
  <div className={`rg-skeleton rg-skeleton-panel ${className}`} aria-hidden="true" />
);

const AdvancedReportGenerator = () => {
  const { t } = useTranslation(['reportGenerator']);
  const { user } = useSelector((state) => state.auth);
  const [pageRef, pageSize] = usePageWidth();
  const [pane, setPane] = useState('preview');
  const topRef = useRef(null);
  const headingRef = useRef(null);
  const {
    step,
    arrival,
    goToStep,
    startNewReport,
    openingDraft,
    selectedStudent,
    studentRecordFailed,
    handlePickStudent,
    handleClearStudent,
    classes,
    subjects,
    formData,
    generating,
    report,
    error,
    draft,
    draftStatus,
    dataExpanded,
    setDataExpanded,
    profiles,
    profilesError,
    prefilledProfile,
    setProfiles,
    regenerateOpen,
    setRegenerateOpen,
    settingsOpen,
    setSettingsOpen,
    handleInputChange,
    handleProfileSelect,
    handleGenerateDraft,
    handleApproveDraft,
    handleSendDraft,
    handleUpdateDraftContent,
    handleTeacherRemarkBlur,
    handleReopenDraft,
    handleRetryFailedEmails,
    handleCheckDelivery,
    handleRegenerate,
    handlePrintDraft,
    emailPreview,
    emailPreviewLoading,
    retryEmailPreview,
    sendError,
    deliveryInfo,
    draftSettings,
    evidencePreview,
    previewing,
    previewError,
    runEvidencePreview,
    showDrafts,
    handleToggleDrafts,
    draftsList,
    draftsLoading,
    draftsError,
    draftFilters,
    handleDraftFiltersChange,
    loadDrafts,
    openDraft,
    cancelTarget,
    cancelling,
    requestCancelDraft,
    dismissCancelDraft,
    confirmCancelDraft
  } = useAdvancedReportGenerator();

  const compact = pageSize !== 'wide';
  const chip = statusChip(draftStatus);
  const hasPreview = Boolean(report) || generating;
  const visiblePane = compactPane({ step, hasPreview, pane });
  const showForm = !compact || visiblePane === 'details';
  const showPreview = !compact || visiblePane === 'preview';
  const locked = Boolean(draft) && draftStatus !== DRAFT_STATUSES.DRAFT;
  const deliveries = deliveryRows(deliveryInfo);
  const studentName = [selectedStudent?.firstName, selectedStudent?.lastName].filter(Boolean).join(' ');

  // A new step starts at its top, with the keyboard on its heading.
  useLayoutEffect(() => {
    if (!arrival) return;
    const top = topRef.current;
    if (top) {
      const offset = parseFloat(getComputedStyle(top).scrollMarginTop) || 0;
      const target = top.getBoundingClientRect().top + window.scrollY - offset;
      if (window.scrollY > target) window.scrollTo({ top: Math.max(0, target), behavior: 'instant' });
    }
    headingRef.current?.focus({ preventScroll: true });
  }, [arrival]);

  // Each new or opened draft is shown first; "Details" is one tap away.
  const [paneFor, setPaneFor] = useState(null);
  if ((draft?._id || null) !== paneFor) {
    setPaneFor(draft?._id || null);
    setPane('preview');
  }

  const closeSettings = useCallback(() => setSettingsOpen(false), [setSettingsOpen]);
  const [settingsUsed, setSettingsUsed] = useState(false);
  const openSettings = () => {
    setSettingsUsed(true);
    setSettingsOpen(true);
  };

  const openRegenerate = () => {
    setPane('details');
    setRegenerateOpen(true);
  };

  const blocker = stepBlocker(step, formData);
  const bar = barActions({ step, hasDraft: Boolean(draft), status: draftStatus });
  const items = {
    continue: { label: t('continue'), onClick: () => goToStep(step + 1), disabled: Boolean(blocker) },
    generate: {
      label: t('generateDraft'),
      working: generating ? t('generating') : null,
      onClick: () => handleGenerateDraft(),
      disabled: !formData.studentId || !formData.sources.length
    },
    regenerate: { label: t('regenerate'), onClick: openRegenerate },
    approve: {
      label: t('approve'),
      look: 'rg-btn-success',
      working: generating ? t('approving') : null,
      onClick: handleApproveDraft
    },
    send: {
      label: draftStatus === DRAFT_STATUSES.FAILED ? t('trySendingAgain') : t('sendToRecipients'),
      look: 'rg-btn-success',
      working: generating ? t('sending') : null,
      onClick: handleSendDraft
    },
    reopen: { label: t('reopen'), title: t('reopenTitle'), onClick: handleReopenDraft },
    retryFailed: {
      label: t('retryFailed'),
      title: t('retryFailedTitle'),
      look: 'rg-btn-success',
      working: generating ? t('retrying') : null,
      onClick: handleRetryFailedEmails
    },
    checkDelivery: {
      label: t('checkDeliveryStatus'),
      title: t('checkDeliveryTitle'),
      look: 'rg-btn-secondary',
      onClick: () => handleCheckDelivery()
    },
    print: { label: t('print'), onClick: handlePrintDraft },
    cancelDraft: {
      label: t('cancelDraft'),
      look: 'rg-btn-ghost rg-btn-danger-text',
      onClick: () => requestCancelDraft({
        id: draft._id,
        label: [draft.student?.firstName, draft.student?.lastName].filter(Boolean).join(' ') || studentName
      })
    },
    startNew: { label: t('startNewReport'), onClick: startNewReport }
  };

  const actionBar = (
    <ReportActionBar
      actions={bar}
      items={items}
      size={pageSize}
      busy={generating}
      hint={blocker ? t(blocker) : null}
      onBack={() => goToStep(step - 1)}
    />
  );

  const showDraftsLabel = showDrafts ? t('backToGenerator') : t('draftsToggle');
  const DraftsIcon = showDrafts ? HiOutlineArrowUturnLeft : HiOutlineInbox;

  return (
    <div className={`rg-page is-${pageSize}`} ref={pageRef}>
      <div className="rg-head">
        <div className="rg-head-title">
          <p className="rg-eyebrow">{t('eyebrow')}</p>
          <h1>{t('pageTitle')}</h1>
          <p className="rg-sub">{t('pageSubtitle')}</p>
        </div>
        <div className="rg-head-actions">
          <button type="button" className="rg-btn rg-btn-secondary" onClick={handleToggleDrafts} title={showDraftsLabel}>
            <DraftsIcon aria-hidden="true" />
            <span className="rg-head-label">{showDraftsLabel}</span>
          </button>
          <button type="button" className="rg-btn rg-btn-secondary" onClick={openSettings} title={t('settingsButton')}>
            <HiOutlineRectangleStack aria-hidden="true" />
            <span className="rg-head-label">{t('settingsButton')}</span>
          </button>
        </div>
      </div>

      {showDrafts ? (
        <Suspense fallback={<PanelSkeleton />}>
          <DraftListPanel
            drafts={draftsList}
            loading={draftsLoading}
            error={draftsError}
            filters={draftFilters}
            onChangeFilters={handleDraftFiltersChange}
            onReload={() => loadDrafts()}
            onOpen={openDraft}
            onRequestCancel={requestCancelDraft}
          />
        </Suspense>
      ) : openingDraft ? (
        <div className="rg-layout" role="status" aria-label={t('openingDraft')}>
          <PanelSkeleton />
          <PanelSkeleton className="is-tall" />
        </div>
      ) : (
      <>
      <div className="rg-top" ref={topRef}>
        <ReportStepper activeStep={step} hasDraft={Boolean(draft)} onOpenStep={goToStep} />

        {(draft || formData.profileId) && (
          <div className="rg-topbar">
            <span className="rg-topbar-profile" dir="auto">
              {profiles.find((p) => p._id === formData.profileId)?.name || t('defaultProfile')}
            </span>
            {chip && (
              <span className={`rg-chip ${chip.cls}`} role="status">{t(chip.key)}</span>
            )}
          </div>
        )}

        {draft && draftSettings === 'missing' && (
          <p className="rg-notice is-warn" role="status">{t('settingsNotRecorded')}</p>
        )}
      </div>

      <h2 className="rg-step-title" ref={headingRef} tabIndex={-1}>{t(STEP_KEYS[step - 1])}</h2>

      {compact && step === 3 && hasPreview && (
        <div className="rg-switch" role="group" aria-label={t('paneSwitchLabel')}>
          {['details', 'preview'].map((name) => (
            <button
              key={name}
              type="button"
              className="rg-switch-btn"
              aria-pressed={visiblePane === name}
              onClick={() => setPane(name)}
            >
              {t(name === 'details' ? 'paneDetails' : 'panePreview')}
            </button>
          ))}
        </div>
      )}

      <div className={`rg-layout is-step-${step}`}>
        {showForm && (
          <div className="rg-configure">
            <div className="rg-step-body" key={step}>
              {step === 1 && (
                <>
                  <div className="rg-panel">
                    <div className="rg-panel-head">
                      <h3>{t('templateTitle')}</h3>
                      <span className="rg-hint">{t('templateHint')}</span>
                    </div>
                    <div className="rg-field">
                      <label className="rg-label" htmlFor="profileId">{t('reportProfile')}</label>
                      <select
                        id="profileId"
                        className="rg-select"
                        value={formData.profileId}
                        onChange={(e) => handleProfileSelect(e.target.value)}
                      >
                        <option value="">{t('defaultProfile')}</option>
                        {profiles.map((p) => (
                          <option key={p._id} value={p._id}>{p.name}</option>
                        ))}
                      </select>
                      {profilesError !== null && (
                        <p className="rg-field-error" role="alert">
                          {t('profilesLoadFailed')} <span dir="auto">{profilesError}</span>
                        </p>
                      )}
                      {prefilledProfile && !formData.profileId && (
                        <p className="rg-hint" data-testid="profile-prefill">
                          <span dir="auto">{t('fromTemplate', { name: prefilledProfile.name })}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <StudentSelectionSection
                    selectedStudent={selectedStudent}
                    onPickStudent={handlePickStudent}
                    onClearStudent={handleClearStudent}
                    classes={classes}
                    subjects={subjects}
                    classId={formData.classId}
                    studentId={formData.studentId}
                    subjectId={formData.subjectId}
                    onChange={handleInputChange}
                  />

                  <ReportConfigurationSection
                    reportTypes={REPORT_TYPE_OPTIONS}
                    languages={LANGUAGE_OPTIONS}
                    formData={formData}
                    onChange={handleInputChange}
                  />
                </>
              )}

              {step === 2 && (
                <>
                  <SourcesSection
                    selected={formData.sources}
                    studentId={formData.studentId}
                    checked={evidencePreview?.sources || report?.evidence?.sources || null}
                    checking={previewing}
                    checkError={previewError}
                    onChange={handleInputChange}
                    onCheck={runEvidencePreview}
                  />
                  <SectionsSection sections={formData.sections} onChange={handleInputChange} />
                  <EmailRecipientsSection
                    recipients={formData.recipients}
                    onChange={handleInputChange}
                    locked={locked}
                  />
                  <CustomPromptSection value={formData.customPrompt} onChange={handleInputChange} />
                  <TeacherRemarkSection
                    value={formData.teacherRemark}
                    onSave={handleTeacherRemarkBlur}
                    locked={locked}
                  />
                </>
              )}

              {step === 3 && (
                <>
                  {!draft && (
                    <ReportSummary
                      formData={formData}
                      student={selectedStudent}
                      studentFailed={studentRecordFailed}
                      subjects={subjects}
                      teacher={user}
                      onEditStep={goToStep}
                    />
                  )}

                  {draft && regenerateOpen && (
                    <div className="rg-panel">
                      <p className="rg-notice is-warn">{t('regenerateNotice')}</p>
                      <div className="rg-regenerate-actions">
                        <button type="button" className="rg-btn rg-btn-ghost" onClick={() => setRegenerateOpen(false)}>
                          {t('cancelAction')}
                        </button>
                        <button type="button" className="rg-btn rg-btn-primary" onClick={handleRegenerate} disabled={generating}>
                          {t('regenerate')}
                        </button>
                      </div>
                    </div>
                  )}

                  {report?.evidence && (
                    <DataUsedPanel
                      evidence={report.evidence}
                      expanded={dataExpanded}
                      onToggle={() => setDataExpanded(!dataExpanded)}
                    />
                  )}

                  {deliveries.length > 0 && (
                    <div className="rg-panel">
                      <div className="rg-panel-head">
                        <h3>{t('deliveryTitle')}</h3>
                        <span className="rg-hint">{t('deliveryHint')}</span>
                      </div>
                      {deliveries.map((row, idx) => {
                        const copy = deliveryRowCopy(row);
                        return (
                          <div key={row.email || idx} className="rg-data-row">
                            <span className={`rg-dot ${deliveryRowDot(row)}`} />
                            <span dir="auto">{row.name || row.email || row.recipientType}</span>
                            <span className="rg-count" dir="auto">
                              {t(copy.key, copy.error ? { reason: copy.error } : { reason: t(copy.fallbackKey) })}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
            {!compact && step === 3 && error && (
              <div className="rg-notice is-error" role="alert" dir="auto">{error}</div>
            )}
            {!compact && step === 3 && sendError && (
              <p className="rg-notice is-error" role="alert" dir="auto">{sendError}</p>
            )}
            {!compact && actionBar}
          </div>
        )}

        {/* Hidden, not removed: an unsaved edit must survive a look at the details. */}
        {(showPreview || report) && (
          <div className="rg-preview-col" hidden={!showPreview}>
            {report ? (
              <Suspense fallback={<PanelSkeleton className="is-tall" />}>
                <ReportPreview
                  key={draft?._id || 'report'}
                  emailPreview={emailPreview}
                  previewLoading={emailPreviewLoading}
                  draftStatus={draftStatus}
                  onContentChange={handleUpdateDraftContent}
                  onRetryPreview={retryEmailPreview}
                  rawHtml={report.report}
                />
              </Suspense>
            ) : (
              <PreviewPlaceholder
                generating={generating}
                studentChosen={Boolean(formData.studentId)}
                studentName={studentName}
                step={step}
              />
            )}
          </div>
        )}
      </div>

      {/* On a narrow screen the problem shows on whichever pane is open. */}
      {compact && step === 3 && error && (
        <div className="rg-notice is-error" role="alert" dir="auto">{error}</div>
      )}
      {compact && step === 3 && sendError && (
        <p className="rg-notice is-error" role="alert" dir="auto">{sendError}</p>
      )}
      {compact && actionBar}
      </>
      )}

      {settingsUsed && (
        <Suspense fallback={null}>
          <TemplateSettingsModal
            open={settingsOpen}
            onClose={closeSettings}
            profiles={profiles}
            onProfilesChange={setProfiles}
            classes={classes}
            canUseSchoolScope={userCanUseSchoolScope(user)}
            user={user}
          />
        </Suspense>
      )}

      <ConfirmDialog
        open={!!cancelTarget}
        title={t('cancelDraftTitle')}
        description={cancelTarget?.label
          ? t('cancelDraftDescription', { name: cancelTarget.label })
          : t('cancelDraftDescriptionNoName')}
        confirmLabel={t('cancelDraftConfirm')}
        cancelLabel={t('keepDraft')}
        busy={cancelling}
        onConfirm={confirmCancelDraft}
        onCancel={dismissCancelDraft}
      />
    </div>
  );
};

export default AdvancedReportGenerator;
