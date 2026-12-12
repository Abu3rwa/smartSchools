import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { HiOutlineClock, HiOutlineRefresh, HiOutlineStar } from "react-icons/hi";
import learningGamesService from "../../services/learningGamesService.js";
import { gradeRangeLabel, localizedGameText, subjectKey } from "./utils.js";
import { clampPercent } from "./bridge.js";
import "./gamesLibrary.css";

const StudentGamesPage = () => {
  const { t, i18n } = useTranslation(["learningGames"]);
  const navigate = useNavigate();
  const language = i18n.resolvedLanguage || i18n.language;
  const [games, setGames] = useState([]);
  const [progress, setProgress] = useState({});
  const [subject, setSubject] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    Promise.all([
      learningGamesService.listGames(),
      learningGamesService.getMyProgress().catch(() => ({ progress: [] })),
    ])
      .then(([catalog, mine]) => {
        setGames(catalog?.games || []);
        const bySlug = {};
        (mine?.progress || []).forEach((entry) => {
          if (entry.slug) bySlug[entry.slug] = entry;
        });
        setProgress(bySlug);
      })
      .catch((requestError) => {
        setError(requestError?.response?.data?.message || t("learningGames:library.loadFailed"));
      })
      .finally(() => setLoading(false));
  }, [t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the spinner must show from the first frame
    load();
  }, [load]);

  const subjects = useMemo(() => {
    const found = new Set(games.map((game) => game.subject));
    return Array.from(found);
  }, [games]);

  const visibleGames = useMemo(
    () => games.filter((game) => subject === "all" || game.subject === subject),
    [games, subject],
  );

  return (
    <div className="lg-library">
      <header className="lg-library__header">
        <div>
          <h1>{t("learningGames:library.studentTitle")}</h1>
          <p>{t("learningGames:library.studentSubtitle")}</p>
        </div>
        <button type="button" className="lg-library__refresh" onClick={load}>
          <HiOutlineRefresh size={16} />
          {t("learningGames:library.refresh")}
        </button>
      </header>

      {subjects.length > 1 && (
        <div className="lg-library__chips" role="tablist">
          <button
            type="button"
            className={subject === "all" ? "is-active" : ""}
            onClick={() => setSubject("all")}
          >
            {t("learningGames:library.allSubjects")}
          </button>
          {subjects.map((key) => (
            <button
              key={key}
              type="button"
              className={subject === key ? "is-active" : ""}
              onClick={() => setSubject(key)}
            >
              {t(subjectKey(key))}
            </button>
          ))}
        </div>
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

      {!loading && !error && visibleGames.length === 0 && (
        <div className="lg-library__state">
          <p>{t("learningGames:library.empty")}</p>
        </div>
      )}

      {!loading && !error && visibleGames.length > 0 && (
        <div className="lg-library__grid">
          {visibleGames.map((game) => {
            const tracked = progress[game.slug];
            const best = tracked?.best;
            const unfinished = tracked?.unfinished;
            return (
              <article key={game.slug} className="lg-card">
                <div className="lg-card__top">
                  <span className="lg-card__subject">{t(subjectKey(game.subject))}</span>
                  <span className="lg-card__grades">
                    {t("learningGames:library.grades", { range: gradeRangeLabel(game.grades) })}
                  </span>
                </div>
                <h2>{localizedGameText(game.title, language)}</h2>
                <p>{localizedGameText(game.summary, language)}</p>
                <div className="lg-card__meta">
                  <span>
                    <HiOutlineClock size={14} />
                    {t("learningGames:library.minutes", { minutes: game.minutes })}
                  </span>
                  {best && (
                    <span className="lg-card__best">
                      <HiOutlineStar size={14} />
                      {t("learningGames:library.bestScore", {
                        percent: clampPercent(best.percent),
                      })}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="lg-card__play"
                  onClick={() => navigate(`/portal/games/${game.slug}`)}
                >
                  {unfinished
                    ? t("learningGames:library.continue")
                    : t("learningGames:library.play")}
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default StudentGamesPage;
