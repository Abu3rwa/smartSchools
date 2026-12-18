import { useId } from 'react';

/**
 * A small (i) button whose explanation shows on hover and on keyboard focus.
 * The text is also the button's description, so screen readers read it.
 */
const InfoTip = ({ text, label, align = 'end' }) => {
  const id = useId();
  return (
    <span className={`ae-infotip is-${align}`}>
      <button type="button" className="ae-infotip-btn" aria-label={label} aria-describedby={id}>
        <span aria-hidden="true">i</span>
      </button>
      <span role="tooltip" id={id} className="ae-infotip-bubble">{text}</span>
    </span>
  );
};

export default InfoTip;
