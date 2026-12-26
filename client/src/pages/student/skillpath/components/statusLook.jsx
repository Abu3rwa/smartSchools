// One look for each status, everywhere a student meets it: a colour, an icon
// and always the word too.
const ICONS = {
  not_yet: "M12 17V7M8 11l4-4 4 4",
  almost: "M7 12h10M13 8l4 4-4 4",
  new: "M12 7v10M7 12h10",
  strong: "M7 12.500l3.500 3.500 6.500-7.500",
  right: "M7 12.500l3.500 3.500 6.500-7.500",
  again: "M16.500 9.500A5.500 5.500 0 1 0 17.500 13M17 6.500v3.500h-3.500",
  wrong: "M8 8l8 8M16 8l-8 8"
};

export const StatusIcon = ({ status, size = 24 }) => (
  <svg className={`skp-mark is-${status}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="12" />
    <path d={ICONS[status]} fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const StatusPill = ({ status, t }) => (
  <span className={`skp-pill is-${status}`}><StatusIcon status={status} size={22} />{t(`status.${status}`)}</span>
);

/** Filter buttons with a count, for skills and for questions. */
export const FilterChips = ({ label, choices, chosen, onChoose }) => (
  <div className="skp-chips" role="group" aria-label={label}>
    {choices.map(({ key, word, count }) => (
      <button key={key} type="button" className={`skp-chip is-${key}`} aria-pressed={chosen === key} onClick={() => onChoose(key)}>
        {key === "all" ? null : <StatusIcon status={key} />}
        <span>{word}</span> <span className="skp-chip__count">{count}</span>
      </button>
    ))}
  </div>
);
