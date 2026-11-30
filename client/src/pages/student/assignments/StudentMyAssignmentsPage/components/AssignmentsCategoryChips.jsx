import { useState } from 'react';
import { useTranslation } from 'react-i18next';

// The mock keeps the row to one line: All + five categories, the rest behind
// a "+N more" chip that reveals them in place.
const VISIBLE_CATEGORY_LIMIT = 5;

const AssignmentsCategoryChips = ({
  categories = [],
  value = '',
  total = 0,
  isArabic = false,
  onChange,
}) => {
  const { t } = useTranslation(['assignments']);
  const [expanded, setExpanded] = useState(false);

  if (categories.length === 0) return null;

  const visible = expanded ? categories : categories.slice(0, VISIBLE_CATEGORY_LIMIT);
  const hiddenCount = categories.length - visible.length;
  const labelOf = (option) =>
    isArabic && option.labelAr ? option.labelAr : option.label || option.key;

  return (
    <div
      className="assignments-chips"
      role="group"
      aria-label={t('student.filters.category')}
    >
      <button
        type="button"
        className={`category-chip${value ? '' : ' is-active'}`}
        aria-pressed={!value}
        onClick={() => onChange('')}
      >
        {t('student.filters.all')}
        {total > 0 ? <b>{total}</b> : null}
      </button>
      {visible.map((option) => {
        const active = value === option.key;
        return (
          <button
            key={option.key}
            type="button"
            className={`category-chip${active ? ' is-active' : ''}`}
            aria-pressed={active}
            style={option.color ? { '--category-color': option.color } : undefined}
            onClick={() => onChange(option.key)}
          >
            <i aria-hidden="true" />
            {labelOf(option)}
            {option.count > 0 ? <b>{option.count}</b> : null}
          </button>
        );
      })}
      {hiddenCount > 0 ? (
        <button
          type="button"
          className="category-chip category-chip--more"
          onClick={() => setExpanded(true)}
        >
          {t('student.filters.moreCategories', { value: hiddenCount })}
        </button>
      ) : null}
    </div>
  );
};

export default AssignmentsCategoryChips;
