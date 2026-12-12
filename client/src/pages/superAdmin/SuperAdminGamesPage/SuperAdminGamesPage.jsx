import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  HiOutlineEye,
  HiOutlineRefresh,
  HiOutlineUpload,
  HiOutlineX,
} from "react-icons/hi";
import LearningGamePlayer from "../../../components/learningGames/LearningGamePlayer.jsx";
import learningGamesService from "../../../services/learningGamesService.js";
import { localizedGameText } from "../../../pages/learningGames/utils.js";
import "../../../components/superAdmin/SuperAdminBase.css";
import "./SuperAdminGamesPage.css";

const SuperAdminGamesPage = () => {
  const { t, i18n } = useTranslation(["superAdminGames"]);
  const locale = i18n.resolvedLanguage === "ar" ? "ar" : "en";
  const fileInputRef = useRef(null);
  const [games, setGames] = useState([]);
  const [schools, setSchools] = useState([]);
  const [schoolDrafts, setSchoolDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [report, setReport] = useState(null);
  const [notice, setNotice] = useState("");
  const [preview, setPreview] = useState(null);
  const [busySlug, setBusySlug] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [catalog, schoolList] = await Promise.all([
        learningGamesService.getAdminCatalog(),
        learningGamesService.listSchoolAccess(),
      ]);
      setGames(catalog?.games || []);
      setSchools(schoolList?.schools || []);
      const drafts = {};
      (schoolList?.schools || []).forEach((school) => {
        drafts[school.id] = {
          enabled: school.enabled,
          mode: school.mode,
          slugs: school.slugs,
        };
      });
      setSchoolDrafts(drafts);
    } catch (requestError) {
      setError(
        requestError?.response?.data?.message ||
          t("superAdminGames:errors.load"),
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const publishedGames = useMemo(
    () => games.filter((game) => game.status === "published"),
    [games],
  );

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    setReport(null);
    setNotice("");
    try {
      const html = await file.text();
      const response = await learningGamesService.uploadGame(html);
      setReport({
        passed: true,
        warnings: response?.warnings || [],
        version: response?.version,
        title: response?.game?.title,
      });
      setNotice(t("superAdminGames:upload.success", { version: response?.version }));
      await load();
    } catch (requestError) {
      const data = requestError?.response?.data;
      setReport({
        passed: false,
        errors: data?.errors || [data?.message || t("superAdminGames:errors.upload")],
        warnings: data?.warnings || [],
      });
    } finally {
      setUploading(false);
    }
  };

  const publishLatest = async (game) => {
    const latest = game.versions?.[0];
    if (!latest) return;
    setBusySlug(game.slug);
    setNotice("");
    try {
      await learningGamesService.updateCatalogEntry(game.slug, {
        status: "published",
        currentVersion: latest.version,
      });
      setNotice(t("superAdminGames:notice.published", { title: localizedGameText(game.title, locale), version: latest.version }));
      await load();
    } catch (requestError) {
      setError(
        requestError?.response?.data?.message ||
          t("superAdminGames:errors.publish"),
      );
    } finally {
      setBusySlug("");
    }
  };

  const openPreview = async (game) => {
    setBusySlug(game.slug);
    setNotice("");
    try {
      const version = game.currentVersion || game.versions?.[0]?.version;
      const response = await learningGamesService.getAdminGameSource(game.slug, version);
      setPreview({
        html: response?.file?.html || "",
        title: localizedGameText(game.title, locale),
      });
    } catch (requestError) {
      setError(
        requestError?.response?.data?.message ||
          t("superAdminGames:errors.preview"),
      );
    } finally {
      setBusySlug("");
    }
  };

  const updateDraft = (schoolId, patch) => {
    setSchoolDrafts((prev) => ({
      ...prev,
      [schoolId]: { ...prev[schoolId], ...patch },
    }));
  };

  const toggleDraftSlug = (schoolId, slug) => {
    const draft = schoolDrafts[schoolId];
    const slugs = draft.slugs.includes(slug)
      ? draft.slugs.filter((item) => item !== slug)
      : [...draft.slugs, slug];
    updateDraft(schoolId, { slugs });
  };

  const saveSchool = async (school) => {
    const draft = schoolDrafts[school.id];
    setBusySlug(`school-${school.id}`);
    setNotice("");
    try {
      await learningGamesService.updateSchoolAccess(school.id, draft);
      setNotice(t("superAdminGames:notice.schoolSaved", { name: school.name }));
      await load();
    } catch (requestError) {
      setError(
        requestError?.response?.data?.message ||
          t("superAdminGames:errors.schoolSave"),
      );
    } finally {
      setBusySlug("");
    }
  };

  return (
    <div className="admin-dashboard sag">
      <header className="admin-dashboard-header">
        <div>
          <h1>{t("superAdminGames:title")}</h1>
          <p className="admin-dashboard-subtitle">{t("superAdminGames:subtitle")}</p>
        </div>
        <div className="sag__actions">
          <button type="button" className="sag__ghost" onClick={load}>
            <HiOutlineRefresh size={16} />
            {t("superAdminGames:refresh")}
          </button>
          <button
            type="button"
            className="sag__primary"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
          >
            <HiOutlineUpload size={16} />
            {uploading ? t("superAdminGames:upload.uploading") : t("superAdminGames:upload.button")}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".html,.htm,text/html,text/plain"
            hidden
            onChange={handleFile}
          />
        </div>
      </header>

      {notice && <div className="sag__notice">{notice}</div>}
      {error && (
        <div className="sag__error">
          {error}
          <button type="button" onClick={() => setError("")}>
            <HiOutlineX size={14} />
          </button>
        </div>
      )}

      {report && (
        <section className={`sag__report ${report.passed ? "is-ok" : "is-bad"}`}>
          <header>
            <strong>
              {report.passed
                ? t("superAdminGames:upload.passed", { version: report.version })
                : t("superAdminGames:upload.failed")}
            </strong>
            <button type="button" onClick={() => setReport(null)} aria-label={t("superAdminGames:close")}>
              <HiOutlineX size={16} />
            </button>
          </header>
          {!report.passed && (
            <ul>
              {(report.errors || []).map((item, index) => (
                <li key={`e-${index}`}>{item}</li>
              ))}
            </ul>
          )}
          {report.warnings?.length > 0 && (
            <>
              <p>{t("superAdminGames:upload.warnings")}</p>
              <ul>
                {report.warnings.map((item, index) => (
                  <li key={`w-${index}`}>{item}</li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {loading ? (
        <div className="sag__state">
          <div className="spinner" />
          <p>{t("superAdminGames:loading")}</p>
        </div>
      ) : (
        <>
          <section className="sag__section">
            <h2>{t("superAdminGames:catalog.title")}</h2>
            {games.length === 0 ? (
              <p className="sag__empty">{t("superAdminGames:catalog.empty")}</p>
            ) : (
              <div className="sag__table-wrap">
                <table className="sag__table">
                  <thead>
                    <tr>
                      <th>{t("superAdminGames:catalog.game")}</th>
                      <th>{t("superAdminGames:catalog.subject")}</th>
                      <th>{t("superAdminGames:catalog.grades")}</th>
                      <th>{t("superAdminGames:catalog.version")}</th>
                      <th>{t("superAdminGames:catalog.status")}</th>
                      <th>{t("superAdminGames:catalog.actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {games.map((game) => {
                      const latest = game.versions?.[0];
                      const hasPendingVersion =
                        latest &&
                        (latest.version !== game.currentVersion || game.status !== "published");
                      return (
                        <tr key={game.slug}>
                          <td>
                            <strong>{localizedGameText(game.title, locale)}</strong>
                            <span className="sag__slug">{game.slug}</span>
                          </td>
                          <td>{t(`superAdminGames:subjects.${game.subject}`)}</td>
                          <td>{game.grades.join(", ")}</td>
                          <td>
                            {game.currentVersion || "—"}
                            {latest && (
                              <span className="sag__slug">
                                {t("superAdminGames:catalog.latest", { version: latest.version })}
                              </span>
                            )}
                          </td>
                          <td>
                            <span className={`sag__badge is-${game.status}`}>
                              {t(`superAdminGames:status.${game.status}`)}
                            </span>
                          </td>
                          <td>
                            <div className="sag__row-actions">
                              <button
                                type="button"
                                className="sag__ghost"
                                onClick={() => openPreview(game)}
                                disabled={busySlug === game.slug || !latest}
                              >
                                <HiOutlineEye size={15} />
                                {t("superAdminGames:catalog.preview")}
                              </button>
                              <button
                                type="button"
                                className="sag__primary"
                                onClick={() => publishLatest(game)}
                                disabled={busySlug === game.slug || !hasPendingVersion}
                              >
                                {t("superAdminGames:catalog.publish", { version: latest?.version })}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="sag__section">
            <h2>{t("superAdminGames:schools.title")}</h2>
            <p className="sag__hint">{t("superAdminGames:schools.hint")}</p>
            {schools.length === 0 ? (
              <p className="sag__empty">{t("superAdminGames:schools.empty")}</p>
            ) : (
              <div className="sag__schools">
                {schools.map((school) => {
                  const draft = schoolDrafts[school.id] || {
                    enabled: school.enabled,
                    mode: school.mode,
                    slugs: school.slugs,
                  };
                  return (
                    <article key={school.id} className="sag__school">
                      <header>
                        <div>
                          <strong>{school.name}</strong>
                          <span className={`sag__badge is-${draft.enabled ? "published" : "draft"}`}>
                            {draft.enabled
                              ? t("superAdminGames:schools.on")
                              : t("superAdminGames:schools.off")}
                          </span>
                        </div>
                        <label className="sag__switch">
                          <input
                            type="checkbox"
                            checked={draft.enabled}
                            onChange={() => updateDraft(school.id, { enabled: !draft.enabled })}
                          />
                          <span />
                        </label>
                      </header>
                      {draft.enabled && (
                        <div className="sag__school-body">
                          <label>
                            <span>{t("superAdminGames:schools.mode")}</span>
                            <select
                              value={draft.mode}
                              onChange={(event) => updateDraft(school.id, { mode: event.target.value })}
                            >
                              <option value="all">{t("superAdminGames:schools.allGames")}</option>
                              <option value="selected">{t("superAdminGames:schools.selected")}</option>
                            </select>
                          </label>
                          {draft.mode === "selected" && (
                            <div className="sag__checks">
                              {publishedGames.length === 0 && (
                                <span className="sag__hint">{t("superAdminGames:schools.noPublished")}</span>
                              )}
                              {publishedGames.map((game) => (
                                <label key={game.slug} className="sag__check">
                                  <input
                                    type="checkbox"
                                    checked={draft.slugs.includes(game.slug)}
                                    onChange={() => toggleDraftSlug(school.id, game.slug)}
                                  />
                                  <span>{localizedGameText(game.title, locale)}</span>
                                </label>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                      <footer>
                        <button
                          type="button"
                          className="sag__primary"
                          onClick={() => saveSchool(school)}
                          disabled={busySlug === `school-${school.id}`}
                        >
                          {t("superAdminGames:schools.save")}
                        </button>
                      </footer>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {preview && (
        <LearningGamePlayer
          html={preview.html}
          mode="preview"
          language={locale}
          onExit={() => setPreview(null)}
          backLabel={t("superAdminGames:close")}
        />
      )}
    </div>
  );
};

export default SuperAdminGamesPage;
