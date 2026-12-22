import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ConfirmDialog from "../../../../../components/common/ConfirmDialog";
import { useFeatureNamespaces } from "../../../../../i18n/useFeatureNamespaces";
import {
  FIELDS, SECTION_IDS, buildUpdate, changedFields, historyFieldId, saveEffects, sectionOf, toShown, validateSettings, writePath,
} from "./settingsModel";
import { SettingsFormContext } from "./settingsFormContext";
import { Note } from "./controls";
import SectionNav from "./SectionNav";
import SettingsSections from "./SettingsSections";
import SummaryCard from "./SummaryCard";
import "../../../../../styles/greenPages.css";
import "./settings.css";

const SAVED_MESSAGE_MS = 5000;

const sectionFromHash = () => {
  const id = window.location.hash.replace("#ae-settings-", "");
  return SECTION_IDS.includes(id) ? id : SECTION_IDS[0];
};

/**
 * The settings form. `saved` is what the server holds; edits live in `draft`
 * until they are saved or discarded.
 */
const AcademicExcellenceSettings = ({ saved, readOnly, userId, onSave, onDirtyChange }) => {
  const { t, i18n } = useFeatureNamespaces("curriculumLoop");
  const language = i18n.language;
  // A shared link such as #ae-settings-report opens at that section.
  const [section, setSection] = useState(sectionFromHash);
  const [draft, setDraft] = useState(null);
  const [saveState, setSaveState] = useState("idle");
  const [dialog, setDialog] = useState(null);
  const statusRef = useRef(null);
  const mainRef = useRef(null);
  // What to focus once the section it lives in is on screen.
  const focusNext = useRef(null);

  const settings = draft ?? saved;
  const changes = useMemo(() => changedFields(saved, settings), [saved, settings]);
  const errors = useMemo(() => validateSettings(settings), [settings]);
  const errorIds = Object.keys(errors);
  const effects = saveEffects(changes);
  const dirty = changes.length > 0;
  const saving = saveState === "saving";

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  useEffect(() => {
    const focus = focusNext.current;
    if (!focus) return;
    focusNext.current = null;
    if (mainRef.current.getBoundingClientRect().top < 0) mainRef.current.scrollIntoView({ block: "start" });
    focus();
  });

  useEffect(() => {
    if (saveState !== "saved") return undefined;
    const timer = setTimeout(() => setSaveState("idle"), SAVED_MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [saveState]);

  const setField = useCallback((id, value) => {
    setDraft((current) => writePath(current ?? saved, FIELDS[id].path, value));
    setSaveState("idle");
  }, [saved]);

  const goToSection = useCallback((id, { keepFocus = false } = {}) => {
    window.history.replaceState(window.history.state, "", `#ae-settings-${id}`);
    focusNext.current = () => {
      if (!keepFocus) document.getElementById(`ae-settings-${id}-title`)?.focus({ preventScroll: true });
    };
    setSection(id);
  }, []);

  const fieldLabel = useCallback((id) => {
    const field = FIELDS[id];
    if (field.type) return t(`settings.types.${field.type}`);
    if (field.source) return `${t(`settings.fields.${field.labelId}`)}: ${t(`settings.sources.${field.source}`)}`;
    return t(`settings.fields.${id}`);
  }, [t]);

  // Outside its section a label must say which Meets mark it is.
  const fullLabel = (id) => t(`settings.fullFields.${id}`, { defaultValue: fieldLabel(id) });

  const formatValue = (id, value) => {
    if (value === null || value === undefined || value === "") return "—";
    const field = FIELDS[id];
    if (field?.kind === "choice") {
      // Older history entries hold on/off for the kinds of work.
      const option = typeof value === "boolean" ? (value ? "year_level" : "teaching_only") : value;
      return t(`settings.options.${field.optionsId || id}.${option}`, { defaultValue: String(value) });
    }
    if (typeof value === "boolean") return value ? t("settings.on") : t("settings.off");
    if (!field?.unit) return String(value);
    return field.unit === "percent"
      ? `${toShown(field, value)}%`
      : `${value} ${t(`settings.units.${field.unit}`)}`;
  };
  const changeText = (id, from, to) => t("settings.history.change", { from: formatValue(id, from), to: formatValue(id, to) });

  const dateFormat = new Intl.DateTimeFormat(`${language}-u-nu-latn-ca-gregory`, { dateStyle: "medium" });
  const history = [...(saved.assessmentPolicyHistory || [])].reverse().map((entry, index) => ({
    key: `${entry.at || "entry"}-${index}`,
    when: [
      entry.at ? dateFormat.format(new Date(entry.at)) : "—",
      // Only the person's id is stored, so the one name we can give is "You".
      userId && String(entry.by) === String(userId) ? t("settings.history.you") : null,
    ].filter(Boolean).join(" · "),
    changes: entry.changes.map((change) => {
      const id = historyFieldId(change.path);
      const isOverride = change.path === "teachingStatus.overrides";
      return {
        key: change.path,
        label: id ? fullLabel(id) : t(`settings.history.${isOverride ? "overrides" : "older"}`),
        text: isOverride ? t("settings.history.updated") : changeText(id, change.from, change.to),
      };
    }),
  }));

  const showFirstError = () => {
    const [id] = errorIds;
    goToSection(sectionOf(id));
    focusNext.current = () => {
      const row = document.querySelector(`[data-field="${id}"]`);
      row?.scrollIntoView({ block: "center" });
      row?.querySelector("input")?.focus({ preventScroll: true });
    };
  };

  const save = async () => {
    setDialog(null);
    setSaveState("saving");
    try {
      await onSave(buildUpdate(changes));
      setDraft(null);
      setSaveState("saved");
      statusRef.current?.focus({ preventScroll: true });
    } catch (error) {
      setSaveState(error?.response?.status === 403 ? "denied" : "failed");
    }
  };

  const requestSave = () => {
    if (errorIds.length > 0) showFirstError();
    else if (effects.length > 0) setDialog("confirm");
    else save();
  };

  const discard = () => {
    setDraft(null);
    setSaveState("idle");
    setDialog(null);
  };

  const failed = saveState === "failed" || saveState === "denied";
  let message = "";
  if (saving || failed || saveState === "saved") message = t(`settings.save.${saveState}`);
  else if (dirty) message = t(`settings.save.${changes.length === 1 ? "countOne" : "countMany"}`, { count: changes.length });

  const reviewing = dialog === "review" || dialog === "confirm";

  const form = {
    settings, errors, readOnly: readOnly || saving, language, t, setField, fieldLabel, goToSection,
  };

  return (
    <SettingsFormContext.Provider value={form}>
      <div className="ae-set">
        <SectionNav
          active={section}
          editedSections={new Set(changes.map((change) => sectionOf(change.id)))}
          errorSections={new Set(errorIds.map(sectionOf))}
        />
        <div className="ae-set-main" ref={mainRef}>
          {readOnly && <Note>{t("settings.readOnly")}</Note>}
          {section === "overview" && <SummaryCard dirty={dirty} lastChange={history[0]} />}
          <SettingsSections active={section} history={history} />

          <div
            className={`ae-set-savebar${dirty || message ? "" : " is-empty"}${failed ? " is-failed" : ""}${saveState === "saved" ? " is-saved" : ""}`}
            role="region"
            aria-label={t("settings.save.region")}
          >
            <div className="ae-set-savebar-text">
              <p ref={statusRef} tabIndex={-1} role="status">{message}</p>
              {dirty && !saving && errorIds.length > 0 && (
                <p className="ae-set-error">
                  {t(`settings.save.${errorIds.length === 1 ? "fixOne" : "fixMany"}`, { count: errorIds.length })}{" "}
                  <button type="button" className="ae-set-link" onClick={showFirstError}>{t("settings.save.show")}</button>
                </p>
              )}
            </div>
            {dirty && (
              <div className="ae-set-savebar-actions">
                <button type="button" className="ae-set-button" disabled={saving} onClick={() => setDialog("discard")}>{t("settings.save.discard")}</button>
                <button type="button" className="ae-set-button" disabled={saving} onClick={() => setDialog("review")}>{t("settings.save.review")}</button>
                <button type="button" className="ae-set-button is-primary" disabled={saving} onClick={requestSave}>
                  {failed ? t("settings.save.retry") : t("settings.save.save")}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="ae-set-dialog">
        <ConfirmDialog
          open={reviewing}
          title={dialog === "confirm" ? t("settings.review.confirmTitle") : t("settings.review.title")}
          confirmLabel={t("settings.review.confirm")}
          cancelLabel={t("settings.review.back")}
          closeLabel={t("settings.review.close")}
          confirmDisabled={errorIds.length > 0}
          onConfirm={save}
          onCancel={() => setDialog(null)}
        >
          {effects.map((effect) => <Note key={effect} tone="warn">{t(`settings.review.effects.${effect}`)}</Note>)}
          <ul className="ae-set-review">
            {changes.map(({ id, from, to }) => (
              <li key={id}><strong>{fullLabel(id)}</strong><span>{changeText(id, from, to)}</span></li>
            ))}
          </ul>
        </ConfirmDialog>
        <ConfirmDialog
          open={dialog === "discard"}
          title={t("settings.discard.title")}
          message={t("settings.discard.body")}
          confirmLabel={t("settings.discard.confirm")}
          cancelLabel={t("settings.discard.back")}
          closeLabel={t("settings.review.close")}
          onConfirm={discard}
          onCancel={() => setDialog(null)}
        />
      </div>
    </SettingsFormContext.Provider>
  );
};

export default AcademicExcellenceSettings;
