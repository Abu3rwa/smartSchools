import { useEffect, useId, useRef, useState } from "react";
import { HiOutlineQuestionMarkCircle } from "react-icons/hi";
import "./InfoTip.css";

/**
 * A small help button that keeps long guidance out of the form. The note opens
 * on hover or focus for mice and keyboards, and on tap for touch screens.
 */
const InfoTip = ({ text, label, disabled = false }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const tipId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (!text) return null;

  return (
    <span className={`info-tip${open ? " is-open" : ""}`} ref={rootRef}>
      <button
        type="button"
        className="info-tip__trigger"
        aria-label={label || text}
        aria-expanded={open}
        aria-describedby={open ? tipId : undefined}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
      >
        <HiOutlineQuestionMarkCircle aria-hidden="true" />
      </button>
      <span className="info-tip__bubble" id={tipId} role="note">
        {text}
      </span>
    </span>
  );
};

export default InfoTip;
