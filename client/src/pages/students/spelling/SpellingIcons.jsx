// Small pictures for the spelling pages. Each one sits beside a word, so all are hidden from screen readers.
const svgProps = (size) => ({ width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true, focusable: 'false' });

export const SpeakerIcon = ({ size = 20 }) => (
    <svg {...svgProps(size)}>
        <path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" fill="currentColor" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
);

export const BigSpeakerIcon = () => (
    <svg {...svgProps(52)} className="spl-hear__icon">
        <path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" fill="currentColor" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path className="spl-hear__waves" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" fill="none" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
);

export const HandIcon = ({ size = 22 }) => (
    <svg {...svgProps(size)}>
        <path d="M7 12V6.5a1.5 1.5 0 0 1 3 0V11V4.5a1.5 1.5 0 0 1 3 0V11V5.5a1.5 1.5 0 0 1 3 0V12V8.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7c-3 0-4.5-1.5-6-4l-2-3.5a1.5 1.5 0 0 1 2.5-1.5z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
);

const MARKS = {
    right: 'M7 12.5l3.5 3.5 6.5-7.5',
    wrong: 'M8 8l8 8M16 8l-8 8',
    skipped: 'M7 12h10',
    saved: 'M7 12.5l3.5 3.5 6.5-7.5'
};

/** A filled circle with a check, an X or a dash. The colour comes from the parent's --spl-mark. */
export const MarkIcon = ({ kind, size = 22 }) => (
    <svg {...svgProps(size)} className={`spl-mark spl-mark--${kind}`}>
        <circle cx="12" cy="12" r="12" />
        <path d={MARKS[kind] || MARKS.wrong} fill="none" stroke="#ffffff" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);
