import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  HiChevronDown,
  HiOutlineDocumentDuplicate,
  HiOutlineDownload,
  HiOutlinePencil,
  HiOutlineTrash,
  HiStar,
} from 'react-icons/hi';
import { countLabel } from '../../../../utils/countText';
import {
  buildWorkflowActions,
  formatCurriculumDate,
  formatCurriculumDateSpan,
  getStatusClassName,
  itemDateSpan,
  itemWeekSpan,
  summarizeMap,
  summarizeSection,
} from '../utils/curriculumPresentation';
import UnitHubDrawer from './unitHub/UnitHubDrawer';

const ITEM_LIST_FIELDS = [
  { key: 'learningObjectives', labelKey: 'shared.learningObjectives' },
  { key: 'essentialQuestions', labelKey: 'shared.essentialQuestions' },
  { key: 'activitiesResources', labelKey: 'shared.activitiesResources' },
  { key: 'performanceTasks', labelKey: 'shared.performanceTasks' },
];

const listOf = (value) => (Array.isArray(value) ? value.filter((entry) => String(entry || '').trim()) : []);

const sectionKeyOf = (section, index) => String(section._id || section.unitKey || `section-${index}`);

const weekSpanText = (span, t) => {
  if (!span) return '';
  if (span.start === span.end) return t('curriculumLoop:hub.weekSingle', { week: span.start });
  return t('curriculumLoop:hub.weekRange', { start: span.start, end: span.end });
};

const StandardChips = ({ standards, t, compact = false }) => {
  const list = Array.isArray(standards) ? standards.filter((standard) => standard?.code || standard?.title) : [];
  if (list.length === 0) return null;
  return (
    <span className={`readonly-standard-chips${compact ? ' is-compact' : ''}`}>
      {list.map((standard, standardIndex) => (
        <span
          key={`${standard.code || standard.title}-${standardIndex}`}
          className={`standard-chip${standard.isPriority ? ' is-priority' : ''}`}
          title={standard.description || standard.title || undefined}
        >
          {standard.isPriority && (
            <HiStar
              aria-label={t('curriculumLoop:priority.marked')}
              title={t('curriculumLoop:priority.marked')}
            />
          )}
          <bdi>{standard.code || standard.title}</bdi>
        </span>
      ))}
    </span>
  );
};

const WeekCard = ({ item, t, locale }) => {
  const weekText = weekSpanText(itemWeekSpan(item), t);
  const dateText = formatCurriculumDateSpan(itemDateSpan(item), locale);
  const lessons = Array.isArray(item.plannedLessons) ? item.plannedLessons : [];
  const skills = listOf(item.skills);
  const listFields = ITEM_LIST_FIELDS
    .map((field) => ({ ...field, values: listOf(item[field.key]) }))
    .filter((field) => field.values.length > 0);
  const hasStandards = Array.isArray(item.standards) && item.standards.length > 0;

  return (
    <li className="week-card">
      <div className="week-card-head">
        {weekText && <span className="week-badge">{weekText}</span>}
        <h4>{item.title}</h4>
        {dateText && <span className="week-card-dates">{dateText}</span>}
      </div>

      {hasStandards
        ? <StandardChips standards={item.standards} t={t} />
        : <p className="week-card-empty">{t('maps.detail.noStandards')}</p>}

      {lessons.length > 0 && (
        <div className="week-field">
          <h5>{t('maps.detail.plannedLessons')}</h5>
          <ol className="lesson-list">
            {lessons.map((lesson, lessonIndex) => (
              <li key={lesson.lessonKey || `${lesson.title}-${lessonIndex}`}>
                {lesson.date && <span className="lesson-date">{formatCurriculumDate(lesson.date, locale)}</span>}
                <span className="lesson-title">{lesson.title}</span>
                <StandardChips standards={lesson.standards} t={t} compact />
              </li>
            ))}
          </ol>
        </div>
      )}

      {skills.length > 0 && (
        <div className="week-field">
          <h5>{t('shared.skills')}</h5>
          <ul className="skill-pills">
            {skills.map((skill, skillIndex) => <li key={`${skill}-${skillIndex}`}>{skill}</li>)}
          </ul>
        </div>
      )}

      {listFields.length > 0 && (
        <div className="week-field-grid">
          {listFields.map((field) => (
            <div key={field.key} className="week-field">
              <h5>{t(field.labelKey)}</h5>
              <ul className="week-field-list">
                {field.values.map((value, valueIndex) => <li key={`${field.key}-${valueIndex}`}>{value}</li>)}
              </ul>
            </div>
          ))}
        </div>
      )}

      {item.notes && (
        <div className="week-field">
          <h5>{t('shared.notes')}</h5>
          <p className="week-card-notes">{item.notes}</p>
        </div>
      )}
    </li>
  );
};

