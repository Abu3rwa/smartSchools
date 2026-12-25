/** The class's standards by name, with the code after it for the teacher. */
const StandardSelect = ({ standards, value, onChange, label, placeholder, id, className = "spt-field" }) => (
  <select id={id} className={className} value={value} aria-label={label} onChange={(event) => onChange(event.target.value)}>
    {placeholder ? <option value="">{placeholder}</option> : null}
    {standards.map((standard) => (
      <option key={standard._id} value={standard._id}>{`${standard.name} (${standard.code})`}</option>
    ))}
  </select>
);

export default StandardSelect;
