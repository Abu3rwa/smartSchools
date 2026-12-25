import { useTranslation } from 'react-i18next';
import { HiBan, HiCheck } from 'react-icons/hi';
import { partState } from './aloudView.js';

/** The parts as a row of numbers. The title and progress are in the tooltip and the label. */
const PartButtons = ({ parts, activeIndex, busy, onSelect }) => {
  const { t } = useTranslation(['reading']);
  return (
    <nav className="ra-parts" aria-label={t('reading:fluency.partsHeading')}>
      <ol>
        {parts.map((part, index) => {
          const state = partState(part, index === activeIndex);
          const accuracy = part.progress.latest?.accuracy;
          const label = [
            t('reading:fluency.partNumber', { n: index + 1 }),
            part.title,
            state === 'gone' ? t('reading:fluency.notAvailable') : null,
            part.progress.goalMet ? t('reading:my.stepDone') : null,
            t('reading:fluency.readingsCount', { n: part.progress.readings }),
            accuracy != null && part.progress.readings > 0 ? `${Math.round(accuracy)}%` : null,
          ].filter(Boolean).join('. ');
          return (
            <li key={part.key}>
              <button
                type="button"
                className={`is-${state}${part.progress.goalMet ? ' is-done' : ''}`}
                title={label}
                aria-label={label}
                aria-current={index === activeIndex ? 'step' : undefined}
                disabled={busy && index !== activeIndex}
                onClick={() => onSelect(part.key)}
              >
                {part.progress.goalMet && index === activeIndex ? <HiCheck aria-hidden="true" /> : null}
                {state === 'gone' ? <HiBan aria-hidden="true" /> : null}
                {index === activeIndex ? t('reading:fluency.partNumber', { n: index + 1 }) : index + 1}
                {state === 'finished' ? ` ${t('reading:my.stepDone')}` : null}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

export default PartButtons;
