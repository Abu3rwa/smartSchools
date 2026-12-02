import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import standardService from '../../services/standardService';
import curriculumLoopService from '../../services/curriculumLoopService';
import './StandardPicker.css';

const labelFor = (standard = {}) => {
  const code = String(standard.code || '').trim();
  const name = String(standard.name || standard.description || '').trim();
  if (code && name) return `${code} — ${name}`;
  return code || name;
};

const searchText = (standard = {}) => [
  standard.code,
  standard.name,
  standard.description
].filter(Boolean).join(' ').toLowerCase();

const EMPTY_LIST = [];
const EMPTY_IDS = new Set();
const EMPTY_CODES = new Set();

/**
 * One standards selector for every question editor. Lists the class's
 * standards with the current unit first, offers a search box and a "No
 * standard" choice, and shows the code with a short description. Teacher-only.
 */
const StandardPicker = ({
  value = '',
  onChange,
  subjectId = '',
  gradeLevel = '',
  classId = '',
  academicYear = '',
  disabled = false,
  allowNone = true,
  id,
  ariaLabel
}) => {
  const { t } = useTranslation(['standards']);
  const [result, setResult] = useState({ key: '', list: [], status: 'loading' });
  const [unitResult, setUnitResult] = useState({ key: '', ids: EMPTY_IDS, codes: EMPTY_CODES });
  const [query, setQuery] = useState('');

  const requestKey = [subjectId, gradeLevel].join(':');
  const scopeKey = [classId, subjectId, academicYear || ''].join(':');

  useEffect(() => {
    let cancelled = false;
    const params = { isActive: true, limit: 500 };
    if (subjectId) params.subject = subjectId;
    if (gradeLevel) params.gradeLevel = gradeLevel;

    standardService.getStandards(params)
      .then((response) => {
        if (cancelled) return;
        const list = Array.isArray(response?.data?.standards) ? response.data.standards : [];
        setResult({ key: requestKey, list, status: 'ready' });
      })
      .catch(() => {
        if (cancelled) return;
        setResult({ key: requestKey, list: [], status: 'error' });
      });

    return () => { cancelled = true; };
  }, [requestKey, subjectId, gradeLevel]);

  // Optional hint: rank the current unit's standards first. This never blocks
  // the picker; if the unit lookup is unavailable the full library still lists.
  useEffect(() => {
    if (!classId || !subjectId) return undefined;
    let cancelled = false;
    curriculumLoopService.listUnits({ classId, subjectId, academicYear })
      .then((data) => {
        if (cancelled) return;
        const units = Array.isArray(data?.units) ? data.units : [];
        const current = units.find((unit) => unit.key && unit.key === data?.currentUnitKey) || null;
        const unitStandards = current?.standards || [];
        setUnitResult({
          key: scopeKey,
          ids: new Set(unitStandards.map((entry) => String(entry.id || '')).filter(Boolean)),
          codes: new Set(unitStandards.map((entry) => String(entry.code || '').toUpperCase()).filter(Boolean))
        });
      })
      .catch(() => {
        if (cancelled) return;
        setUnitResult({ key: scopeKey, ids: EMPTY_IDS, codes: EMPTY_CODES });
      });
    return () => { cancelled = true; };
  }, [classId, subjectId, academicYear, scopeKey]);

  const fresh = result.key === requestKey;
  const standards = fresh ? result.list : EMPTY_LIST;
  const status = fresh ? result.status : 'loading';
  const unitsFresh = unitResult.key === scopeKey;
  const currentIds = unitsFresh ? unitResult.ids : EMPTY_IDS;
  const currentCodes = unitsFresh ? unitResult.codes : EMPTY_CODES;

  const { currentOptions, otherOptions, selectedStandard, selectedMissing } = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matches = (standard) => !needle || searchText(standard).includes(needle);
    const selected = standards.find((standard) => String(standard._id) === String(value)) || null;
    const inCurrentUnit = (standard) => (
      (standard._id && currentIds.has(String(standard._id)))
      || currentCodes.has(String(standard.code || '').toUpperCase())
    );

    const current = [];
    const other = [];
    for (const standard of standards) {
      if (!matches(standard) && String(standard._id) !== String(value)) continue;
      if (inCurrentUnit(standard)) current.push(standard);
      else other.push(standard);
    }
    const byCode = (left, right) => String(left.code || '').localeCompare(String(right.code || ''));
    return {
      currentOptions: current.sort(byCode),
      otherOptions: other.sort(byCode),
      selectedStandard: selected,
      selectedMissing: !selected && String(value || '') !== ''
    };
  }, [standards, query, value, currentIds, currentCodes]);

  return (
    <div className="standard-picker">
      <input
        type="search"
        className="standard-picker__search"
        value={query}
        placeholder={t('standards:picker.searchPlaceholder')}
        disabled={disabled || status === 'loading'}
        onChange={(event) => setQuery(event.target.value)}
        aria-label={t('standards:picker.searchPlaceholder')}
      />
      <select
        id={id}
        className="standard-picker__select"
        value={String(value || '')}
        disabled={disabled || status === 'loading'}
        onChange={(event) => onChange?.(event.target.value)}
        aria-label={ariaLabel || t('standards:picker.selectLabel')}
      >
        {allowNone && <option value="">{t('standards:picker.noStandard')}</option>}
        {status === 'ready' && selectedMissing && <option value={value}>{value}</option>}
        {currentOptions.length > 0 && (
          <optgroup label={t('standards:picker.currentUnit')}>
            {currentOptions.map((standard) => (
              <option key={standard._id} value={String(standard._id)}>{labelFor(standard)}</option>
            ))}
          </optgroup>
        )}
        {otherOptions.length > 0 && (
          <optgroup label={t('standards:picker.allStandards')}>
            {otherOptions.map((standard) => (
              <option key={standard._id} value={String(standard._id)}>{labelFor(standard)}</option>
            ))}
          </optgroup>
        )}
      </select>
      {status === 'loading' && <p className="standard-picker__hint">{t('standards:picker.loading')}</p>}
      {status === 'error' && <p className="standard-picker__hint standard-picker__hint--error">{t('standards:picker.loadFailed')}</p>}
      {status === 'ready' && selectedStandard && (
        <p className="standard-picker__selected">{labelFor(selectedStandard)}</p>
      )}
    </div>
  );
};

export default StandardPicker;
