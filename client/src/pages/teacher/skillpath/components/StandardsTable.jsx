import { Fragment, useState } from "react";
import StandardQuestions from "./StandardQuestions";

const Chevron = ({ open }) => (
  <svg className={`spt-chevron${open ? " is-open" : ""}`} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
);

const StandardsTable = ({ home, scope, onChanged, t, i18n }) => {
  const [open, setOpen] = useState("");
  const [showEmpty, setShowEmpty] = useState(false);
  const { standards, studentCount, enoughQuestions } = home;
  const filled = standards.filter((standard) => standard.questions > 0 || standard.answered > 0);
  const empty = standards.length - filled.length;
  const rows = showEmpty || filled.length === 0 ? standards : filled;

  return (
    <section aria-labelledby="spt-standards">
      <div className="spt-head">
        <h2 id="spt-standards">{t("teach.standards")}</h2>
        <p className="spt-muted">{t("teach.week", { count: studentCount })}</p>
      </div>
      {standards.length === 0 ? (
        <div className="spt-card"><p className="spt-strong">{t("teach.noStandards")}</p><p className="spt-muted">{t("teach.noStandardsHelp")}</p></div>
      ) : (
        <div className="spt-table-wrap" tabIndex={0} role="region" aria-labelledby="spt-standards">
          <table className="spt-table">
            <thead>
              <tr>
                <th scope="col">{t("teach.cols.standard")}</th>
                <th scope="col">{t("teach.cols.questions")}</th>
                <th scope="col">{t("teach.cols.practised")}</th>
                <th scope="col">{t("teach.cols.right")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((standard) => (
                <Fragment key={standard._id}>
                  <tr>
                    <th scope="row">
                      {standard.questions > 0 ? (
                        <button
                          type="button"
                          className="spt-open"
                          aria-expanded={open === standard._id}
                          aria-label={t("teach.showQuestions", { name: standard.name })}
                          onClick={() => setOpen(open === standard._id ? "" : standard._id)}
                        >
                          <Chevron open={open === standard._id} />
                          <span dir="auto">{standard.name}</span>
                        </button>
                      ) : <span className="spt-indent" dir="auto">{standard.name}</span>}
                      <div className="spt-code" dir="ltr">{standard.code}</div>
                    </th>
                    <td>
                      {standard.questions}
                      {standard.questions < enoughQuestions ? <div className="spt-need">{t("teach.addMore")}</div> : null}
                    </td>
                    <td>{t("teach.of", { part: standard.studentsPractised, whole: studentCount })}</td>
                    <td>
                      {standard.rightFirstTime === null ? <span className="spt-muted">{t("teach.tooFew")}</span> : (
                        <div className="spt-figure">
                          <span className="spt-bar" aria-hidden="true"><span style={{ inlineSize: `${standard.rightFirstTime}%` }} /></span>
                          <strong>{standard.rightFirstTime}%</strong>
                        </div>
                      )}
                    </td>
                  </tr>
                  {open === standard._id ? (
                    <tr className="spt-detail">
                      <td colSpan={4}>
                        <StandardQuestions scope={scope} standardId={standard._id} standards={standards} onChanged={onChanged} t={t} i18n={i18n} />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {filled.length > 0 && empty > 0 ? (
        <button type="button" className="spt-text-button" onClick={() => setShowEmpty(!showEmpty)}>
          {showEmpty ? t("teach.hideStandards") : t("teach.showEmpty", { count: empty })}
        </button>
      ) : null}
    </section>
  );
};

export default StandardsTable;
