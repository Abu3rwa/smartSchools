import React from "react";
import "./LiveConsole.css";

const Switch = ({ label, help, checked, disabled, onChange }) => (
  <div className="live-setting-row">
    <div>
      <div className="live-setting-label">{label}</div>
      <div className="live-setting-help">{help}</div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`live-setting-switch${checked ? " on" : ""}`}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  </div>
);

/** Live lesson settings, saved on this device for every lesson and changeable mid-lesson. */
export default function LiveConsoleSettings({ settings, busy, onChange }) {
  return (
    <section className="live-control-card" aria-label="Live lesson settings">
      <h2>Live lesson settings</h2>
      <p>Saved for your live lessons on this device. You can change them during a lesson.</p>
      <Switch
        label="Show student names on the live panel"
        help="Turn off before projecting your screen. Counts still show."
        checked={settings.showNames}
        onChange={(value) => onChange({ showNames: value })}
      />
      <Switch
        label="Students can change their answer"
        help="Until you release the answers. Releasing closes the question for good."
        checked={settings.allowAnswerChange}
        disabled={busy}
        onChange={(value) => onChange({ allowAnswerChange: value })}
      />
    </section>
  );
}
