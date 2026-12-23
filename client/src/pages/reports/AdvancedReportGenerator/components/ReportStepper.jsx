import { useTranslation } from 'react-i18next';
import { HiCheck } from 'react-icons/hi2';
import { LAST_STEP, STEP_KEYS, canOpenStep } from '../utils/workspaceSteps';

const ReportStepper = ({ activeStep, hasDraft, onOpenStep }) => {
  const { t } = useTranslation(['reportGenerator']);

  return (
    <nav className="rg-steps" aria-label={t('stepsLabel')}>
      <ol className="rg-stepper">
        {STEP_KEYS.map((key, index) => {
          const number = index + 1;
          const current = number === activeStep;
          const done = number < activeStep;
          return (
            <li key={key} className="rg-stepper-item">
              <button
                type="button"
                className={`rg-step${current ? ' is-current' : ''}${done ? ' is-done' : ''}`}
                aria-current={current ? 'step' : undefined}
                aria-label={done ? t('stepDoneLabel', { name: t(key) }) : t(key)}
                disabled={!current && !canOpenStep(number, activeStep, hasDraft)}
                onClick={() => { if (!current) onOpenStep(number); }}
              >
                <span className="rg-step-num" aria-hidden="true">
                  {done ? <HiCheck /> : number}
                </span>
                <span className="rg-step-name">{t(key)}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="rg-step-counter">{t('stepCounter', { current: activeStep, total: LAST_STEP })}</p>
    </nav>
  );
};

export default ReportStepper;
