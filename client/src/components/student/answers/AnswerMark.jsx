const SHAPES = {
    right: <path d="M7 12.5l3.5 3.5 6.500-7.500" />,
    partly: <path d="M7 12h10" />,
    again: <path d="M12 6v7M12 17.500v.01" />,
    none: <path d="M12 6v7M12 17.500v.01" />,
    waiting: <path d="M7 12h.01M12 12h.01M17 12h.01" />
};

/** A filled circle: a tick, a line, an exclamation mark or three dots. The words beside it say the same. */
const AnswerMark = ({ state, size = 26 }) => (
    <svg className={`sa-mark is-${state}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="12" fill="currentColor" />
        <g fill="none" stroke="var(--sq-on-dot)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">{SHAPES[state]}</g>
    </svg>
);

export default AnswerMark;
