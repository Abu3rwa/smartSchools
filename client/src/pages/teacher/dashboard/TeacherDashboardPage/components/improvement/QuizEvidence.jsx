import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineDocumentText } from 'react-icons/hi';
import { formatShortDate } from '../../utils/teacherDashboardPresentation';

const HOVER_DELAY = 100;
const EDGE = 12;
const CARD_EDGE = 8;
const APP_HEADER = 56;

const quizMarks = (quiz, t) => {
    if (quiz.averagePercent === null) return t('noMarks');
    return [
        quiz.averageMarks !== null && t('average', { marks: quiz.averageMarks, total: quiz.maxMarks }),
        t('percent', { percent: quiz.averagePercent }),
        t('students', { count: quiz.studentCount })
    ].filter(Boolean).join(' · ');
};

/** Centred on its button, but never past the sides of the card. */
const alignPanel = (panel, trigger) => {
    const button = trigger.getBoundingClientRect();
    const card = trigger.closest('.td-card').getBoundingClientRect();
    const centred = button.left + (button.width - panel.offsetWidth) / 2;
    const furthest = card.right - CARD_EDGE - panel.offsetWidth;
    panel.style.left = `${Math.max(card.left + CARD_EDGE, Math.min(centred, furthest)) - button.left}px`;
};

/** Opens towards the side with room, and never grows past the screen. */
const placePanel = (panel, trigger) => {
    alignPanel(panel, trigger);
    const { top, bottom } = trigger.getBoundingClientRect();
    const below = window.innerHeight - bottom - EDGE;
    const above = top - APP_HEADER - EDGE;
    const opensUp = panel.scrollHeight > below && above > below;
    panel.dataset.side = opensUp ? 'up' : 'down';
    panel.style.maxHeight = `${opensUp ? above : below}px`;
    // On a very short screen the panel scrolls, so the keyboard must reach it.
    panel.tabIndex = panel.scrollHeight > panel.clientHeight ? 0 : -1;
};

const EvidencePanel = ({ id, report, heading, rootRef, t, locale }) => {
    const panelRef = useRef(null);
    const hidden = report.quizCount - report.quizzes.length;
    const extras = [
        hidden > 0 && t('more', { count: hidden }),
        report.teacherCheckCount > 0 && t('teacherChecks', { count: report.teacherCheckCount }),
        report.overrideCount > 0 && t('overrides', { count: report.overrideCount })
    ].filter(Boolean);

    // Focusing the button can scroll the page after the panel has opened.
    useLayoutEffect(() => {
        const place = () => placePanel(panelRef.current, rootRef.current);
        place();
        window.addEventListener('scroll', place, { passive: true });
        window.addEventListener('resize', place);
        return () => {
            window.removeEventListener('scroll', place);
            window.removeEventListener('resize', place);
        };
    }, [rootRef]);

    return (
        <div
            ref={panelRef}
            id={id}
            className="ti-evidence-panel"
            role="region"
            aria-label={heading}
        >
            <strong className="ti-evidence-title">{heading}</strong>
            {report.quizzes.length > 0 && (
                <ul>
                    {report.quizzes.map((quiz) => (
                        <li key={quiz.key}>
                            <span className="ti-evidence-quiz">
                                <b title={quiz.title}><bdi>{quiz.title || t('untitled')}</bdi></b>
                                <time>{formatShortDate(quiz.date, locale)}</time>
                            </span>
                            <span>{quizMarks(quiz, t)}</span>
                        </li>
                    ))}
                </ul>
            )}
            {extras.length > 0 && (
                <div>{extras.map((line) => <p key={line}>{line}</p>)}</div>
            )}
            <p className="ti-evidence-read">
                {t('howToRead', {
                    levels: t('levelCount', { count: report.scored }),
                    students: t('students', { count: report.studentCount }),
                    standards: t('standardCount', { count: report.standardCount })
                })}
            </p>
            <p>
                {t('onlyReportCard')}
                {!report.includesEverydayWork && ` ${t('notIncluded')}`}
            </p>
        </div>
    );
};

/**
 * A small button that shows which quizzes set a class's levels. It opens on
 * hover and keyboard focus, and a click or tap keeps it open.
 */
const QuizEvidence = ({ report, className }) => {
    const { t, i18n } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.classLevels.evidence' });
    const [open, setOpen] = useState(false);
    const [pinned, setPinned] = useState(false);
    const rootRef = useRef(null);
    const buttonRef = useRef(null);
    const hoverTimer = useRef(null);
    const panelId = useId();
    const hasQuizzes = report.quizCount > 0;

    const close = () => {
        clearTimeout(hoverTimer.current);
        setOpen(false);
        setPinned(false);
    };

    useEffect(() => () => clearTimeout(hoverTimer.current), []);

    useEffect(() => {
        if (!open) return undefined;
        const handlePointerDown = (event) => {
            if (!rootRef.current?.contains(event.target)) close();
        };
        const handleKeyDown = (event) => {
            if (event.key !== 'Escape') return;
            if (rootRef.current?.contains(document.activeElement)) buttonRef.current.focus();
            close();
        };
        document.addEventListener('pointerdown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [open]);

    const afterDelay = (action) => {
        clearTimeout(hoverTimer.current);
        hoverTimer.current = setTimeout(action, HOVER_DELAY);
    };

    // A tap also reports itself as a hover, so only a real pointer counts here.
    const handlePointerEnter = (event) => {
        if (event.pointerType === 'mouse') afterDelay(() => setOpen(true));
    };

    const handlePointerLeave = (event) => {
        if (event.pointerType !== 'mouse') return;
        afterDelay(() => {
            if (!rootRef.current?.contains(document.activeElement)) close();
        });
    };

    const handleClick = () => {
        if (open && pinned) {
            close();
            return;
        }
        setOpen(true);
        setPinned(true);
    };

    const label = hasQuizzes ? t('quizzes', { count: report.quizCount }) : t('open');

    return (
        <span
            className="ti-evidence"
            ref={rootRef}
            onPointerEnter={handlePointerEnter}
            onPointerLeave={handlePointerLeave}
            onBlur={(event) => {
                if (!rootRef.current.contains(event.relatedTarget) && !rootRef.current.matches(':hover')) close();
            }}
        >
            <button
                ref={buttonRef}
                type="button"
                className="ti-evidence-button"
                aria-label={t('openFor', { label, name: className })}
                aria-expanded={open}
                aria-controls={open ? panelId : undefined}
                onFocus={(event) => {
                    if (event.target.matches(':focus-visible')) setOpen(true);
                }}
                onClick={handleClick}
            >
                <HiOutlineDocumentText size={16} aria-hidden="true" />
                {label}
            </button>
            {open && (
                <EvidencePanel
                    id={panelId}
                    report={report}
                    heading={t(hasQuizzes ? 'title' : 'open')}
                    rootRef={rootRef}
                    t={t}
                    locale={i18n.resolvedLanguage || i18n.language}
                />
            )}
        </span>
    );
};

export default QuizEvidence;
