import { useState } from "react";

/** How points work. The numbers come from the server, which uses them to score. */
const PointRules = ({ rules, t }) => {
  const [open, setOpen] = useState(false);
  return (
    <section className="lb-rules">
      <button type="button" className="lb-rules__open" aria-expanded={open} aria-controls="lb-rules" onClick={() => setOpen((value) => !value)}>
        {t("race.rulesTitle")}
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 6l5 6 5-6" />
        </svg>
      </button>
      <div id="lb-rules" hidden={!open}>
        <div>
          <h3>{t("race.rulesAnswer")}</h3>
          <p>{t("race.rulesFirst", { points: rules.firstTime })}</p>
          <p>{t("race.rulesAgain", { points: rules.again })}</p>
          <p>{t("race.rulesNotRight", { points: rules.notRight })}</p>
        </div>
        <div>
          <h3>{t("race.rulesSubjects")}</h3>
          <p>{t("race.rulesLimit", { points: rules.dailyLimit })}</p>
        </div>
        <div>
          <h3>{t("race.rulesTime")}</h3>
          <p>{t("race.rulesTie", { answers: rules.tieAnswers })}</p>
          <p>{t("race.rulesNames")}</p>
        </div>
      </div>
    </section>
  );
};

export default PointRules;
