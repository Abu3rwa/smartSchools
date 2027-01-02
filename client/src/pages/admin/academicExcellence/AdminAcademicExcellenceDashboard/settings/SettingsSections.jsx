import {
  ASSIGNMENT_TYPES, UNUSED_FIELD_IDS, fieldValue, meetsMismatch, reportBands, teachingBands,
} from "./settingsModel";
import { useSettingsForm } from "./settingsFormContext";
import { ChoiceField, Field, Group, Note, ScopeBadge } from "./controls";
import BandBar from "./BandBar";
import SourcesMatrix from "./SourcesMatrix";
import ChangeHistory from "./ChangeHistory";

const Section = ({ id, status = null, children }) => {
  const { t } = useSettingsForm();
  return (
    <section id={`ae-settings-${id}`} className="ae-set-card" aria-labelledby={`ae-settings-${id}-title`}>
      <header>
        <div className="ae-set-group-head">
          <h2 id={`ae-settings-${id}-title`} tabIndex={-1}>{t(`settings.sections.${id}.title`)}</h2>
          {status}
        </div>
        <p>{t(`settings.sections.${id}.intro`)}</p>
      </header>
      {children}
    </section>
  );
};

const MismatchNote = () => {
  const { settings, errors, t } = useSettingsForm();
  const mismatch = meetsMismatch(settings);
  if (!mismatch || errors.teachingMeets || errors.reportMeets) return null;
  return <Note tone="warn">{t(`settings.mismatch.${mismatch.higher}`, mismatch)}</Note>;
};

/** The section that is open. Unsaved edits live in the form, not in here. */
const SettingsSections = ({ active, history }) => {
  const { settings, errors, t } = useSettingsForm();
  const newScoring = fieldValue(settings, "useNewScoring") === true;
  const overrides = settings.teachingStatus?.overrides?.length || 0;
  const unusedError = UNUSED_FIELD_IDS.some((id) => errors[id]);

  return (
    <>
      {active === "version" && (
        <Section
          id="version"
          status={<span className={`ae-set-badge ${newScoring ? "is-on" : "is-both"}`}>{newScoring ? t("settings.on") : t("settings.off")}</span>}
        >
          <Field id="useNewScoring" />
          <div className="ae-set-see">
            <p>{t("settings.version.seeHeading")}</p>
            <ul>
              {["score", "statuses", "early", "classes"].map((key) => <li key={key}>{t(`settings.version.see.${key}`)}</li>)}
            </ul>
            <p className="ae-set-help">{t("settings.version.reportSame")}</p>
          </div>
        </Section>
      )}

      {active === "counts" && (
        <Section id="counts">
          <Group title={t("settings.counts.typesHeading")} scope="both" help={t("settings.counts.typesHelp")}>
            {ASSIGNMENT_TYPES.map((type) => <ChoiceField key={type} id={`types.${type}`} />)}
            <ChoiceField id="liveLessons" />
            <Field id="readingLessons" />
            <Field id="gradebookMarks" />
            <p className="ae-set-help">{t("settings.counts.testsNote")}</p>
          </Group>
          <Group title={t("settings.counts.periodHeading")} scope="both" help={t("settings.counts.periodHelp")}>
            <Field id="standardsPeriod" />
          </Group>
          <Group title={t("settings.counts.sourcesHeading")} scope="new" help={t("settings.counts.sourcesHelp")}>
            <SourcesMatrix />
          </Group>
          <Group title={t("settings.counts.skillpathHeading")} scope="new" help={t("settings.counts.skillpathHelp")}>
            <Field id="skillpathCounts" />
            <Field id="skillpathWeight" />
          </Group>
        </Section>
      )}

      {active === "teaching" && (
        <Section id="teaching">
          <Group title={t("settings.teaching.currentHeading")} scope="current">
            <p className="ae-set-body">{t("settings.teaching.currentBody")} {t("settings.teaching.currentNone")}</p>
          </Group>
          {!newScoring && <Note>{t("settings.teaching.newOff")}</Note>}
          <Group title={t("settings.teaching.workHeading")} scope="new">
            <Field id="evidenceRule" />
            <Field id="minQuestions" />
            <Field id="minSources" />
            <Field id="absentFromLive" />
          </Group>
          <Group title={t("settings.teaching.marksHeading")} scope="new">
            <Field id="teachingNotYet" />
            <Field id="teachingMeets" />
            <Field id="teachingExceeds" />
            <BandBar kind="teaching" bands={teachingBands(settings)} />
            <MismatchNote />
          </Group>
          <Group title={t("settings.teaching.viewHeading")} scope="new">
            <Field id="scoreDisplay" />
            <Field id="staleWeeks" />
            <Field id="teacherViewDropdown" />
            <Field id="teacherViewDefault" />
            <Field id="coverageMinPercent" />
          </Group>
        </Section>
      )}

      {active === "report" && (
        <Section id="report">
          <Group title={t("settings.report.marksHeading")} scope="both">
            <Field id="levelCount" />
            <Field id="reportDeveloping" />
            <Field id="reportMeets" />
            <BandBar kind="report" bands={reportBands(settings)} />
            {fieldValue(settings, "levelCount") > 3 && <p className="ae-set-help">{t("settings.report.exceedsNote")}</p>}
            <MismatchNote />
          </Group>
          <Group title={t("settings.report.combineHeading")} scope="both" help={t("settings.report.oneIsEnough")}>
            <Field id="aggregation" />
            <Field id="latestWeight" />
            <Field id="consistencyLevelJump" />
          </Group>
        </Section>
      )}

      {active === "support" && (
        <Section id="support" status={<ScopeBadge scope="both" />}>
          <Field id="reassessmentMax" />
          <Field id="reassessmentScoring" />
          <Field id="correctiveRequired" />
          <Field id="wholeClassMinAssessed" />
          <Field id="wholeClassMinStudents" />
        </Section>
      )}

      {active === "advanced" && (
        <Section id="advanced">
          <Group title={t("settings.advanced.scoreHeading")} scope="new">
            <Field id="weightQuestionTypes" />
            <Field id="preChecks" />
          </Group>
          {overrides > 0 && <Note>{t(`settings.advanced.${overrides === 1 ? "overridesOne" : "overridesMany"}`, { count: overrides })}</Note>}
          <details className="ae-set-later" open={unusedError || undefined}>
            <summary>
              <span>{t("settings.advanced.unusedHeading")}</span>
              <ScopeBadge scope="unused" />
              <span className="ae-set-help">{t("settings.advanced.unusedCount", { count: UNUSED_FIELD_IDS.length })}</span>
            </summary>
            <p className="ae-set-help">{t("settings.advanced.unusedIntro")}</p>
            {UNUSED_FIELD_IDS.map((id) => <Field key={id} id={id} />)}
          </details>
        </Section>
      )}

      {active === "history" && (
        <Section id="history">
          <ChangeHistory entries={history} />
        </Section>
      )}
    </>
  );
};

export default SettingsSections;
