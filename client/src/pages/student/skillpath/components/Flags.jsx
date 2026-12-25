/** Three small bars, one more for each word a skill has reached. */
const Flags = ({ count = 0 }) => (
  <span className="skp-flags" aria-hidden="true">
    {[1, 2, 3].map((step) => <span key={step} className={count >= step ? "is-on" : ""} />)}
  </span>
);

export default Flags;
