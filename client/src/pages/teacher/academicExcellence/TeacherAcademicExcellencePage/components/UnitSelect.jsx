import { unitOptionLabel } from '../utils/unitResultsPresentation';

const optionText = (unit, currentUnitKey, t) => {
  const { title, startWeek, endWeek } = unitOptionLabel(unit);
  let weeks = '';
  if (startWeek && endWeek) {
    weeks = startWeek === endWeek
      ? t('hub.weekSingle', { week: startWeek })
      : t('hub.weekRange', { start: startWeek, end: endWeek });
  }
  const name = [title || (weeks ? '' : unit.key), weeks].filter(Boolean).join(' · ');
  return unit.key === currentUnitKey ? `${name} (${t('unitResults.filters.currentTag')})` : name;
};

/** Picks one unit for something that belongs to a unit. It never filters the grid. */
const UnitSelect = ({ t, units, value, currentUnitKey = '', onChange, label, placeholder = '', className = 'ae-compact-select', disabled = false }) => (
  <select
    className={className}
    value={value}
    onChange={(event) => onChange(event.target.value)}
    aria-label={label}
    disabled={disabled}
  >
    {placeholder && <option value="">{placeholder}</option>}
    {(units || []).map((unit) => (
      <option key={unit.key} value={unit.key}>{optionText(unit, currentUnitKey, t)}</option>
    ))}
  </select>
);

export default UnitSelect;