const CurriculumMapDetailPanel = ({
  map,
  history,
  onEditMap,
  onDownloadMap,
  onTransition,
  onAddComment,
  onCreateVersion,
  onDeleteMap,
  canEditMap,
  canReviewMap,
  canPublishMap,
  canDeleteMap,
  transitionLoading,
  hasCurriculumLoop = false,
}) => {
  const { t, i18n } = useTranslation(['curriculum', 'curriculumLoop']);
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const [transitionNote, setTransitionNote] = useState('');
  const [hubUnit, setHubUnit] = useState(null);
  const [expanded, setExpanded] = useState({ mapId: null, keys: [] });
  const [commentForm, setCommentForm] = useState({
    targetType: 'map',
    sectionId: '',
    itemId: '',
    fieldKey: '',
    commentType: 'comment',
    message: '',
  });

  const sections = Array.isArray(map?.sections) ? map.sections : [];
  const workflowActions = useMemo(
    () => buildWorkflowActions({ map, canReview: canReviewMap, canPublish: canPublishMap, canEdit: canEditMap }),
    [map, canEditMap, canPublishMap, canReviewMap]
  );
  const hubScope = useMemo(() => ({
    classId: String(map?.classId?._id || map?.classId || ''),
    subjectId: String(map?.subject?._id || map?.subject || ''),
    academicYear: map?.academicYear || '',
  }), [map?.classId, map?.subject, map?.academicYear]);
  const mapSummary = useMemo(() => summarizeMap(map), [map]);

  if (!map) {
    return (
      <div className="curriculum-map-detail-panel">
        <p className="empty-hint">{t('maps.detail.empty')}</p>
      </div>
    );
  }

  const currentSectionIndex = sections.findIndex((section) => map.currentUnitKey && section.unitKey === map.currentUnitKey);
  const defaultOpenIndex = currentSectionIndex >= 0 ? currentSectionIndex : 0;
  const defaultExpandedKeys = sections[defaultOpenIndex] ? [sectionKeyOf(sections[defaultOpenIndex], defaultOpenIndex)] : [];
  const expandedKeys = expanded.mapId === map._id ? expanded.keys : defaultExpandedKeys;
  const allSectionKeys = sections.map(sectionKeyOf);
  const allExpanded = allSectionKeys.length > 0 && allSectionKeys.every((key) => expandedKeys.includes(key));
  const toggleSection = (key) => {
    setExpanded({
      mapId: map._id,
      keys: expandedKeys.includes(key) ? expandedKeys.filter((entry) => entry !== key) : [...expandedKeys, key],
    });
  };
  const reviewComments = history?.reviewComments || [];
  const historyEntries = [...(history?.workflowHistory || []), ...(history?.auditTrail || [])]
    .sort((left, right) => new Date(right.at || right.createdAt) - new Date(left.at || left.createdAt))
    .slice(0, 40);
  const stats = [
    { key: 'units', value: mapSummary.unitCount },
    { key: 'weeks', value: mapSummary.weekCount },
    { key: 'lessons', value: mapSummary.lessonCount },
    { key: 'standards', value: mapSummary.standardCount },
  ];

  return (
    <div className="curriculum-map-detail-panel">
      <header className="map-detail-hero">
        <div className="map-detail-title">
          <div className="map-detail-title-row">
            <h2>{map.title}</h2>
            <span className={getStatusClassName(map.status)}>
              {t(`status.${map.status}`, { defaultValue: map.status })}
            </span>
          </div>
          <ul className="map-detail-meta">
            {map.academicYear && <li>{map.academicYear}</li>}
            <li>{map.classId?.name || t('shared.gradeFallback', { grade: map.grade || '' })}</li>
            {map.subject?.name && <li>{map.subject.name}</li>}
          </ul>
        </div>

        <div className="detail-actions-row">
          {canEditMap && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onEditMap(map)}>
              <HiOutlinePencil aria-hidden="true" /> {t('shared.edit')}
            </button>
          )}
          {canEditMap && map.status === 'published' && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onCreateVersion(map)}>
              <HiOutlineDocumentDuplicate aria-hidden="true" /> {t('maps.detail.newVersion')}
            </button>
          )}
          <div className="map-export-group" role="group" aria-label={t('maps.detail.export')}>
            <HiOutlineDownload className="map-export-icon" aria-hidden="true" />
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onDownloadMap(map._id, 'csv')}>{t('maps.detail.exportCsv')}</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onDownloadMap(map._id, 'pdf')}>{t('maps.detail.exportPdf')}</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onDownloadMap(map._id, 'html')}>{t('maps.detail.printableHtml')}</button>
          </div>
          {canDeleteMap && (
            <button type="button" className="btn btn-sm danger-button" onClick={() => onDeleteMap(map)}>
              <HiOutlineTrash aria-hidden="true" /> {t('shared.delete')}
            </button>
          )}
        </div>
      </header>

      <dl className="map-detail-stats">
        {stats.map((stat) => (
          <div key={stat.key}>
            <dt>{t(`maps.detail.stats.${stat.key}`)}</dt>
            <dd>{stat.value}</dd>
          </div>
        ))}
      </dl>

      {workflowActions.length > 0 && (
        <div className="workflow-action-bar">
          <h3>{t('maps.detail.workflowTitle')}</h3>
          <textarea
            aria-label={t('workflow.notePlaceholder')}
            placeholder={t('workflow.notePlaceholder')}
            value={transitionNote}
            onChange={(event) => setTransitionNote(event.target.value)}
          />
          <div className="workflow-buttons">
            {workflowActions.map((action) => (
              <button
                key={action.key}
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={transitionLoading}
                onClick={() => onTransition(map, action.key, transitionNote)}
              >
                {t(action.labelKey)}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="map-units-toolbar">
        <h3>{t('maps.detail.unitsTitle')}</h3>
        {sections.length > 1 && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setExpanded({ mapId: map._id, keys: allExpanded ? [] : allSectionKeys })}
          >
            {allExpanded ? t('maps.detail.collapseAll') : t('maps.detail.expandAll')}
          </button>
        )}
      </div>

      <div className="map-sections-readonly">
        {sections.length === 0 && <p className="empty-hint">{t('maps.detail.noUnits')}</p>}
        {sections.map((section, sectionIndex) => {
          const sectionKey = sectionKeyOf(section, sectionIndex);
          const isOpen = expandedKeys.includes(sectionKey);
          const isCurrent = Boolean(map.currentUnitKey) && section.unitKey === map.currentUnitKey;
          const summary = summarizeSection(section);
          const bodyId = `curriculum-unit-${map._id}-${sectionIndex}`;
          const metaParts = [
            weekSpanText(summary.weekSpan, t),
            formatCurriculumDateSpan(summary.dateSpan, locale),
            summary.lessonCount > 0 ? countLabel(t, 'maps.detail.counts.lessons', summary.lessonCount) : '',
            countLabel(t, 'maps.detail.counts.standards', summary.standardCount),
          ].filter(Boolean);

          return (
            <section key={sectionKey} className={`readonly-section-card${isCurrent ? ' is-current' : ''}`}>
              <div className="readonly-section-header">
                <button
                  type="button"
                  className="unit-toggle"
                  aria-expanded={isOpen}
                  aria-controls={bodyId}
                  onClick={() => toggleSection(sectionKey)}
                >
                  <HiChevronDown className="unit-toggle-icon" aria-hidden="true" />
                  <span className="unit-toggle-text">
                    <span className="unit-toggle-title">{section.title}</span>
                    <span className="unit-toggle-meta">{metaParts.join(' · ')}</span>
                  </span>
                </button>
                <div className="unit-header-side">
                  {isCurrent && <span className="current-unit-tag">{t('maps.detail.currentUnit')}</span>}
                  {hasCurriculumLoop && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setHubUnit({ unitKey: section.unitKey, title: section.title })}
                    >
                      {t('curriculumLoop:hub.open')}
                    </button>
                  )}
                </div>
              </div>
              {isOpen && (
                <ol id={bodyId} className="week-card-list">
                  {(section.items || []).map((item, itemIndex) => (
                    <WeekCard key={item._id || `${item.title}-${itemIndex}`} item={item} t={t} locale={locale} />
                  ))}
                </ol>
              )}
            </section>
          );
        })}
      </div>

      <details className="review-comments-panel">
        <summary>
          <h3>{t('comments.title')}</h3>
          <span className="summary-count">{reviewComments.length}</span>
        </summary>
        <div className="collapsible-body">
          <div className="comment-form-grid">
            <select
              aria-label={t('maps.detail.commentTarget')}
              value={commentForm.targetType}
              onChange={(event) => setCommentForm((prev) => ({ ...prev, targetType: event.target.value }))}
            >
              <option value="map">{t('comments.targetTypes.map')}</option>
              <option value="section">{t('comments.targetTypes.section')}</option>
              <option value="item">{t('comments.targetTypes.item')}</option>
            </select>
            <select
              aria-label={t('maps.detail.commentType')}
              value={commentForm.commentType}
              onChange={(event) => setCommentForm((prev) => ({ ...prev, commentType: event.target.value }))}
            >
              <option value="comment">{t('comments.types.comment')}</option>
              <option value="revision_request">{t('comments.types.revision_request')}</option>
              <option value="approval_note">{t('comments.types.approval_note')}</option>
              <option value="rejection_note">{t('comments.types.rejection_note')}</option>
            </select>
            {commentForm.targetType !== 'map' && (
              <select
                aria-label={t('comments.selectSection')}
                value={commentForm.sectionId}
                onChange={(event) => setCommentForm((prev) => ({ ...prev, sectionId: event.target.value, itemId: '' }))}
              >
                <option value="">{t('comments.selectSection')}</option>
                {sections.map((section) => (
                  <option key={section._id || section.title} value={section._id || ''}>{section.title}</option>
                ))}
              </select>
            )}
            {commentForm.targetType === 'item' && (
              <select
                aria-label={t('comments.selectItem')}
                value={commentForm.itemId}
                onChange={(event) => setCommentForm((prev) => ({ ...prev, itemId: event.target.value }))}
              >
                <option value="">{t('comments.selectItem')}</option>
                {sections
                  .find((section) => String(section._id || '') === String(commentForm.sectionId || ''))
                  ?.items?.map((item) => (
                    <option key={item._id || item.title} value={item._id || ''}>{item.title}</option>
                  ))}
              </select>
            )}
          </div>
          <textarea
            aria-label={t('comments.placeholder')}
            placeholder={t('comments.placeholder')}
            value={commentForm.message}
            onChange={(event) => setCommentForm((prev) => ({ ...prev, message: event.target.value }))}
          />
          <div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                if (!commentForm.message.trim()) return;
                await onAddComment(map, commentForm);
                setCommentForm((prev) => ({ ...prev, message: '' }));
              }}
            >
              {t('comments.add')}
            </button>
          </div>

          <div className="comments-list">
            {reviewComments.map((comment) => (
              <article key={comment._id} className="comment-card">
                <p>{comment.message}</p>
                <small>
                  {t(`comments.types.${comment.commentType}`, { defaultValue: comment.commentType })}
                  {' • '}
                  {new Date(comment.createdAt).toLocaleString(locale)}
                </small>
              </article>
            ))}
            {reviewComments.length === 0 && <p className="empty-hint">{t('comments.empty')}</p>}
          </div>
        </div>
      </details>

      <details className="history-panel">
        <summary>
          <h3>{t('history.title')}</h3>
          <span className="summary-count">{historyEntries.length}</span>
        </summary>
        <div className="collapsible-body">
          {historyEntries.length === 0 && <p className="empty-hint">{t('history.empty')}</p>}
          {historyEntries.length > 0 && (
            <ul>
              {historyEntries.map((entry, index) => (
                <li key={`${entry.action}-${index}`}>
                  <strong>{t(`workflow.actions.${entry.action}`, { defaultValue: entry.action })}</strong>
                  {entry.message ? ` — ${entry.message}` : ''}
                  {' '}
                  <small>{new Date(entry.at || entry.createdAt).toLocaleString(locale)}</small>
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>

      <UnitHubDrawer
        open={Boolean(hubUnit)}
        onClose={() => setHubUnit(null)}
        classId={hubScope.classId}
        subjectId={hubScope.subjectId}
        academicYear={hubScope.academicYear}
        unit={hubUnit}
      />
    </div>
  );
};

export default CurriculumMapDetailPanel;
