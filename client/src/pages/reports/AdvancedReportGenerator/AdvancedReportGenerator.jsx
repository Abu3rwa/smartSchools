import { useState } from 'react';
import {
  LANGUAGE_OPTIONS,
  REPORT_TYPE_OPTIONS,
  SOURCES,
  SECTIONS,
  DRAFT_STATUSES
} from './constants';
import StudentSelectionSection from './components/StudentSelectionSection';
import ReportConfigurationSection from './components/ReportConfigurationSection';
import EmailRecipientsSection from './components/EmailRecipientsSection';
import CustomPromptSection from './components/CustomPromptSection';
import TeacherRemarkSection from './components/TeacherRemarkSection';
import ReportPreview from './components/ReportPreview';
import TemplateSettingsModal from './components/TemplateSettingsModal';
import DraftListPanel from './components/DraftListPanel';
import ConfirmDialog from './components/ConfirmDialog';
import useAdvancedReportGenerator from './hooks/useAdvancedReportGenerator';
import {
  actionsFor,
  canUseSchoolScope as userCanUseSchoolScope,
  deliveryRowCopy,
  deliveryRowDot,
  deliveryRows,
  sourceStatusCopy,
  sourceStatusTone,
  statusChip,
  summarizeEvidenceSources
} from './reportDeliveryUi';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import './AdvancedReportGenerator.css';

const STEPS = [
  { key: 'stepWho' },
  { key: 'stepWhat' },
  { key: 'stepReview' }
];

