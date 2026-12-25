import { useId } from "react";
import { FIELDS, disabledReason, fieldValue, toShown, toStored } from "./settingsModel";
import { useSettingsForm } from "./settingsFormContext";

export const ScopeBadge = ({ scope }) => {
  const { t } = useSettingsForm();
  return (
    <span className={`ae-set-badge is-${scope}`} title={t(`settings.badgeHelp.${scope}`)}>
      {t(`settings.badges.${scope}`)}
    </span>
  );
};

export const Note = ({ tone = "info", children }) => (
  <p className={`ae-set-note is-${tone}`}>{children}</p>
);

export const Group = ({ title, scope, help = null, children }) => (
  <div className="ae-set-group">
    <div className="ae-set-group-head">
      <h3>{title}</h3>
      {scope && <ScopeBadge scope={scope} />}
    </div>
    {help && <p className="ae-set-help">{help}</p>}
    {children}
  </div>
);

export const Switch = ({ id, on, label, describedBy, disabled, onChange }) => {
  const { t } = useSettingsForm();
  return (
    <button
      type="button"
      id={id}
      role="switch"
      aria-checked={on}
      aria-label={label}
      aria-describedby={describedBy}
      className="ae-set-switch"
      disabled={disabled}
      onClick={() => onChange(!on)}
    >
      <span className="ae-set-switch-track" aria-hidden="true" />
      <span className="ae-set-switch-text" aria-hidden="true">{on ? t("settings.on") : t("settings.off")}</span>
    </button>
  );
};

export const NumberInput = ({ id, controlId, label, describedBy, disabled }) => {
  const { settings, errors, setField } = useSettingsForm();
  const field = FIELDS[id];
  return (
    <input
      id={controlId}
      type="number"
      inputMode={field.integer ? "numeric" : "decimal"}
      min={field.min}
      max={field.max}
      step={field.step}
      value={toShown(field, fieldValue(settings, id)) ?? ""}
      aria-label={label}
      aria-invalid={Boolean(errors[id])}
      aria-describedby={describedBy}
      className="ae-set-input"
      disabled={disabled}
      onChange={(event) => {
        const { value } = event.target;
        setField(id, value === "" ? "" : toStored(field, Number(value)));
      }}
    />
  );
};

export const FieldError = ({ id, errorId }) => {
  const { errors, t } = useSettingsForm();
  const error = errors[id];
  return (
    <span id={errorId} role="alert" className="ae-set-error">
      {error ? t(`settings.errors.${error.key}`, error.values) : ""}
    </span>
  );
};

const optionLabelKey = (id, option) => `settings.options.${FIELDS[id].optionsId || id}.${option}`;

const SelectInput = ({ id, controlId, describedBy, disabled }) => {
  const { settings, setField, t } = useSettingsForm();
  const { options } = FIELDS[id];
  return (
    <select
      id={controlId}
      className="ae-set-input ae-set-select"
      value={String(fieldValue(settings, id))}
      aria-describedby={describedBy}
      disabled={disabled}
      onChange={(event) => setField(id, options.find((option) => String(option) === event.target.value))}
    >
      {options.map((option) => (
        <option key={option} value={String(option)}>{t(optionLabelKey(id, option))}</option>
      ))}
    </select>
  );
};

/** One setting: its label and helper text beside its control. */
export const Field = ({ id, badge = null }) => {
  const { settings, errors, fieldLabel, readOnly, setField, t } = useSettingsForm();
  const uid = useId();
  const field = FIELDS[id];
  const reason = disabledReason(settings, id);
  // A wrong number stays editable, or it could never be put right.
  const disabled = readOnly || (Boolean(reason) && !errors[id]);
  const hint = reason ? t(`settings.disabled.${reason}`) : t(`settings.hints.${id}`, { defaultValue: "" });
  const hintId = `${uid}-hint`;
  const errorId = `${uid}-error`;
  const describedBy = [hint && hintId, field.kind === "number" && errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={`ae-set-field${reason ? " is-disabled" : ""}`} data-field={id}>
      <div className="ae-set-field-text">
        <label htmlFor={uid}>{fieldLabel(id)}</label>
        {badge && <ScopeBadge scope={badge} />}
        {hint && <span id={hintId} className="ae-set-help">{hint}</span>}
      </div>
      <div className="ae-set-field-control">
        {field.kind === "toggle" && (
          <Switch id={uid} on={fieldValue(settings, id) === true} describedBy={describedBy} disabled={disabled} onChange={(on) => setField(id, on)} label={fieldLabel(id)} />
        )}
        {field.kind === "choice" && <SelectInput id={id} controlId={uid} describedBy={describedBy} disabled={disabled} />}
        {field.kind === "number" && (
          <>
            <span className="ae-set-number">
              <NumberInput id={id} controlId={uid} describedBy={describedBy} disabled={disabled} />
              {field.unit && <span className="ae-set-unit">{t(`settings.units.${field.unit}`)}</span>}
            </span>
            <span className="ae-set-range">{t("settings.range", { min: field.min, max: field.max })}</span>
            <FieldError id={id} errorId={errorId} />
          </>
        )}
      </div>
    </div>
  );
};

/** A setting with a few short answers, all visible at once. */
export const ChoiceField = ({ id }) => {
  const { settings, fieldLabel, readOnly, setField, t } = useSettingsForm();
  const name = useId();
  const hint = t(`settings.hints.${id}`, { defaultValue: "" });
  const current = fieldValue(settings, id);
  return (
    <div className="ae-set-choice" data-field={id} role="radiogroup" aria-labelledby={`${name}-label`} aria-describedby={hint ? `${name}-hint` : undefined}>
      <div className="ae-set-field-text">
        <span id={`${name}-label`} className="ae-set-choice-label">{fieldLabel(id)}</span>
        {hint && <span id={`${name}-hint`} className="ae-set-help">{hint}</span>}
      </div>
      <div className="ae-set-choice-options">
        {FIELDS[id].options.map((option) => (
          <label key={option} className={current === option ? "is-selected" : ""}>
            <input type="radio" name={name} value={option} checked={current === option} disabled={readOnly} onChange={() => setField(id, option)} />
            <span>{t(optionLabelKey(id, option))}</span>
          </label>
        ))}
      </div>
    </div>
  );
};
