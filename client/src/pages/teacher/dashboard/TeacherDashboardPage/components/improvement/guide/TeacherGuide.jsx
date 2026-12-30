import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Trans, useTranslation } from 'react-i18next';
import { HiX } from 'react-icons/hi';
import useFocusTrap from '../../../../../../../hooks/useFocusTrap';
import { GUIDE_PARTS, GUIDE_STEPS, SUPPORT_PATH, firstStepOf, stageState } from '../../../utils/guideSteps';
import GuidePicture from './GuidePictures';
import useGuideNames from './useGuideNames';
import './TeacherGuide.css';

const LAST = GUIDE_STEPS.length - 1;

/** Support, Explain, Quiz, Done, with the place of this step on the way. */
const SupportPath = ({ stage, t }) => (
    <ol className="tg-path" aria-label={t('path.label')}>
        {SUPPORT_PATH.map((place) => {
            const state = stageState(place, stage);
            return (
                <li key={place} data-state={state} aria-current={state === 'now' ? 'step' : undefined}>
                    <i aria-hidden="true" />
                    {t(`path.${place}`)}
                </li>
            );
        })}
    </ol>
);

/**
 * How to read the dashboard and how to help a student from start to finish, one
 * step at a time. It only explains: it reads nothing and changes nothing.
 */
const TeacherGuide = ({ onClose }) => {
    const { t, ready } = useTranslation(['teacherGuide', 'respond']);
    const names = useGuideNames();
    const [index, setIndex] = useState(0);
    const panelRef = useRef(null);
    const titleRef = useRef(null);
    const titleId = useId();
    const step = GUIDE_STEPS[index];

    useFocusTrap({ active: ready, containerRef: panelRef, initialFocusRef: titleRef, onEscape: onClose });

    useEffect(() => {
        document.body.classList.add('tg-open');
        return () => document.body.classList.remove('tg-open');
    }, []);

    if (!ready) return null;
    return createPortal(
        <div
            className="tg-veil"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div ref={panelRef} className="tg-window tdash ti" role="dialog" aria-modal="true" aria-labelledby={titleId}>
                <header className="tg-head">
                    <h2 id={titleId} ref={titleRef} tabIndex={-1}>{t('title')}</h2>
                    <button type="button" className="tg-close" aria-label={t('close')} onClick={onClose}>
                        <HiX size={20} aria-hidden="true" />
                    </button>
                </header>

                <div className="tg-parts" role="group" aria-label={t('parts.label')}>
                    {GUIDE_PARTS.map((part) => (
                        <button
                            key={part}
                            type="button"
                            aria-pressed={step.part === part}
                            onClick={() => setIndex(firstStepOf(part))}
                        >
                            {t(`parts.${part}`)}
                        </button>
                    ))}
                </div>

                <div className="tg-body" key={step.key}>
                    <div className="tg-stage" data-step={step.key} aria-hidden="true" inert>
                        <GuidePicture step={step.key} t={t} names={names} />
                    </div>
                    <div className="tg-words">
                        {step.stage && <SupportPath stage={step.stage} t={t} />}
                        <h3>{t(`steps.${step.key}.title`)}</h3>
                        <p><Trans t={t} i18nKey={`steps.${step.key}.text`} values={names} components={{ b: <b /> }} /></p>
                    </div>
                </div>

                <footer className="tg-foot">
                    <p className="tg-progress">
                        <span aria-live="polite">{t('progress', { step: index + 1, total: GUIDE_STEPS.length })}</span>
                        <span className="tg-track" aria-hidden="true">
                            <i style={{ width: `${((index + 1) / GUIDE_STEPS.length) * 100}%` }} />
                        </span>
                    </p>
                    {index > 0 && (
                        <button type="button" className="ti-btn outline" onClick={() => setIndex(index - 1)}>{t('back')}</button>
                    )}
                    <button type="button" className="ti-btn primary" onClick={() => (index === LAST ? onClose() : setIndex(index + 1))}>
                        {t(index === LAST ? 'done' : 'next')}
                    </button>
                </footer>
            </div>
        </div>,
        document.body
    );
};

export default TeacherGuide;
