import { useId } from 'react';
import MarkedText from './MarkedText';

/** Large answer buttons. They are real radio buttons or tick boxes, so every key works. */
const ChoiceList = ({ options, value, onChange, multiple = false, letters = true, missed = [], missedLabel = '', label }) => {
  const name = useId();
  const picked = multiple ? value || [] : value;
  const pick = (id) => {
    if (!multiple) onChange(id);
    else onChange(options.map((option) => option.id).filter((entry) => (entry === id ? !picked.includes(id) : picked.includes(entry))));
  };
  return (
    <div className="sq-choices" role={multiple ? 'group' : 'radiogroup'} aria-label={label}>
      {options.map((option, index) => {
        const isOn = multiple ? picked.includes(option.id) : picked === option.id;
        const isMissed = missed.includes(option.id);
        return (
          <label key={option.id} className={`sq-choice${isOn ? ' is-on' : ''}${isMissed ? ' is-missed' : ''}`}>
            <input type={multiple ? 'checkbox' : 'radio'} name={name} checked={isOn} disabled={isMissed} onChange={() => pick(option.id)} />
            <span className={`sq-choice__mark${multiple ? ' is-box' : ''}`} aria-hidden="true">
              {multiple && isOn ? '✓' : letters ? String.fromCharCode(65 + index) : ''}
            </span>
            <span className="sq-choice__text" dir="auto"><MarkedText>{option.text}</MarkedText></span>
            {isMissed ? <span className="sq-tag">{missedLabel}</span> : null}
          </label>
        );
      })}
    </div>
  );
};

export default ChoiceList;
