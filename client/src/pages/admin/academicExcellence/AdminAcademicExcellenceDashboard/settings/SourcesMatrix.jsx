import { useId, useState } from "react";
import { SOURCE_KEYS, disabledReason, fieldValue, sourceNote } from "./settingsModel";
import { useSettingsForm } from "./settingsFormContext";
import { FieldError, NumberInput, ScopeBadge, Switch } from "./controls";

const SourcesMatrix = () => {
  const { settings, errors, fieldLabel, readOnly, setField, t } = useSettingsForm();
  const uid = useId();
  const [showMore, setShowMore] = useState(false);
  const weightHasError = SOURCE_KEYS.some((source) => errors[`sourceWeights.${source}`]);
  const more = showMore || weightHasError;

  const sourceSwitch = (id, describedBy) => (
    <Switch on={fieldValue(settings, id) === true} label={fieldLabel(id)} describedBy={describedBy} disabled={readOnly} onChange={(on) => setField(id, on)} />
  );

  return (
    <>
      <table className={`ae-set-matrix${more ? " has-more" : ""}`}>
        <thead>
          <tr>
            <th scope="col">{t("settings.counts.columns.source")}</th>
            <th scope="col">{t("settings.fields.sources")}</th>
            {more && <th scope="col">{t("settings.fields.sourceWeights")} <small>{t("settings.range", { min: 0, max: 5 })}</small></th>}
            {more && <th scope="col">{t("settings.fields.reportSources")} <ScopeBadge scope="unused" /></th>}
          </tr>
        </thead>
        <tbody>
          {SOURCE_KEYS.map((source) => {
            const note = sourceNote(settings, source);
            const noteId = `${uid}-${source}-note`;
            const weightId = `sourceWeights.${source}`;
            const weightOff = disabledReason(settings, weightId);
            return (
              <tr key={source}>
                <th scope="row">
                  {t(`settings.sources.${source}`)}
                  {note && <span id={noteId} className="ae-set-help">{t(`settings.counts.notes.${note}`)}</span>}
                </th>
                <td data-label={t("settings.fields.sources")} data-field={`sources.${source}`}>
                  {sourceSwitch(`sources.${source}`, note ? noteId : undefined)}
                </td>
                {more && (
                  <td data-label={t("settings.fields.sourceWeights")} data-field={weightId}>
                    <span className="ae-set-matrix-weight" title={weightOff ? t(`settings.disabled.${weightOff}`) : undefined}>
                      <NumberInput
                        id={weightId}
                        label={fieldLabel(weightId)}
                        describedBy={`${uid}-${source}-error`}
                        disabled={readOnly || (Boolean(weightOff) && !errors[weightId])}
                      />
                      {weightOff && <span className="ae-set-help">{t(`settings.disabled.${weightOff}`)}</span>}
                      <FieldError id={weightId} errorId={`${uid}-${source}-error`} />
                    </span>
                  </td>
                )}
                {more && (
                  <td data-label={t("settings.fields.reportSources")} data-field={`reportSources.${source}`}>
                    {sourceSwitch(`reportSources.${source}`)}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      <button type="button" className="ae-set-link" aria-expanded={more} disabled={weightHasError} onClick={() => setShowMore((open) => !open)}>
        {more ? t("settings.counts.less") : t("settings.counts.more")}
      </button>
    </>
  );
};

export default SourcesMatrix;
