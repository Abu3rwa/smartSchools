import { weekDots } from "../utils/todayView";

const Day = ({ done }) => (
  <svg width="28" height="28" viewBox="0 0 28 28">
    {done ? (
      <>
        <circle cx="14" cy="14" r="14" fill="#1d7a4f" />
        <path d="M8 14.5l4 4 8-9" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ) : <circle cx="14" cy="14" r="12.5" fill="#ffffff" stroke="#6f8f9c" strokeWidth="3" />}
  </svg>
);

/** The practice days of this week, as ticks and in words. */
const WeekDays = ({ week, t }) => (
  <div className="skp-week">
    <span aria-hidden="true">{weekDots(week).map((done, index) => <Day key={index} done={done} />)}</span>
    <span>{week.days >= week.goal ? t("today.goalMet") : t("today.days", { done: week.days, goal: week.goal })}</span>
  </div>
);

export default WeekDays;