const AdvancedReportGenerator = () => {
  const { t } = useTranslation(['reportGenerator']);
  const { user } = useSelector((state) => state.auth);
  const [step, setStep] = useState(1);
  const {
    students,
    selectedStudent,
    studentSearching,
    studentSearchError,
    searchStudents,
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
    resetGeneratedReport,
    emailPreview,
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

  const chip = statusChip(draftStatus);
  const actions = actionsFor(draftStatus);
  const canUseSchoolScope = userCanUseSchoolScope(user);

  const previewSources = evidencePreview?.sources || report?.evidence?.sources || null;
  const sourceSummary = previewSources ? summarizeEvidenceSources(previewSources) : null;

  // The draft is the workspace: opening or generating one lands on review.
  const activeStep = draft ? 3 : step;

  const startNewReport = () => {
    resetGeneratedReport();
    setStep(1);
  };

  const renderSourceStatus = (source) => {
    const ev = previewSources?.[source.key];
    const copy = sourceStatusCopy(ev);
    if (!copy) return null;
    return (
      <span className={`rg-source-status ${sourceStatusTone(ev)}`} dir="auto">
        {t(copy.key, copy.records != null ? { records: copy.records } : {})}
      </span>
    );
  };

  return (
    <div className="rg-page">
      {/* Header */}
      <div className="rg-head">
        <div className="rg-head-title">
          <p className="rg-eyebrow">{t('eyebrow')}</p>
          <h1>{t('pageTitle')}</h1>
          <p className="rg-sub">{t('pageSubtitle')}</p>
        </div>
        <div className="rg-head-actions">
          <button
            type="button"
            className="rg-btn rg-btn-secondary"
            onClick={handleToggleDrafts}
          >
            {showDrafts ? t('backToGenerator') : t('draftsToggle')}
          </button>
          <button
            type="button"
            className="rg-btn rg-btn-secondary"
            onClick={() => setSettingsOpen(true)}
            title={t('settingsButton')}
          >
            <span aria-hidden="true">⚙</span> {t('settingsButton')}
          </button>
        </div>
      </div>

      {showDrafts ? (
        <DraftListPanel
          drafts={draftsList}
          loading={draftsLoading}
          error={draftsError}
          filters={draftFilters}
          onChangeFilters={handleDraftFiltersChange}
          onReload={() => loadDrafts()}
          onOpen={openDraft}
          onRequestCancel={requestCancelDraft}
          onBack={handleToggleDrafts}
        />
      ) : (
      <>
      {/* Top bar with profile + status */}
      {(draft || formData.profileId) && (
        <div className="rg-topbar">
          <span className="rg-topbar-profile" dir="auto">
            {profiles.find(p => p._id === formData.profileId)?.name || t('defaultProfile')}
          </span>
          {chip && (
            <span className={`rg-chip ${chip.cls}`}>{t(chip.key)}</span>
          )}
        </div>
      )}

      {draft && draftSettings === 'missing' && (
        <p className="rg-notice is-warn" role="status">{t('settingsNotRecorded')}</p>
      )}

      {/* Steps */}
      <div className="rg-steps">
        <ol className="rg-stepper" aria-label={t('pageTitle')}>
          {STEPS.map((item, idx) => {
            const number = idx + 1;
            const state = number === activeStep ? 'is-current' : number < activeStep ? 'is-done' : '';
            return (
              <li
                key={item.key}
                className={`rg-step ${state}`}
                aria-current={number === activeStep ? 'step' : undefined}
              >
                <span className="rg-step-num" aria-hidden="true">{number}</span>
                <span className="rg-step-name">{t(item.key)}</span>
              </li>
            );
          })}
        </ol>
        <p className="rg-step-counter">{t('stepCounter', { current: activeStep, total: STEPS.length })}</p>
      </div>

      {/* Two-pane layout */}
      <div className="rg-layout">
        {/* Left: Configure */}
        <div className="rg-configure">
          {activeStep === 1 && (
            <>
              {/* Template */}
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
                  {profilesError && (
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

              {/* Student */}
              <StudentSelectionSection
                students={students}
                selectedStudent={selectedStudent}
                searching={studentSearching}
                searchError={studentSearchError}
                onSearch={searchStudents}
                onPickStudent={handlePickStudent}
                onClearStudent={handleClearStudent}
                classes={classes}
                subjects={subjects}
                formData={formData}
                onChange={handleInputChange}
              />

              {/* Configuration */}
              <ReportConfigurationSection
                reportTypes={REPORT_TYPE_OPTIONS}
                languages={LANGUAGE_OPTIONS}
                formData={formData}
                onChange={handleInputChange}
              />
            </>
          )}

          {activeStep === 2 && (
            <>
              {/* Data Sources */}
              <div className="rg-panel">
                <div className="rg-panel-head">
                  <h3>{t('dataSourcesTitle')}</h3>
                  <span className="rg-hint">{t('sourcesSelected', { selected: formData.sources.length })}</span>
                </div>
                <div className="rg-source-grid">
                  {SOURCES.map((source) => (
                    <label key={source.key} className="rg-source-item">
                      <input
                        type="checkbox"
                        name="sources"
                        value={source.key}
                        checked={formData.sources.includes(source.key)}
                        onChange={handleInputChange}
                      />
                      <span className="rg-source-name">{t(`source.${source.key}`)}</span>
                      {renderSourceStatus(source)}
                    </label>
                  ))}
                </div>
                {sourceSummary && (
                  <p className="rg-data-summary">{t('sourcesWithData', sourceSummary)}</p>
                )}
                <div className="rg-check-row">
                  <button
                    type="button"
                    className="rg-btn rg-btn-secondary"
                    onClick={runEvidencePreview}
                    disabled={previewing || !formData.studentId || !formData.sources.length}
                  >
                    {previewing ? t('checkingSources') : t('checkSources')}
                  </button>
                  <span className="rg-hint">{t('checkHint')}</span>
                </div>
                {!formData.studentId && (
                  <p className="rg-hint">{t('checkRequiresStudent')}</p>
                )}
                {formData.studentId && !formData.sources.length && (
                  <p className="rg-hint">{t('checkRequiresSources')}</p>
                )}
                {previewError && (
                  <p className="rg-field-error" role="alert" dir="auto">{previewError}</p>
                )}
              </div>

              {/* Report Sections */}
              <div className="rg-panel">
                <div className="rg-panel-head">
                  <h3>{t('sectionsTitle')}</h3>
                  <span className="rg-hint">{t('sectionsHint')}</span>
                </div>
                <div className="rg-section-list">
                  {SECTIONS.map((section, idx) => (
                    <div key={section.key} className="rg-section-row">
                      <label className="rg-source-item" style={{ flex: 1 }}>
                        <input
                          type="checkbox"
                          name={`sections.${idx}.enabled`}
                          checked={formData.sections[idx]?.enabled ?? true}
                          onChange={handleInputChange}
                        />
                        <span className="rg-source-name">{t(`section.${section.key}`)}</span>
                      </label>
                      <input
                        type="number"
                        className="rg-words-input"
                        name={`sections.${idx}.maxWords`}
                        value={formData.sections[idx]?.maxWords ?? section.defaultMaxWords}
                        onChange={handleInputChange}
                        min={50}
                        max={500}
                        aria-label={t('maxWordsFor', { section: t(`section.${section.key}`) })}
                        title={t('maxWordsFor', { section: t(`section.${section.key}`) })}
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Recipients */}
              <EmailRecipientsSection
                formData={formData}
                onChange={handleInputChange}
                locked={!!draft && draftStatus !== DRAFT_STATUSES.DRAFT}
              />

              {/* Custom Prompt */}
              <CustomPromptSection value={formData.customPrompt} onChange={handleInputChange} />

              {/* Teacher's own note to the family */}
              <TeacherRemarkSection
                value={formData.teacherRemark}
                onChange={handleInputChange}
                onBlur={handleTeacherRemarkBlur}
                locked={!!draft && draftStatus !== DRAFT_STATUSES.DRAFT}
              />
            </>
          )}

          {activeStep === 3 && (
            <>
              {/* Data Used */}
              {report?.evidence && (
                <div className="rg-panel">
                  <button
                    type="button"
                    className="rg-data-toggle"
                    onClick={() => setDataExpanded(!dataExpanded)}
                  >
                    <h3>{t('dataUsedTitle')}</h3>
                    <span className={`rg-chevron ${dataExpanded ? 'is-open' : ''}`} aria-hidden="true">▾</span>
                  </button>

                  {dataExpanded ? (
                    <div className="rg-data-body">
                      <p className="rg-data-summary">
                        {t('dataUsedSummary', {
                          records: report.evidence.totalRecordCount,
                          sources: report.evidence.availableSources.length
                        })}
                      </p>
                      {report.evidence.failedSources?.length > 0 && (
                        <p className="rg-notice is-warn">{t('dataUsedPartial')}</p>
                      )}
                      {Object.entries(report.evidence.sources).map(([key, val]) => {
                        const copy = sourceStatusCopy(val);
                        return (
                          <div
                            key={key}
                            className="rg-data-row"
                            title={val.status === 'failed' ? val.error || t('sourceUnreadable') : undefined}
                          >
                            <span className={`rg-dot ${
                              val.status === 'failed' ? 'is-red'
                                : val.status === 'no_data' ? 'is-grey'
                                : 'is-green'
                            }`} />
                            <span>{t(`source.${key}`)}</span>
                            <span className="rg-count">
                              {copy ? t(copy.key, copy.records != null ? { records: copy.records } : {}) : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rg-data-collapsed">
                      {report.evidence.availableSources.map((key) => (
                        <span key={key} className="rg-dot is-green" title={t(`source.${key}`)} />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Regenerate confirmation */}
              {regenerateOpen && (
                <div className="rg-panel">
                  <p className="rg-notice is-warn">{t('regenerateNotice')}</p>
                  <div className="rg-regenerate-actions">
                    <button type="button" className="rg-btn rg-btn-ghost" onClick={() => setRegenerateOpen(false)}>
                      {t('cancelAction')}
                    </button>
                    <button type="button" className="rg-btn rg-btn-primary" onClick={handleRegenerate}>
                      {t('regenerate')}
                    </button>
                  </div>
                </div>
              )}

              {/* Error */}
              {error && (
                <div className="rg-notice is-error" role="alert" dir="auto">
                  {error}
                </div>
              )}

              {/* Action bar */}
              <div className="rg-actions">
                {!draft && (
                  <button
                    type="button"
                    className="rg-btn rg-btn-primary"
                    onClick={handleGenerateDraft}
                    disabled={generating || !formData.studentId || !formData.sources.length}
                  >
                    {generating ? (
                      <>
                        <span className="rg-spinner" />
                        {t('generating')}
                      </>
                    ) : t('generateDraft')}
                  </button>
                )}

                {draft && actions.canApprove && (
                  <>
                    <button
                      type="button"
                      className="rg-btn rg-btn-secondary"
                      onClick={() => setRegenerateOpen(true)}
                      disabled={generating}
                    >
                      {t('regenerate')}
                    </button>
                    <button
                      type="button"
                      className="rg-btn rg-btn-success"
                      onClick={handleApproveDraft}
                      disabled={generating}
                    >
                      {generating ? (
                        <>
                          <span className="rg-spinner" />
                          {t('approving')}
                        </>
                      ) : t('approve')}
                    </button>
                  </>
                )}

                {draft && actions.canSend && (
                  <>
                    <button
                      type="button"
                      className="rg-btn rg-btn-secondary"
                      onClick={handleReopenDraft}
                      disabled={generating}
                      title={t('reopenTitle')}
                    >
                      {t('reopen')}
                    </button>
                    <button
                      type="button"
                      className="rg-btn rg-btn-success"
                      onClick={handleSendDraft}
                      disabled={generating}
                    >
                      {generating ? (
                        <>
                          <span className="rg-spinner" />
                          {t('sending')}
                        </>
                      ) : draftStatus === DRAFT_STATUSES.FAILED ? t('trySendingAgain') : t('sendToRecipients')}
                    </button>
                  </>
                )}

                {draft && actions.canRetryFailed && (
                  <>
                    <span className="rg-sent-label">{t('partialSentence')}</span>
                    <button
                      type="button"
                      className="rg-btn rg-btn-secondary"
                      onClick={handleReopenDraft}
                      disabled={generating}
                    >
                      {t('reopen')}
                    </button>
                    <button
                      type="button"
                      className="rg-btn rg-btn-secondary"
                      onClick={() => handleCheckDelivery()}
                      disabled={generating}
                      title={t('checkDeliveryTitle')}
                    >
                      {t('checkDeliveryStatus')}
                    </button>
                    <button
                      type="button"
                      className="rg-btn rg-btn-success"
                      onClick={handleRetryFailedEmails}
                      disabled={generating}
                      title={t('retryFailedTitle')}
                    >
                      {generating ? t('retrying') : t('retryFailed')}
                    </button>
                  </>
                )}

                {draft && draftStatus === DRAFT_STATUSES.UNKNOWN && (
                  <>
                    <span className="rg-sent-label">{t('unknownSentence')}</span>
                    <button
                      type="button"
                      className="rg-btn rg-btn-secondary"
                      onClick={() => handleCheckDelivery()}
                      disabled={generating}
                      title={t('checkDeliveryTitle')}
                    >
                      {t('checkDeliveryStatus')}
                    </button>
                  </>
                )}

                {actions.isSent && (
                  <>
                    <span className="rg-sent-label">✓ {t('sentBanner')}</span>
                    <button
                      type="button"
                      className="rg-btn rg-btn-secondary"
                      onClick={startNewReport}
                    >
                      {t('startNewReport')}
                    </button>
                  </>
                )}

                {draft && actions.canPrint && (
                  <button
                    type="button"
                    className="rg-btn rg-btn-secondary"
                    onClick={handlePrintDraft}
                  >
                    {t('print')}
                  </button>
                )}

                {draft && actions.canCancel && (
                  <button
                    type="button"
                    className="rg-btn rg-btn-ghost rg-btn-danger-text"
                    onClick={() => requestCancelDraft({
                      id: draft._id,
                      label: [draft.student?.firstName, draft.student?.lastName].filter(Boolean).join(' ')
                    })}
                    disabled={generating}
                  >
                    {t('cancelDraft')}
                  </button>
                )}
              </div>
              {sendError && (
                <p className="rg-send-error" dir="auto">{sendError}</p>
              )}
              {deliveryRows(deliveryInfo).length > 0 && (
                <div className="rg-panel">
                  <div className="rg-panel-head">
                    <h3>{t('deliveryTitle')}</h3>
                    <span className="rg-hint">{t('deliveryHint')}</span>
                  </div>
                  {deliveryRows(deliveryInfo).map((row, idx) => {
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

          {/* Step navigation */}
          <div className="rg-steps-nav">
            {activeStep > 1 && (
              <button type="button" className="rg-btn rg-btn-ghost" onClick={() => setStep(activeStep - 1)}>
                {t('back')}
              </button>
            )}
            {activeStep === 1 && !formData.studentId && (
              <span className="rg-hint">{t('needStudent')}</span>
            )}
            {activeStep === 2 && !formData.sources.length && (
              <span className="rg-hint">{t('needSource')}</span>
            )}
            {activeStep < 3 && (
              <button
                type="button"
                className="rg-btn rg-btn-primary rg-step-next"
                onClick={() => setStep(activeStep + 1)}
                disabled={activeStep === 1 ? !formData.studentId : !formData.sources.length}
              >
                {t('continue')}
              </button>
            )}
          </div>
        </div>

        {/* Right: Preview */}
        <div className="rg-preview-col">
          {report ? (
            <ReportPreview
              generating={generating}
              emailPreview={emailPreview}
              draftStatus={draftStatus}
              onContentChange={handleUpdateDraftContent}
              onRetryPreview={retryEmailPreview}
              rawHtml={report.report}
            />
          ) : (
            <div className="rg-preview-panel">
              <div className="rg-preview-head">
                <h3>{t('reportPreviewTitle')}</h3>
              </div>
              <div className="rg-empty">
                <div className="rg-empty-icon" aria-hidden="true">📄</div>
                <p>{t('previewEmpty')}</p>
              </div>
            </div>
          )}
        </div>
      </div>
      </>
      )}

      <TemplateSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        profiles={profiles}
        onProfilesChange={setProfiles}
        classes={classes}
        canUseSchoolScope={canUseSchoolScope}
        user={user}
      />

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
