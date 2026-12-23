import { useTranslation } from "react-i18next";
import PeriodSelect from "../../../../components/common/PeriodSelect";
import useAdminStandardsSummary from "./hooks/useAdminStandardsSummary";
import { hasAnyClasses, metPercentText, rowStatus } from "./utils/adminSummaryPresentation";

const StatusBadge = ({ row }) => {
  const { t } = useTranslation("curriculumLoop");
  const status = rowStatus(row);
  return (
    <span className={`admin-ae-summary-badge ${status.tone}`}>
      {t(status.labelKey)}
    </span>
  );
};

const SummaryRow = ({ classRow, row, showClass }) => {
  const { t } = useTranslation("curriculumLoop");
  return (
    <tr>
      <td>{showClass ? classRow.className : ""}</td>
      <td>{row.subjectName}</td>
      <td>{row.currentUnitTitle || t("adminSummary.noCurrentUnit")}</td>
      <td>{row.unavailable ? "—" : row.evidencedStandards}</td>
      <td>{row.hasEvidence ? metPercentText(row) : "—"}</td>
      <td>{row.openReteach}</td>
      <td>{row.openSupport}</td>
      <td><StatusBadge row={row} /></td>
    </tr>
  );
};

const AdminStandardsSummary = () => {
  const { t } = useTranslation("curriculumLoop");
  const { loading, error, summary, period, setPeriod, refresh } = useAdminStandardsSummary();

  if (loading && !summary) {
    return <div className="admin-ae-loading">{t("adminSummary.loading")}</div>;
  }

  if (error && !summary) {
    return (
      <div className="admin-ae-panel">
        <div className="admin-ae-error">{t("adminSummary.loadFailed")}</div>
        <div style={{ display: "flex", justifyContent: "center", marginTop: "0.75rem" }}>
          <button type="button" className="admin-ae-btn" onClick={refresh}>
            {t("adminSummary.retry")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <section className="admin-ae-panel admin-ae-summary">
      <div className="admin-ae-summary-head">
        <div>
          <h2>{t("adminSummary.title")}</h2>
          {summary?.academicYear && (
            <p className="admin-ae-summary-year">{summary.academicYear}</p>
          )}
        </div>
        <div className="admin-ae-summary-tools">
          <PeriodSelect className="admin-ae-period" value={period} onChange={setPeriod} disabled={loading} />
          <button type="button" className="admin-ae-btn" onClick={refresh} disabled={loading}>
            {loading ? t("adminSummary.refreshing") : t("adminSummary.refresh")}
          </button>
        </div>
      </div>

      {error && <div className="admin-ae-error">{t("adminSummary.loadFailed")}</div>}

      {!hasAnyClasses(summary) ? (
        <div className="admin-ae-empty">{t("adminSummary.empty")}</div>
      ) : (
        <>
          <div className="admin-ae-summary-strip">
            <span>{t("adminSummary.totals.classes", { value: summary.totals.classes })}</span>
            <span>{t("adminSummary.totals.classSubjects", { value: summary.totals.classSubjects })}</span>
            <span>{t("adminSummary.totals.withEvidence", { value: summary.totals.withEvidence })}</span>
            <span>{t("adminSummary.totals.withoutEvidence", { value: summary.totals.withoutEvidence })}</span>
            <span>{t("adminSummary.totals.classesWithoutEvidence", { value: summary.totals.classesWithoutEvidence })}</span>
          </div>

          <div style={{ overflowX: "auto" }}>
            <table className="admin-ae-table admin-ae-summary-table">
              <thead>
                <tr>
                  <th>{t("adminSummary.columns.class")}</th>
                  <th>{t("adminSummary.columns.subject")}</th>
                  <th>{t("adminSummary.columns.currentUnit")}</th>
                  <th>{t("adminSummary.columns.standards")}</th>
                  <th>{t("adminSummary.columns.metPercent")}</th>
                  <th>{t("adminSummary.columns.openReteach")}</th>
                  <th>{t("adminSummary.columns.openSupport")}</th>
                  <th>{t("adminSummary.columns.status")}</th>
                </tr>
              </thead>
              <tbody>
                {summary.classes.map((classRow) => (
                  classRow.subjects.length === 0 ? (
                    <tr key={classRow.classId}>
                      <td>{classRow.className}</td>
                      <td>—</td>
                      <td>{t("adminSummary.noCurrentUnit")}</td>
                      <td>0</td>
                      <td>—</td>
                      <td>0</td>
                      <td>0</td>
                      <td><StatusBadge row={{ hasEvidence: false }} /></td>
                    </tr>
                  ) : (
                    classRow.subjects.map((row, index) => (
                      <SummaryRow
                        key={`${classRow.classId}:${row.subjectId}`}
                        classRow={classRow}
                        row={row}
                        showClass={index === 0}
                      />
                    ))
                  )
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
};

export default AdminStandardsSummary;
