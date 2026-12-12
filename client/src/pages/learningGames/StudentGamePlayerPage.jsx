import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import LearningGamePlayer from "../../components/learningGames/LearningGamePlayer.jsx";
import learningGamesService from "../../services/learningGamesService.js";

const StudentGamePlayerPage = () => {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation(["learningGames"]);
  const [file, setFile] = useState(null);
  const [attempt, setAttempt] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset state when the route slug changes
    setFile(null);
    setAttempt(null);
    setError("");
    Promise.all([
      learningGamesService.getGameFile(slug),
      learningGamesService.startAttempt(slug),
    ])
      .then(([fileResponse, attemptResponse]) => {
        if (cancelled) return;
        setFile(fileResponse?.file || null);
        setAttempt(attemptResponse?.attempt || null);
      })
      .catch((requestError) => {
        if (cancelled) return;
        setError(
          requestError?.response?.data?.message ||
            t("learningGames:player.loadFailed"),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [slug, t]);

  const exit = () => navigate("/portal/games");

  if (error) {
    return (
      <div className="lg-library__state is-error lg-library__state--full">
        <p>{error}</p>
        <button type="button" onClick={exit}>
          {t("learningGames:library.backToLibrary")}
        </button>
      </div>
    );
  }

  if (!file || !attempt) {
    return (
      <div className="lg-library__state lg-library__state--full">
        <div className="spinner" />
        <p>{t("learningGames:player.loading")}</p>
      </div>
    );
  }

  return (
    <LearningGamePlayer
      html={file.html}
      mode="play"
      attemptId={attempt.id}
      initialState={attempt.state}
      language={i18n.resolvedLanguage || "en"}
      onExit={exit}
      backLabel={t("learningGames:library.backToLibrary")}
    />
  );
};

export default StudentGamePlayerPage;
