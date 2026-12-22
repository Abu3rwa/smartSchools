import { useSettingsForm } from "./settingsFormContext";

const NAME_KEYS = {
  report: "unitResults.reportedLevels",
  teaching: "unitResults.teaching.status",
};

const inOrder = (bands) => bands.every((band) => (
  Number.isFinite(band.from) && Number.isFinite(band.to) && band.to >= band.from && band.to <= 100
));

/** Read-only picture of the cut-offs. The list below it carries the meaning. */
const BandBar = ({ bands, kind }) => {
  const { t } = useSettingsForm();
  if (!inOrder(bands)) return null;

  const rangeText = ({ from, to }) => {
    if (from === 0) return t("settings.bands.below", { to });
    if (to === 100) return t("settings.bands.from", { from });
    return t("settings.bands.between", { from, to });
  };

  return (
    <div className="ae-set-bands">
      <div className="ae-set-bands-bar" aria-hidden="true">
        {bands.map((band) => (
          <span key={band.key} className={`is-${band.tone}`} style={{ flexGrow: band.to - band.from }} />
        ))}
      </div>
      <ul>
        {bands.map((band) => (
          <li key={band.key}>
            <span className={`ae-set-swatch is-${band.tone}`} aria-hidden="true" />
            <strong>{t(`${NAME_KEYS[kind]}.${band.key}`)}</strong>
            <span>{rangeText(band)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default BandBar;
