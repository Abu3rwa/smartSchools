import { useState } from "react";
import { useSettingsForm } from "./settingsFormContext";

const SHORT_LIST = 3;

const ChangeHistory = ({ entries }) => {
  const { t } = useSettingsForm();
  const [showAll, setShowAll] = useState(false);
  if (entries.length === 0) return <p className="ae-set-help">{t("settings.history.empty")}</p>;
  return (
    <>
      <ol className="ae-set-history">
        {(showAll ? entries : entries.slice(0, SHORT_LIST)).map((entry) => (
          <li key={entry.key}>
            <p className="ae-set-history-when">{entry.when}</p>
            <ul>
              {entry.changes.map((change) => (
                <li key={change.key}><strong>{change.label}:</strong> {change.text}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {entries.length > SHORT_LIST && (
        <button type="button" className="ae-set-link" aria-expanded={showAll} onClick={() => setShowAll((open) => !open)}>
          {showAll ? t("settings.history.showLess") : t("settings.history.showAll", { count: entries.length })}
        </button>
      )}
    </>
  );
};

export default ChangeHistory;
