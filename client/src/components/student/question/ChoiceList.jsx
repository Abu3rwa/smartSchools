import { useId } from 'react';
import MarkedText from './MarkedText';

/**
 * Large answer buttons. They are real radio buttons or tick boxes, so every key
 * works. `marks` says which choices are already known: { id: 'right' | 'wrong' }.
 */
const ChoiceList = ({ options, value, onChange, multiple = false, letters = true, marks = {}, markLabels = {}, label }) => {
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
        const mark = marks[option.id];
        return (
          <label key={option.id} className={`sq-choice${isOn ? ' is-on' : ''}${mark ? ` is-${mark}` : ''}`}>
            <input type={multiple ? 'checkbox' : 'radio'} name={name} checked={isOn} disabled={mark === 'wrong'} onChange={() => pick(option.id)} />
            <span className={`sq-choice__mark${multiple ? ' is-box' : ''}`} aria-hidden="true">
              {multiple && isOn ? '✓' : letters ? String.fromCharCode(65 + index) : ''}
            </span>
            <span className="sq-choice__text" dir="auto"><MarkedText>{option.text}</MarkedText></span>
            {mark ? (
              <span className={`sq-tag is-${mark}`}>
                {markLabels[mark]}
                <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="12" cy="12" r="12" fill="currentColor" />
                  <path d={mark === 'right' ? 'M7 12.5l3.500 3.500 6.500-7.500' : 'M8 8l8 8M16 8l-8 8'} fill="none" stroke="var(--sq-on-dot)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            ) : null}
          </label>
        );
      })}
    </div>
  );
};

export default ChoiceList;
