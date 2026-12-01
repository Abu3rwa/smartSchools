import { useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import useFocusTrap from '../../hooks/useFocusTrap';
import './CurriculumLoopGuideModal.css';

/**
 * In-app guide for the curriculum loop. Content lives in the `curriculumLoop`
 * namespace under `guide.sections` so EN and AR stay in one place.
 */
const CurriculumLoopGuideModal = ({ open, onClose }) => {
  const { t } = useTranslation('curriculumLoop');
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const sectionRefs = useRef([]);

  const sections = useMemo(() => {
    const value = t('guide.sections', { returnObjects: true });
    return Array.isArray(value) ? value : [];
  }, [t]);

  useFocusTrap({
    active: Boolean(open),
    containerRef: dialogRef,
    initialFocusRef: closeRef,
    onEscape: onClose
  });

  if (!open) return null;

  const jumpTo = (index) => {
    sectionRefs.current[index]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div
      className="loop-guide-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <div
        ref={dialogRef}
        className="loop-guide-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="loop-guide-title"
        tabIndex={-1}
      >
        <header className="loop-guide-header">
          <div>
            <h2 id="loop-guide-title">{t('guide.title')}</h2>
            <p>{t('guide.subtitle')}</p>
          </div>
          <button ref={closeRef} type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            {t('guide.close')}
          </button>
        </header>

        {sections.length > 1 && (
          <nav className="loop-guide-toc" aria-label={t('guide.tocLabel')}>
            {sections.map((section, index) => (
              <button key={section.heading} type="button" className="loop-guide-toc-chip" onClick={() => jumpTo(index)}>
                {section.heading}
              </button>
            ))}
          </nav>
        )}

        <div className="loop-guide-body">
          {sections.map((section, index) => (
            <section key={section.heading} id={`loop-guide-section-${index}`} ref={(node) => { sectionRefs.current[index] = node; }}>
              <h3>{section.heading}</h3>
              {section.intro && <p>{section.intro}</p>}
              {Array.isArray(section.points) && section.points.length > 0 && (
                section.numbered
                  ? <ol>{section.points.map((point) => <li key={point}>{point}</li>)}</ol>
                  : <ul>{section.points.map((point) => <li key={point}>{point}</li>)}</ul>
              )}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
};

export default CurriculumLoopGuideModal;
