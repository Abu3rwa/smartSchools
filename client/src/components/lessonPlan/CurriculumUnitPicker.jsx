import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiStar } from 'react-icons/hi';
import curriculumLoopService from '../../services/curriculumLoopService';

const weekLabel = (unit) => {
  if (!unit?.startWeek) return '';
  return unit.startWeek === unit.endWeek
    ? `W${unit.startWeek}`
    : `W${unit.startWeek}-W${unit.endWeek}`;
};

const standardKey = (standard) => String(standard?.id || standard?.code || standard?.name || '');

/**
 * Optional lesson → curriculum unit link. The teacher chooses the unit, week
 * and planned lesson; nothing is applied to the lesson automatically.
 */
const CurriculumUnitPicker = ({
  classId,
  subjectId,
  academicYear,
  value,
  onChange,
  onPlannedLesson,
  onAddStandard,
}) => {
  const { t } = useTranslation(['lessonPlan']);
  const [result, setResult] = useState({ scopeKey: '', units: [], failed: false });

  const unitKey = value?.unitKey || '';
  const itemKey = value?.itemKey || '';
  const lessonKey = value?.lessonKey || '';
  const scopeKey = classId && subjectId ? `${classId}:${subjectId}:${academicYear || ''}` : '';

  useEffect(() => {
    if (!scopeKey) return undefined;
    let cancelled = false;
    curriculumLoopService
      .listUnits({ classId, subjectId, academicYear })
      .then((data) => {
        if (cancelled) return;
        setResult({ scopeKey, units: Array.isArray(data?.units) ? data.units : [], failed: false });
      })
      .catch(() => {
        if (cancelled) return;
        setResult({ scopeKey, units: [], failed: true });
      });
    return () => { cancelled = true; };
  }, [scopeKey, classId, subjectId, academicYear]);

  const scopeReady = result.scopeKey === scopeKey;
  const units = useMemo(() => (scopeReady ? result.units : []), [scopeReady, result.units]);
  const failed = scopeReady && result.failed;
  const loading = Boolean(scopeKey) && !scopeReady;

  const selectedUnit = useMemo(
    () => units.find((unit) => unit.key && unit.key === unitKey) || null,
    [units, unitKey]
  );
  const selectedItem = useMemo(
    () => (selectedUnit?.items || []).find((item) => item.itemKey && item.itemKey === itemKey) || null,
    [selectedUnit, itemKey]
  );

  const linkMissing = Boolean(unitKey) && !loading && !failed && units.length > 0 && !selectedUnit;

  const handleUnitChange = (nextUnitKey) => {
    onChange(nextUnitKey ? { unitKey: nextUnitKey, itemKey: null, lessonKey: null } : null);
  };

  const handleItemChange = (nextItemKey) => {
    if (!unitKey) return;
    onChange({ unitKey, itemKey: nextItemKey || null, lessonKey: null });
  };

  const handleLessonChange = (nextLessonKey) => {
    const lesson = (selectedItem?.plannedLessons || []).find((entry) => entry.lessonKey === nextLessonKey);
    if (lesson) onPlannedLesson?.(lesson);
    onChange({ unitKey, itemKey: itemKey || null, lessonKey: nextLessonKey || null });
  };

  return (
    <div className="lesson-unit-picker">
      <div className="lesson-unit-picker-header">
        <h4>{t('lessonPlan:unitLink.title')}</h4>
        <p>{t('lessonPlan:unitLink.hint')}</p>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label>{t('lessonPlan:unitLink.unit')}</label>
          <select value={unitKey} onChange={(e) => handleUnitChange(e.target.value)} disabled={loading || !classId || !subjectId}>
            <option value="">{t('lessonPlan:unitLink.none')}</option>
            {units.map((unit) => (
              <option key={unit.key} value={unit.key} disabled={!unit.key}>
                {unit.title}{weekLabel(unit) ? ` (${weekLabel(unit)})` : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label>{t('lessonPlan:unitLink.week')}</label>
          <select value={itemKey} onChange={(e) => handleItemChange(e.target.value)} disabled={!selectedUnit}>
            <option value="">{t('lessonPlan:unitLink.anyWeek')}</option>
            {(selectedUnit?.items || []).map((item) => (
              <option key={item.itemKey} value={item.itemKey} disabled={!item.itemKey}>
                {item.title}{item.startWeek ? ` (W${item.startWeek})` : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label>{t('lessonPlan:unitLink.lesson')}</label>
          <select value={lessonKey} onChange={(e) => handleLessonChange(e.target.value)} disabled={!selectedItem}>
            <option value="">{t('lessonPlan:unitLink.noLesson')}</option>
            {(selectedItem?.plannedLessons || []).map((lesson) => (
              <option key={lesson.lessonKey} value={lesson.lessonKey} disabled={!lesson.lessonKey}>
                {lesson.title || lesson.lessonKey}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading && <p className="lesson-unit-picker-note">{t('lessonPlan:unitLink.loading')}</p>}
      {failed && <p className="lesson-unit-picker-note is-error">{t('lessonPlan:unitLink.loadFailed')}</p>}
      {!loading && !failed && classId && subjectId && units.length === 0 && (
        <p className="lesson-unit-picker-note">{t('lessonPlan:unitLink.noMap')}</p>
      )}
      {linkMissing && <p className="lesson-unit-picker-note is-error">{t('lessonPlan:unitLink.unitMissing')}</p>}

      {selectedUnit?.standards?.length > 0 && (
        <div className="lesson-unit-standards">
          <span>{t('lessonPlan:unitLink.standardsHint')}</span>
          <div className="lesson-unit-standard-chips">
            {selectedUnit.standards.map((standard) => (
              <button
                key={standardKey(standard)}
                type="button"
                className={`standard-chip${standard.isPriority ? ' is-priority' : ''}`}
                onClick={() => onAddStandard?.(standard)}
              >
                {standard.isPriority && <HiStar aria-hidden="true" />}
                {standard.code || standard.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default CurriculumUnitPicker;
