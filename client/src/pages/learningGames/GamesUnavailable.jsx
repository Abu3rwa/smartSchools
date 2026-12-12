import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import { selectSchoolFeaturesKnown } from "../../store/slices/schoolFeaturesSlice";
import "./gamesLibrary.css";

const GamesUnavailable = () => {
  const { t } = useTranslation(["learningGames"]);
  const navigate = useNavigate();
  const known = useSelector(selectSchoolFeaturesKnown);

  return (
    <div className="lg-library__state lg-library__state--full">
      <p>
        {known
          ? t("learningGames:library.disabled")
          : t("learningGames:library.featuresUnavailable")}
      </p>
      {known && <p>{t("learningGames:library.disabledHint")}</p>}
      <button type="button" onClick={() => navigate("/portal/dashboard")}>
        {t("learningGames:library.backToDashboard")}
      </button>
    </div>
  );
};

export default GamesUnavailable;
