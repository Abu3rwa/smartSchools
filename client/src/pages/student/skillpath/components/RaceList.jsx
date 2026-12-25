import { boatPosition, placeText } from "../utils/raceView";

const BOATS = {
  1: ["#d9503a", "#ffd25e"],
  2: ["#c4452f", "#ff9b7a"],
  3: ["#23507a", "#9edfc8"],
  me: ["#0d2b45", "#f59e0b"],
  other: ["#5c7a8a", "#cfc2fa"]
};

const Boat = ({ look }) => (
  <svg className="lb-boat" width="36" height="50" viewBox="0 0 96 136">
    <path d="M0 112h92l-14 24H16z" fill={look[0]} />
    <path d="M44 0v110" stroke="#5c3a21" strokeWidth="6" />
    <path d="M50 6c34 26 46 60 44 96H50z" fill="#ffffff" stroke="#9db8c3" strokeWidth="3" />
    <path d="M38 18C16 42 6 72 4 102h34z" fill={look[1]} />
  </svg>
);

/** The boats of the race. The water is a picture; the words say it all too. */
const RaceList = ({ rows, t }) => {
  const firstPoints = rows[0]?.points || 0;
  return (
    <ul className="lb-race">
      {rows.map((row) => (
        <li key={row.place ?? "me"}>
          {row.skipped ? (
            <p className="lb-gap">
              <span aria-hidden="true"><i /><i /><i /></span>
              <span className="lb-sr">{t("race.skipped")}</span>
            </p>
          ) : null}
          <div className={`lb-row${row.me ? " is-me" : ""}`}>
            <span className="lb-row__place">
              {row.place ? placeText(row.place, t) : <span className="lb-sr">{t("race.noPlace")}</span>}
            </span>
            <span className="lb-row__name"><bdi>{row.name}</bdi>{row.me ? ` ${t("race.you")}` : ""}</span>
            <span className="lb-row__points">{t("race.points", { count: row.points })}</span>
            <span className="lb-water" aria-hidden="true" style={{ "--lb-at": boatPosition(row.points, firstPoints) }}>
              <span className={row.points > 0 ? "lb-water__wake" : "lb-water__wake is-still"} />
              <Boat look={BOATS[row.me ? "me" : row.place] || BOATS.other} />
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
};

export default RaceList;
