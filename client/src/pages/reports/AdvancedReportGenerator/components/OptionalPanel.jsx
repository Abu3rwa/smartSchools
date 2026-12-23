import { useState } from 'react';
import { HiOutlineChevronDown } from 'react-icons/hi2';

// An optional part of the form, closed until it is needed. It starts open when
// something is already written in it, so nothing is hidden from the teacher.
const OptionalPanel = ({ title, hint, filled, children }) => {
  const [open, setOpen] = useState(Boolean(filled));
  return (
    <details className="rg-panel rg-optional" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <h3>{title}</h3>
        <span className="rg-hint">{hint}</span>
        <HiOutlineChevronDown className="rg-chevron" aria-hidden="true" />
      </summary>
      <div className="rg-optional-body">{children}</div>
    </details>
  );
};

export default OptionalPanel;
