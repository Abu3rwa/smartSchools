import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  HiOutlineClock,
  HiOutlineEye,
  HiOutlinePlay,
  HiOutlineRefresh,
  HiOutlineX,
} from "react-icons/hi";
import LearningGamePlayer from "../../components/learningGames/LearningGamePlayer.jsx";
import learningGamesService from "../../services/learningGamesService.js";
import { gradeRangeLabel, localizedGameText, subjectKey } from "./utils.js";
import "./gamesLibrary.css";

const TeacherGamesPage = () => {
  const { t, i18n } = useTranslation(["learningGames"]);
  const language = i18n.resolvedLanguage || i18n.language;
  const [games, setGames] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [session, setSession] = useState(null);
  const [results, setResults] = useState(null);
  const [resultsLoading, setResultsLoading] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    learningGamesService
      .listGames()
      .then((response) => setGames(response?.games || []))
      .catch((requestError) => {
        setError(
          requestError?.response?.data?.message ||
            t("learningGames:library.loadFailed"),
        );
      })
      .finally(() => setLoading(false));
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const openSession = async (game, mode) => {
    setResults(null);
    try {
      const response = await learningGamesService.getGameFile(game.slug);
      setSession({
        html: response?.file?.html || "",
        title: localizedGameText(game.title, language),
        mode,
      });
    } catch (requestError) {
      setError(
        requestError?.response?.data?.message ||
          t("learningGames:library.loadFailed"),
      );
    }
  };

  const openResults = async (game) => {
    setResults({ game, loading: true, classes: [] });
    setResultsLoading(true);
    try {
      const response = await learningGamesService.getTeacherResults(game.slug);
      setResults({ game, loading: false, classes: response?.classes || [] });
    } catch (requestError) {
      setResults({
        game,
        loading: false,
        classes: [],
        error:
          requestError?.response?.data?.message ||
          t("learningGames:results.loadFailed"),
      });
    } finally {
      setResultsLoading(false);
    }
  };

  const subjects = useMemo(
    () => Array.from(new Set(games.map((game) => game.subject))),
    [games],
  );

  return (
    <div className="lg-library">
      <header className="lg-library__header">
        <div>
          <h1>{t("learningGames:teacher.title")}</h1>
          <p>{t("learningGames:teacher.subtitle")}</p>
        </div>
        <button type="button" className="lg-library__refresh" onClick={load}>
          <HiOutlineRefresh size={16} />
          {t("learningGames:library.refresh")}
        </button>
      </header>

      {subjects.length > 1 && (
        <p className="lg-library__subject-line">
          {subjects.map((key) => t(subjectKey(key))).join(" · ")}
        </p>
      )}

      {loading && (
        <div className="lg-library__state">
          <div className="spinner" />
          <p>{t("learningGames:library.loading")}</p>
        </div>
      )}

      {!loading && error && (
        <div className="lg-library__state is-error">
          <p>{error}</p>
          <button type="button" onClick={load}>
            {t("learningGames:library.retry")}
          </button>
        </div>
      )}

      {!loading && !error && games.length === 0 && (
        <div className="lg-library__state">
          <p>{t("learningGames:library.empty")}</p>
        </div>
      )}

      {!loading && !error && games.length > 0 && (
        <div className="lg-library__grid">
          {games.map((game) => (
            <article key={game.slug} className="lg-card">
              <div className="lg-card__top">
                <span className="lg-card__subject">{t(subjectKey(game.subject))}</span>
                <span className="lg-card__grades">
                  {t("learningGames:library.grades", {
                    range: gradeRangeLabel(game.grades),
                  })}
                </span>
              </div>
              <h2>{localizedGameText(game.title, language)}</h2>
              <p>{localizedGameText(game.summary, language)}</p>
              <div className="lg-card__meta">
                <span>
                  <HiOutlineClock size={14} />
                  {t("learningGames:library.minutes", { minutes: game.minutes })}
                </span>
              </div>
              <div className="lg-card__row">
                <button
                  type="button"
                  className="lg-card__ghost"
                  onClick={() => openSession(game, "preview")}
                >
                  <HiOutlineEye size={16} />
                  {t("learningGames:teacher.preview")}
                </button>
                <button
                  type="button"
                  className="lg-card__play"
                  onClick={() => openSession(game, "present")}
                >
                  <HiOutlinePlay size={16} />
                  {t("learningGames:teacher.present")}
                </button>
              </div>
              <button
                type="button"
                className="lg-card__link"
                onClick={() => openResults(game)}
              >
                {t("learningGames:teacher.results")}
              </button>
            </article>
          ))}
        </div>
      )}

      {session && (
        <LearningGamePlayer
          html={session.html}
          mode={session.mode}
          language={language}
          onExit={() => setSession(null)}
          backLabel={t("learningGames:teacher.closePreview")}
        />
      )}

      {results && (
        <div className="lg-modal" role="dialog" aria-modal="true">
          <div className="lg-modal__card">
            <header>
              <div>
                <h2>{t("learningGames:results.title")}</h2>
                <p>{localizedGameText(results.game.title, language)}</p>
              </div>
              <button
                type="button"
                className="lg-modal__close"
                onClick={() => setResults(null)}
                aria-label={t("learningGames:results.close")}
              >
                <HiOutlineX size={20} />
              </button>
            </header>
            {results.loading || resultsLoading ? (
              <div className="lg-library__state">
                <div className="spinner" />
              </div>
            ) : results.error ? (
              <p className="lg-modal__empty">{results.error}</p>
            ) : results.classes.length === 0 ? (
              <p className="lg-modal__empty">{t("learningGames:results.empty")}</p>
            ) : (
              results.classes.map((klass) => (
                <section key={klass.id} className="lg-results__class">
                  <h3>
                    {klass.name}
                    {klass.grade ? ` · ${t("learningGames:library.grade", { grade: klass.grade })}` : ""}
                  </h3>
                  {klass.students.length === 0 ? (
                    <p className="lg-modal__empty">{t("learningGames:results.noStudents")}</p>
                  ) : (
                    <table className="lg-results__table">
                      <thead>
                        <tr>
                          <th>{t("learningGames:results.student")}</th>
                          <th>{t("learningGames:results.completed")}</th>
                          <th>{t("learningGames:results.best")}</th>
                          <th>{t("learningGames:results.lastPlayed")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {klass.students.map((student) => (
                          <tr key={student.student}>
                            <td>{student.name || t("learningGames:results.unnamed")}</td>
                            <td>
                              {student.completed > 0
                                ? t("learningGames:results.finished", {
                                    completed: student.completed,
                                  })
                                : t("learningGames:results.notStarted")}
                            </td>
                            <td>
                              {student.bestPercent === null
                                ? "—"
                                : `${student.bestScore}/${student.bestMaxScore} (${student.bestPercent}%)`}
                            </td>
                            <td>
                              {student.lastPlayedAt
                                ? new Date(student.lastPlayedAt).toLocaleDateString(language === "ar" ? "ar" : "en")
                                : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </section>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default TeacherGamesPage;
