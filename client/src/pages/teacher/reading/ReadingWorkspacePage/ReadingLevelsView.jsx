import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import toast from "react-hot-toast";
import readingService from "../../../../services/readingService.js";

const LEVELS = Array.from({ length: 12 }, (_, index) => index + 1);
const hasNumber = (value) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));

const emptyDrafts = (students = []) => Object.fromEntries(students.map((student) => [student.id, {
  mode: student.mode || "auto",
  level: hasNumber(student.currentLevel) ? Number(student.currentLevel) : (hasNumber(student.suggestedLevel) ? Number(student.suggestedLevel) : 1),
}]));

export default function ReadingLevelsView({ classId, className }) {
  const { t, i18n } = useTranslation(["reading"]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState(null);
  const [savingId, setSavingId] = useState("");
  const [filterLevel, setFilterLevel] = useState("all");
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [drafts, setDrafts] = useState({});

  const load = useCallback(async () => {
    if (!classId) return;
    setLoading(true);
    setError("");
    try {
      const response = await readingService.getClassReadingLevels(classId);
      const report = response.data?.data || null;
      setData(report);
      setDrafts(emptyDrafts(report?.students || []));
      setFilterLevel("all");
      setSelectedStudentId("");
    } catch (requestError) {
      setError(requestError?.response?.data?.message || t("reading:workspace.levels.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [classId, t]);

  useEffect(() => {
    load();
  }, [load]);

  const distribution = useMemo(() => (data?.distribution || []).map((item) => ({
    key: item.level === null ? "none" : String(item.level),
    level: item.level,
    count: item.count || 0,
    label: item.level === null
      ? t("reading:workspace.noLevelYet")
      : t("reading:workspace.level", { level: item.level }),
  })), [data, t]);

  const shownStudents = useMemo(() => {
    const list = data?.students || [];
    if (filterLevel === "all") return list;
    if (filterLevel === "none") return list.filter((student) => !hasNumber(student.currentLevel));
    const wanted = Number(filterLevel);
    return list.filter((student) => Number(student.currentLevel) === wanted);
  }, [data, filterLevel]);

  const selectedStudent = (data?.students || []).find((student) => student.id === selectedStudentId) || null;
  const historySeries = useMemo(() => (
    (selectedStudent?.history || [])
      .filter((entry) => hasNumber(entry.level))
      .map((entry) => ({
        changedAt: entry.changedAt,
        label: entry.changedAt
          ? new Date(entry.changedAt).toLocaleDateString(i18n.language, { day: "2-digit", month: "short" })
          : "—",
        level: Number(entry.level),
      }))
  ), [selectedStudent, i18n.language]);

  const saveLevel = async (studentId) => {
    const draft = drafts[studentId];
    if (!draft) return;
    setSavingId(studentId);
    try {
      await readingService.updateStudentReadingLevel(studentId, {
        mode: draft.mode,
        ...(draft.mode === "manual" ? { level: Number(draft.level) } : {}),
      });
      await load();
      toast.success(t("reading:workspace.levels.saved"));
    } catch (requestError) {
      toast.error(requestError?.response?.data?.message || t("reading:workspace.levels.saveFailed"));
    } finally {
      setSavingId("");
    }
  };

  if (!classId) {
    return <div className="rw-empty"><p>{t("reading:workspace.levels.pickClass")}</p></div>;
  }
  if (loading) {
    return <div className="rw-skeleton rw-skeleton-block" aria-busy="true" />;
  }
  if (error) {
    return (
      <div className="rw-empty" role="alert">
        <p>{error}</p>
        <button type="button" className="rw-btn" onClick={load}>{t("reading:workspace.tryAgain")}</button>
      </div>
    );
  }

  return (
    <div className="rw-levels">
      <header className="rw-levels-head">
        <div>
          <h2>{t("reading:workspace.levels.title", { className: className || data?.class?.name || "—" })}</h2>
          <p className="rw-muted">
            {t("reading:workspace.levels.rule", {
              count: data?.thresholds?.minResults ?? 3,
              accuracy: data?.thresholds?.minFluencyAccuracy ?? 95,
              answers: data?.thresholds?.minAnswerPercent ?? 80,
            })}
          </p>
        </div>
      </header>

      <section className="rw-levels-card">
        <h3>{t("reading:workspace.levels.distribution")}</h3>
        {distribution.length ? (
          <div className="rw-levels-chart">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={distribution}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar
                  dataKey="count"
                  fill="var(--primary-400)"
                  onClick={(entry) => setFilterLevel(entry?.payload?.key || "all")}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="rw-muted">{t("reading:workspace.levels.noStudents")}</p>
        )}
        <div className="rw-levels-filters">
          <button type="button" className="rw-btn" onClick={() => setFilterLevel("all")}>
            {t("reading:workspace.levels.showAll")}
          </button>
          {filterLevel !== "all" ? (
            <span className="rw-muted">
              {filterLevel === "none"
                ? t("reading:workspace.noLevelYet")
                : t("reading:workspace.level", { level: filterLevel })}
            </span>
          ) : null}
        </div>
      </section>

      <section className="rw-levels-card">
        <h3>{t("reading:workspace.levels.students")}</h3>
        <div className="rw-table-wrap">
          <table className="rw-table">
            <thead>
              <tr>
                <th scope="col">{t("reading:assignments.columns.student")}</th>
                <th scope="col">{t("reading:workspace.levels.current")}</th>
                <th scope="col">{t("reading:workspace.levels.suggested")}</th>
                <th scope="col">{t("reading:workspace.levels.lastAccuracy")}</th>
                <th scope="col">{t("reading:workspace.levels.lastAnswers")}</th>
                <th scope="col">{t("reading:workspace.levels.control")}</th>
              </tr>
            </thead>
            <tbody>
              {shownStudents.map((student) => {
                const draft = drafts[student.id] || { mode: "auto", level: 1 };
                return (
                  <tr key={student.id} onClick={() => setSelectedStudentId(student.id)}>
                    <th scope="row">{student.name}</th>
                    <td>{hasNumber(student.currentLevel)
                      ? t("reading:workspace.level", { level: student.currentLevel })
                      : t("reading:workspace.noLevelYet")}</td>
                    <td>
                      {student.suggestedStatus === "not_enough_results"
                        ? t("reading:workspace.notEnoughResults")
                        : (hasNumber(student.suggestedLevel)
                          ? t("reading:workspace.level", { level: student.suggestedLevel })
                          : t("reading:workspace.noLevelYet"))}
                    </td>
                    <td>{hasNumber(student.lastAccuracy) ? `${student.lastAccuracy}%` : "—"}</td>
                    <td>{hasNumber(student.lastAnswersScore) ? `${student.lastAnswersScore}%` : "—"}</td>
                    <td>
                      <div className="rw-levels-controls" onClick={(event) => event.stopPropagation()}>
                        <select
                          value={draft.mode}
                          onChange={(event) => setDrafts((previous) => ({
                            ...previous,
                            [student.id]: { ...draft, mode: event.target.value },
                          }))}
                        >
                          <option value="auto">{t("reading:workspace.levels.auto")}</option>
                          <option value="manual">{t("reading:workspace.levels.manual")}</option>
                        </select>
                        {draft.mode === "manual" ? (
                          <select
                            value={draft.level}
                            onChange={(event) => setDrafts((previous) => ({
                              ...previous,
                              [student.id]: { ...draft, level: Number(event.target.value) || 1 },
                            }))}
                          >
                            {LEVELS.map((level) => (
                              <option key={level} value={level}>{t("reading:workspace.level", { level })}</option>
                            ))}
                          </select>
                        ) : null}
                        <button
                          type="button"
                          className="rw-btn"
                          disabled={savingId === student.id}
                          onClick={() => saveLevel(student.id)}
                        >
                          {t("reading:workspace.levels.save")}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rw-levels-card">
        <h3>{t("reading:workspace.levels.history")}</h3>
        {selectedStudent ? (
          historySeries.length ? (
            <div className="rw-levels-chart">
              <ResponsiveContainer width="100%" height={250}>
                <LineChart data={historySeries}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="label" />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Line type="monotone" dataKey="level" stroke="var(--primary-400)" strokeWidth={2} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="rw-muted">{t("reading:workspace.levels.noHistory")}</p>
          )
        ) : (
          <p className="rw-muted">{t("reading:workspace.levels.pickStudent")}</p>
        )}
      </section>
    </div>
  );
}
