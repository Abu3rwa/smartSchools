import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import ModelAudioPreview from "../ModelAudioPreview.jsx";
import { readingHasStandards } from "../ReadingTextsListPage/readingTablePresentation.js";
import { EVIDENCE_USES } from "./workspaceModel.js";
import { useAssignReading } from "./hooks/useAssignReading.js";

const formatCents = (value) => {
  const cents = Number(value) || 0;
  return cents >= 1 ? Math.round(cents) : Math.round(cents * 100) / 100;
};

export default function AssignForm({ text, classes, initialClassId, onCreated, onCancel, onBusyChange }) {
  const { t } = useTranslation(["reading"]);
  const {
    dirty,
    assignClassId,
    setAssignClassId,
    assignDueDate,
    setAssignDueDate,
    assignInstructions,
    setAssignInstructions,
    assignPublished,
    setAssignPublished,
    assignPublishAt,
    setAssignPublishAt,
    evidenceUse,
    setEvidenceUse,
    assignSubmitting,
    handleAssignSubmit,
    readingGate,
    enableReadingGate,
    disableReadingGate,
    setReadingGateField,
    fluency,
    fluencyAvailable,
    enableFluency,
    disableFluency,
    toggleFluencyPart,
    setFluencyField,
    coverage,
    coverageParts,
    coverageLoading,
    coverageError,
    selectedCoverage,
    generatingAudio,
    audioProgress,
    cancelAudioGeneration,
    generateSelectedAudio,
  } = useAssignReading({ text, initialClassId, onCreated });

  const busy = dirty || generatingAudio;
  useEffect(() => {
    onBusyChange(busy);
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);

  return (
    <section className="rw-assign" aria-labelledby="rw-assign-title">
      <h3 id="rw-assign-title">{t("reading:texts.assignTitle", { title: text.title })}</h3>
    <form onSubmit={handleAssignSubmit} className="rw-form">
      <div className="rw-form-row">
      <div className="form-group">
        <label htmlFor="assign-class">{t("reading:texts.assignClass")}</label>
        <select
          id="assign-class"
          value={assignClassId}
          onChange={(e) => setAssignClassId(e.target.value)}
          required
        >
          <option value="">{t("reading:texts.selectClass")}</option>
          {classes.map((c) => (
            <option key={c._id} value={c._id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="form-group">
        <label htmlFor="assign-due">{t("reading:texts.dueDateOptional")}</label>
        <input
          id="assign-due"
          type="date"
          value={assignDueDate}
          onChange={(e) => setAssignDueDate(e.target.value)}
        />
      </div>

      </div>

      <div className="form-group">
        <label htmlFor="assign-evidence">{t("reading:evidence.label")}</label>
        <select
          id="assign-evidence"
          value={evidenceUse}
          onChange={(e) => setEvidenceUse(e.target.value)}
          aria-describedby="assign-evidence-hint"
        >
          {EVIDENCE_USES.map((use) => (
            <option key={use} value={use}>{t(`reading:evidence.${use}`)}</option>
          ))}
        </select>
        <small id="assign-evidence-hint">
          {t(readingHasStandards(text) ? "reading:evidence.hint" : "reading:evidence.noStandards")}
        </small>
      </div>

      <div className="fluency-toggle-row">
        <div>
          <strong>{t("reading:texts.publish.toggleTitle")}</strong>
          <p>{t("reading:texts.publish.toggleHint")}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={assignPublished}
          className={`reading-switch${assignPublished ? " is-on" : ""}`}
          onClick={() => setAssignPublished((current) => !current)}
        >
          <span>
            {assignPublished
              ? t("reading:texts.publish.on")
              : t("reading:texts.publish.off")}
          </span>
          <span className="reading-switch-track" aria-hidden="true">
            <span className="reading-switch-thumb" />
          </span>
        </button>
      </div>

      {assignPublished && (
        <div className="form-group">
          <label htmlFor="assign-publish-at">
            {t("reading:texts.publish.publishOn")}
          </label>
          <input
            id="assign-publish-at"
            type="datetime-local"
            value={assignPublishAt}
            onChange={(e) => setAssignPublishAt(e.target.value)}
          />
          <small>{t("reading:texts.publish.publishHint")}</small>
        </div>
      )}

      <div className="form-group">
        <label htmlFor="assign-instructions">{t("reading:texts.instructionsOptional")}</label>
        <textarea
          id="assign-instructions"
          value={assignInstructions}
          onChange={(e) => setAssignInstructions(e.target.value)}
          rows={3}
          placeholder={t("reading:texts.instructionsPlaceholder")}
        />
      </div>

      <div className="fluency-toggle-row">
        <div>
          <strong>{t("reading:texts.gate.toggleTitle")}</strong>
          <p>{t("reading:texts.gate.toggleHint")}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(readingGate)}
          className={`reading-switch${readingGate ? " is-on" : ""}`}
          onClick={() => (readingGate ? disableReadingGate() : enableReadingGate())}
        >
          <span>{readingGate
            ? t("reading:texts.gate.on")
            : t("reading:texts.gate.off")}</span>
          <span className="reading-switch-track" aria-hidden="true">
            <span className="reading-switch-thumb" />
          </span>
        </button>
      </div>

      {readingGate && (
        <div className="fluency-section">
          <div className="fluency-fields">
            <label>
              <span>{t("reading:texts.gate.lockScope")}</span>
              <select
                value={readingGate.lockScope}
                onChange={(e) => setReadingGateField("lockScope", e.target.value)}
              >
                <option value="quiz_and_thinking">
                  {t("reading:texts.gate.scopeBoth")}
                </option>
                <option value="quiz">
                  {t("reading:texts.gate.scopeQuiz")}
                </option>
              </select>
            </label>
            <label>
              <span>{t("reading:texts.gate.minSeconds")}</span>
              <input
                type="number"
                min="0"
                max="1800"
                value={readingGate.minReadSeconds}
                placeholder={t("reading:texts.gate.auto")}
                onChange={(e) => setReadingGateField("minReadSeconds", e.target.value)}
              />
              <small>{t("reading:texts.gate.autoHint")}</small>
            </label>
          </div>
        </div>
      )}

      <div className={`fluency-toggle-row${fluencyAvailable ? "" : " is-disabled"}`}>
        <div>
          <strong>{t("reading:texts.fluency.toggleTitle")}</strong>
          <p>
            {fluencyAvailable
              ? t("reading:texts.fluency.toggleHint")
              : t("reading:texts.fluency.englishOnly")}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(fluency)}
          className={`reading-switch${fluency ? " is-on" : ""}`}
          onClick={() => (fluency ? disableFluency() : enableFluency())}
          disabled={!fluencyAvailable}
        >
          <span>{fluency
            ? t("reading:texts.fluency.on")
            : t("reading:texts.fluency.off")}</span>
          <span className="reading-switch-track" aria-hidden="true">
            <span className="reading-switch-thumb" />
          </span>
        </button>
      </div>

      {fluency && (
        <div className="fluency-section">
          <div className="fluency-section-heading">
            <span>{t("reading:texts.fluency.partsHeading")}</span>
            <span className="reading-sub">
              {t("reading:texts.fluency.partsSelected", { n: fluency.parts.length })}
            </span>
          </div>
          {coverageLoading ? (
            <p className="fluency-dialog-note">{t("reading:texts.fluency.coverageLoading")}</p>
          ) : coverageError ? (
            <p className="fluency-dialog-note is-error">{coverageError}</p>
          ) : coverageParts.length === 0 ? (
            <p className="fluency-dialog-note">{t("reading:texts.fluency.noParts")}</p>
          ) : (
            <ul className="fluency-part-list">
              {coverageParts.map((part, index) => (
                <li key={part.key} className={part.isList ? "is-list" : undefined}>
                  <label>
                    <input
                      type="checkbox"
                      checked={fluency.parts.includes(part.key)}
                      onChange={() => toggleFluencyPart(part.key)}
                    />
                    <span className="fluency-part-title">
                      {part.title || t("reading:texts.fluency.partFallback", { n: index + 1 })}
                    </span>
                    <span className="fluency-part-words">
                      {part.wordCountMin === part.wordCountMax
                        ? t("reading:texts.fluency.partWords", { words: part.wordCountMax })
                        : t("reading:texts.fluency.partWordsRange", {
                          min: part.wordCountMin,
                          max: part.wordCountMax,
                        })}
                    </span>
                  </label>
                  {part.isList && (
                    <p className="fluency-part-note">{t("reading:texts.fluency.listPartNote")}</p>
                  )}
                  {part.wordCountMax > 250 && (
                    <p className="fluency-part-note is-warning">
                      {t("reading:texts.fluency.longPartNote")}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className="fluency-fields">
            <label>
              <span>{t("reading:texts.fluency.minReadings")}</span>
              <input
                type="number"
                min="1"
                max="10"
                value={fluency.minReadings}
                onChange={(e) => setFluencyField("minReadings", e.target.value)}
              />
            </label>
            <label>
              <span>{t("reading:texts.fluency.maxReadings")}</span>
              <input
                type="number"
                min="1"
                max="20"
                value={fluency.maxReadingsPerPart}
                onChange={(e) => setFluencyField("maxReadingsPerPart", e.target.value)}
              />
            </label>
            <label>
              <span>{t("reading:texts.fluency.targetAccuracy")}</span>
              <input
                type="number"
                min="0"
                max="100"
                value={fluency.targetAccuracy}
                onChange={(e) => setFluencyField("targetAccuracy", e.target.value)}
              />
            </label>
            <label>
              <span>{t("reading:texts.fluency.targetPace")}</span>
              <input
                type="number"
                min="0"
                max="400"
                value={fluency.targetWpm}
                placeholder={t("reading:texts.fluency.optional")}
                onChange={(e) => setFluencyField("targetWpm", e.target.value)}
              />
            </label>
          </div>

          <label className="fluency-check">
            <input
              type="checkbox"
              checked={fluency.showPace}
              onChange={(e) => setFluencyField("showPace", e.target.checked)}
            />
            {t("reading:texts.fluency.showPace")}
          </label>
          <label className="fluency-check">
            <input
              type="checkbox"
              checked={fluency.requireListenFirst}
              onChange={(e) => setFluencyField("requireListenFirst", e.target.checked)}
            />
            {t("reading:texts.fluency.requireListenFirst")}
          </label>

          <div className="fluency-audio">
            <div className="fluency-audio-head">
                                    <strong>{t("reading:texts.fluency.modelVoice")}</strong>
            </div>
            {coverageLoading ? (
              <p className="fluency-dialog-note">{t("reading:texts.fluency.coverageLoading")}</p>
            ) : coverageError ? (
              <p className="fluency-dialog-note is-error">{coverageError}</p>
            ) : coverage?.available === false ? (
              <p className="fluency-dialog-note">{t("reading:texts.fluency.audioDisabled")}</p>
            ) : selectedCoverage.blocks === 0 ? (
              <p className="fluency-dialog-note">{t("reading:texts.fluency.choosePartsForAudio")}</p>
            ) : selectedCoverage.missing === 0 ? (
              <p className="fluency-dialog-note">
                {t("reading:texts.fluency.audioReady", { total: selectedCoverage.blocks })}
              </p>
            ) : (
              <p className="fluency-dialog-note">
                {t("reading:texts.fluency.audioMissing", {
                  missing: selectedCoverage.missing,
                  total: selectedCoverage.blocks,
                  cents: formatCents(selectedCoverage.cents),
                })}
              </p>
            )}
            {selectedCoverage.ready.length > 0 && (
              <ModelAudioPreview
                textId={text._id}
                parts={selectedCoverage.ready}
              />
            )}
            {coverage?.available !== false && selectedCoverage.missing > 0 && (
              <button
                type="button"
                className="rw-btn"
                onClick={generateSelectedAudio}
                disabled={generatingAudio}
              >
                                        {generatingAudio
                  ? t("reading:texts.fluency.generating")
                  : t("reading:texts.fluency.generate")}
              </button>
            )}
            {generatingAudio && audioProgress && (
              <div className="fluency-audio-progress">
                <progress
                  className="fluency-audio-bar"
                  max={audioProgress.total || 1}
                  value={audioProgress.done}
                  aria-label={t("reading:texts.fluency.audioProgress", {
                    done: audioProgress.done,
                    total: audioProgress.total,
                  })}
                />
                <span>
                  {t("reading:texts.fluency.audioProgress", {
                    done: audioProgress.done,
                    total: audioProgress.total,
                  })}
                </span>
                <button
                  type="button"
                  className="rw-btn"
                  onClick={cancelAudioGeneration}
                >
                  {t("reading:common.cancel")}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="modal-actions">
        <button
          type="button"
          className="rw-btn"
          onClick={onCancel}
        >
          {t("reading:common.cancel")}
        </button>
        <button
          type="submit"
          className="rw-btn is-primary"
          disabled={assignSubmitting || generatingAudio}
        >
          {assignSubmitting ? t("reading:common.creating") : t("reading:texts.createAssignment")}
        </button>
      </div>
    </form>
    </section>
  );
}
