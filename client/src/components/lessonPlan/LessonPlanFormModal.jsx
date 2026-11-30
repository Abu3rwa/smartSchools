/**
 * Shared create/edit lesson plan modal.
 * Used by both Admin and Teacher lesson plan pages.
 */
import { useRef, useState } from 'react';
import lessonService from '../../services/lessonService';
import { useDispatch, useSelector } from 'react-redux';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { HiOutlineDocumentText, HiOutlineCheckCircle, HiOutlineCloudUpload, HiOutlineLightningBolt } from 'react-icons/hi';
import AISuggestButton from './AISuggestButton.jsx';
import StandardsSuggester from './StandardsSuggester.jsx';
import CurriculumUnitPicker from './CurriculumUnitPicker.jsx';
import { buildLessonPayload } from './lessonPlanConstants.js';
import { selectHasFeature } from '../../store/slices/schoolFeaturesSlice';
import { AI_LANGUAGE_OPTIONS } from '../../constants/aiLanguages';
import { buildRequestedLanguages } from '../../constants/aiLanguages';
import { useTranslation } from 'react-i18next';
import { extractPdf, suggestField } from '../../store/slices/lessonSlice';

const LessonPlanFormModal = ({
  open,
  onClose,
  editingId,
  formData,
  setFormData,
  classes,
  subjects,
  academicYear,
  onSubmit,
  onGenerateSection,
  generatingSection,
  generatedStandards = [],
}) => {
  const { t } = useTranslation(['lessonPlan']);
  const dispatch = useDispatch();
  const hasCurriculumLoop = useSelector((state) => selectHasFeature(state, 'curriculumLoop'));
  const [extracting, setExtracting] = useState(false);
  const [extractProgress, setExtractProgress] = useState(0);
  const [suggestingTitle, setSuggestingTitle] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);
  const csvInputRef = useRef(null);

  if (!open) return null;

  const canImportCsv = Boolean(formData.date && formData.classId && formData.subjectId);

  const handleCsvFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) {
      toast.error(t('lessonPlan:import.notCsv'));
      return;
    }
    if (file.size > 900 * 1024) {
      toast.error(t('lessonPlan:import.tooLarge'));
      return;
    }
    setImportingCsv(true);
    try {
      const { fields, warnings } = await lessonService.parseImportToForm(await file.text());
      setFormData((prev) => ({
        ...prev,
        ...fields,
        stages: fields.stages?.length ? fields.stages : prev.stages,
        manualStandards: fields.manualStandards?.length ? fields.manualStandards : prev.manualStandards,
      }));
      toast.success(t('lessonPlan:import.formLoaded'));
      (warnings || []).forEach((w) => toast(w));
    } catch (error) {
      toast.error(error.response?.data?.message || t('lessonPlan:import.failed'));
    } finally {
      setImportingCsv(false);
    }
  };

  const handleStageChange = (index, field, value) => {
    const next = formData.stages.map((s, i) =>
      i === index ? { ...s, [field]: value } : s
    );
    setFormData({ ...formData, stages: next });
  };

  const handleIdentityChange = (field, value) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: value };
      if (hasCurriculumLoop && String(prev[field] || '') !== String(value || '')) {
        // A new class/subject means a different map; drop the old link.
        next.curriculumLink = editingId ? null : undefined;
      }
      return next;
    });
  };

  const handleAddUnitStandard = (standard) => {
    const code = String(standard?.code || '').trim();
    const name = String(standard?.name || '').trim();
    if (!code && !name) return;
    const exists = (formData.manualStandards || []).some((entry) => {
      const entryCode = String(entry?.code || '').trim().toUpperCase();
      if (code && entryCode) return entryCode === code.toUpperCase();
      return Boolean(name) && String(entry?.name || '').trim() === name;
    });
    if (exists) {
      toast(t('lessonPlan:unitLink.alreadyAdded', { code: code || name }));
      return;
    }
    setFormData((prev) => ({
      ...prev,
      manualStandards: [
        ...(prev.manualStandards || []),
        { code, name, description: String(standard?.description || '') },
      ],
    }));
  };

  const handlePlannedLesson = (plannedLesson) => {
    setFormData((prev) => {
      const next = { ...prev };
      if (!String(prev.title || '').trim() && plannedLesson?.title) {
        next.title = plannedLesson.title;
      }
      if (!prev.date && plannedLesson?.date) {
        const plannedDate = new Date(plannedLesson.date);
        if (!Number.isNaN(plannedDate.getTime())) {
          next.date = format(plannedDate, 'yyyy-MM-dd');
        }
      }
      return next;
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit(buildLessonPayload(formData));
  };

  const handleExtractPdf = async () => {
    if (!formData.materialFile) return;
    setExtracting(true);
    setExtractProgress(10);
    const progressTimer = setInterval(() => {
      setExtractProgress((prev) => (prev < 85 ? prev + Math.random() * 15 : prev));
    }, 400);
    try {
      const result = await dispatch(extractPdf(formData.materialFile)).unwrap();
      clearInterval(progressTimer);
      setExtractProgress(100);
      setFormData({
        ...formData,
        extractedMaterialText: result.extractedText || '',
        materialFile: null,
      });
    } catch (err) {
      clearInterval(progressTimer);
      setExtractProgress(0);
      toast.error(err?.message || t('lessonPlan:teacherForm.aiContext.extractFailed', { defaultValue: 'Failed to extract PDF. Please try again.' }));
    } finally {
      setTimeout(() => {
        setExtracting(false);
        setExtractProgress(0);
      }, 600);
    }
  };

  const handleSuggestTitleFromFile = async () => {
    if (!formData.extractedMaterialText || !formData.subjectId || !formData.classId) return;
    setSuggestingTitle(true);
    try {
      const langs = buildRequestedLanguages(formData.aiPrimaryLanguage || 'en', formData.aiSecondaryLanguage || '');
      const result = await dispatch(suggestField({
        field: 'title',
        currentValue: '',
        subjectId: formData.subjectId,
        classId: formData.classId,
        contextText: formData.contextText ?? '',
        extractedMaterialText: formData.extractedMaterialText,
        requestedLanguages: langs.length > 0 ? langs : ['en'],
      })).unwrap();
      if (result.suggestion) {
        setFormData({ ...formData, title: result.suggestion });
      }
    } catch (_err) {
      // handled by Redux
    } finally {
      setSuggestingTitle(false);
    }
  };

  const getExtractionStatus = () => {
    if (extracting) {
      return {
        label: t('lessonPlan:teacherForm.aiContext.statusExtracting'),
        icon: <HiOutlineLightningBolt size={16} className="spin-pulse" />,
        className: 'status-extracting'
      };
    }
    if (formData.materialFile && !formData.extractedMaterialText) {
      return {
        label: t('lessonPlan:teacherForm.aiContext.statusPending'),
        icon: <HiOutlineCloudUpload size={16} />,
        className: 'status-pending'
      };
    }
    if (formData.extractedMaterialText) {
      return {
        label: t('lessonPlan:teacherForm.aiContext.statusExtracted'),
        icon: <HiOutlineCheckCircle size={16} color="#10b981" />,
        className: 'status-success'
      };
    }
    return {
      label: t('lessonPlan:teacherForm.aiContext.statusNone'),
      icon: <HiOutlineDocumentText size={16} color="#94a3b8" />,
      className: 'status-none'
    };
  };

  const extractionStatus = getExtractionStatus();

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal modal-lg lesson-plan-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3>
            {editingId
              ? t('lessonPlan:teacherForm.title.edit')
              : t('lessonPlan:teacherForm.title.create')}
          </h3>
          <button type="button" className="modal-close" onClick={onClose}>
            &times;
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body lesson-plan-form">
            <div className="form-row">
              <div className="form-group">
                <label>{t('lessonPlan:teacherForm.fields.date')} *</label>
                <input
                  type="date"
                  value={formData.date}
                  onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>{t('lessonPlan:teacherForm.fields.class')} *</label>
                <select
                  value={formData.classId}
                  onChange={(e) => handleIdentityChange('classId', e.target.value)}
                  required
                >
                  <option value="">{t('lessonPlan:teacherForm.select.selectClass')}</option>
                  {classes.map((cls) => (
                    <option key={cls._id} value={cls._id}>{cls.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>{t('lessonPlan:teacherForm.fields.subject')} *</label>
                <select
                  value={formData.subjectId}
                  onChange={(e) => handleIdentityChange('subjectId', e.target.value)}
                  required
                >
                  <option value="">{t('lessonPlan:teacherForm.select.selectSubject')}</option>
                  {subjects.map((sub) => (
                    <option key={sub._id} value={sub._id}>{sub.name}</option>
                  ))}
                </select>
              </div>
            </div>

            {hasCurriculumLoop && (
              <CurriculumUnitPicker
                classId={formData.classId}
                subjectId={formData.subjectId}
                academicYear={academicYear}
                value={formData.curriculumLink}
                onChange={(link) => setFormData((prev) => ({ ...prev, curriculumLink: link }))}
                onPlannedLesson={handlePlannedLesson}
                onAddStandard={handleAddUnitStandard}
              />
            )}

            {!editingId && (
              <div style={{ padding: '12px 16px', background: 'var(--bg-secondary)', borderRadius: '8px', marginBottom: '16px', border: '1px solid var(--border-color)', display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                <div>
                  <h4 style={{ margin: '0 0 4px 0', fontSize: '14px' }}>{t('lessonPlan:import.formTitle')}</h4>
                  <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>
                    {canImportCsv ? t('lessonPlan:import.formHint') : t('lessonPlan:import.formSelectFirst')}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => lessonService.downloadImportTemplate().catch(() => toast.error(t('lessonPlan:import.failed')))}>
                    {t('lessonPlan:import.downloadTemplate')}
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" disabled={!canImportCsv || importingCsv} onClick={() => csvInputRef.current?.click()}>
                    {importingCsv ? t('lessonPlan:import.previewing') : t('lessonPlan:import.chooseFile')}
                  </button>
                  <input ref={csvInputRef} type="file" accept=".csv,text/csv" hidden onChange={handleCsvFile} />
                </div>
              </div>
            )}

            <div className="ai-context-section" style={{ padding: '16px', background: 'var(--bg-secondary)', borderRadius: '8px', marginBottom: '16px', border: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                <div>
                  <h4 style={{ margin: '0 0 4px 0', fontSize: '14px', color: 'var(--text-primary)' }}>{t('lessonPlan:teacherForm.aiContext.title')}</h4>
                  <p style={{ margin: '0', fontSize: '12px', color: 'var(--text-muted)' }}>{t('lessonPlan:teacherForm.aiContext.description')}</p>
                </div>
                <div style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: '6px', 
                  padding: '4px 10px', 
                  borderRadius: '20px', 
                  fontSize: '11px', 
                  fontWeight: '500',
                  background: extracting ? 'var(--bg-tertiary)' : formData.extractedMaterialText ? 'var(--badge-approved-bg)' : 'var(--bg-tertiary)',
                  color: extracting ? 'var(--text-primary)' : formData.extractedMaterialText ? 'var(--badge-approved-text)' : 'var(--text-muted)',
                  border: extracting ? '1px solid var(--primary)' : formData.extractedMaterialText ? '1px solid var(--status-success)' : '1px solid var(--border-color)'
                }}>
                  {extractionStatus.icon}
                  {extractionStatus.label}
                </div>
              </div>
              
              <div className="form-group">
                <label>{t('lessonPlan:teacherForm.aiContext.extraNotes')}</label>
                <textarea
                  rows={2}
                  value={formData.contextText || ''}
                  onChange={(e) => setFormData({ ...formData, contextText: e.target.value })}
                  placeholder={t('lessonPlan:teacherForm.aiContext.extraNotesPlaceholder')}
                />
              </div>
              <div className="form-group">
                <label>{t('lessonPlan:teacherForm.aiContext.uploadPdf')}</label>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <input
                    type="file"
                    accept="application/pdf"
                    style={{ flex: 1 }}
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        setFormData({ ...formData, materialFile: e.target.files[0], extractedMaterialText: '' });
                      } else {
                        setFormData({ ...formData, materialFile: null });
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!formData.materialFile || extracting}
                    onClick={handleExtractPdf}
                    style={{ whiteSpace: 'nowrap', minWidth: '120px', display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center' }}
                  >
                    {extracting ? (
                      <>
                        <span className="spinner-small" />
                        {t('lessonPlan:teacherForm.aiContext.extracting')}
                      </>
                    ) : (
                      <>
                        <HiOutlineLightningBolt size={16} />
                        {t('lessonPlan:teacherForm.aiContext.extractBtn')}
                      </>
                    )}
                  </button>
                </div>
                {/* Progress bar */}
                {extracting && (
                  <div style={{ marginTop: '8px' }}>
                    <div style={{
                      height: '6px',
                      borderRadius: '3px',
                      background: 'var(--bg-tertiary)',
                      overflow: 'hidden',
                    }}>
                      <div style={{
                        height: '100%',
                        width: `${extractProgress}%`,
                        background: 'linear-gradient(90deg, var(--primary), var(--primary-hover, var(--primary)))',
                        borderRadius: '3px',
                        transition: 'width 0.3s ease',
                      }} />
                    </div>
                    <p style={{ margin: '4px 0 0', fontSize: '11px', color: 'var(--text-muted)' }}>
                      {t('lessonPlan:teacherForm.aiContext.extractingHint')}
                    </p>
                  </div>
                )}
                {/* Extracted success + suggest title */}
                {formData.extractedMaterialText && !extracting && (
                  <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '12px', color: 'var(--status-success)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <HiOutlineCheckCircle size={14} />
                      {t('lessonPlan:teacherForm.aiContext.extractedReady')}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={suggestingTitle || !formData.subjectId || !formData.classId}
                      onClick={handleSuggestTitleFromFile}
                      style={{ fontSize: '12px', padding: '3px 10px', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      {suggestingTitle ? (
                        <>
                          <span className="spinner-small" />
                          {t('lessonPlan:teacherForm.aiContext.suggestingTitle')}
                        </>
                      ) : (
                        t('lessonPlan:teacherForm.aiContext.suggestTitleFromFile')
                      )}
                    </button>
                    {(!formData.subjectId || !formData.classId) && (
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                        {t('lessonPlan:teacherForm.aiContext.selectClassSubjectHint', { defaultValue: 'Select class & subject, then use "Generate from File & Title" below.' })}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>{t('lessonPlan:teacherForm.fields.primaryAiLanguage')}</label>
                <select
                  value={formData.aiPrimaryLanguage || 'en'}
                  onChange={(e) => {
                    const nextPrimary = e.target.value || 'en';
                    const shouldResetSecondary = nextPrimary === (formData.aiSecondaryLanguage || '');
                    setFormData({
                      ...formData,
                      aiPrimaryLanguage: nextPrimary,
                      aiSecondaryLanguage: shouldResetSecondary ? '' : (formData.aiSecondaryLanguage || ''),
                    });
                  }}
                >
                  {AI_LANGUAGE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>{t('lessonPlan:teacherForm.fields.secondaryAiLanguageOptional')}</label>
                <select
                  value={formData.aiSecondaryLanguage || ''}
                  onChange={(e) => setFormData({ ...formData, aiSecondaryLanguage: e.target.value || '' })}
                >
                  <option value="">{t('lessonPlan:teacherForm.select.none')}</option>
                  {AI_LANGUAGE_OPTIONS
                    .filter((option) => option.value !== (formData.aiPrimaryLanguage || 'en'))
                    .map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                </select>
              </div>
            </div>

            <div className="form-group form-group-with-suggest">
              <div>
                <label>{t('lessonPlan:teacherForm.fields.title')} *</label>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder={t('lessonPlan:teacherForm.placeholders.title')}
                  required
                />
              </div>
              <AISuggestButton
                field="title"
                currentValue={formData.title}
                subjectId={formData.subjectId}
                classId={formData.classId}
                aiPrimaryLanguage={formData.aiPrimaryLanguage || 'en'}
                aiSecondaryLanguage={formData.aiSecondaryLanguage || ''}
                contextText={formData.contextText}
                extractedMaterialText={formData.extractedMaterialText}
                lessonPlanId={editingId}
                onSuggestion={(s) => setFormData({ ...formData, title: s })}
              />
            </div>

            <button
              type="button"
              className="btn btn-secondary generate-from-title-btn"
              onClick={() => onGenerateSection(formData)}
              disabled={
                generatingSection ||
                !formData.classId ||
                !formData.subjectId ||
                !formData.title?.trim()
              }
            >
              {generatingSection ? (
                <>
                  <span className="spinner-small" />
                  {t('lessonPlan:teacherForm.actions.generating')}
                </>
              ) : formData.extractedMaterialText ? (
                <>
                  <HiOutlineLightningBolt size={16} />
                  {t('lessonPlan:teacherForm.actions.generateFromFile', { defaultValue: 'Generate from File & Title' })}
                </>
              ) : (
                <>{t('lessonPlan:teacherForm.actions.generateFromTitle')}</>
              )}
            </button>

            <div className="form-group form-group-with-suggest">
              <label>{t('lessonPlan:teacherForm.fields.summary')}</label>
              <textarea
                rows={4}
                value={formData.summary}
                onChange={(e) => setFormData({ ...formData, summary: e.target.value })}
                placeholder={t('lessonPlan:teacherForm.placeholders.summary')}
              />
              <AISuggestButton
                field="summary"
                currentValue={formData.summary}
                subjectId={formData.subjectId}
                classId={formData.classId}
                aiPrimaryLanguage={formData.aiPrimaryLanguage || 'en'}
                aiSecondaryLanguage={formData.aiSecondaryLanguage || ''}
                title={formData.title}
                contextText={formData.contextText}
                extractedMaterialText={formData.extractedMaterialText}
                lessonPlanId={editingId}
                onSuggestion={(s) => setFormData({ ...formData, summary: s })}
              />
            </div>

            <div className="form-group form-group-with-suggest">
              <label>{t('lessonPlan:teacherForm.fields.description')}</label>
              <textarea
                rows={6}
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder={t('lessonPlan:teacherForm.placeholders.description')}
              />
              <AISuggestButton
                field="description"
                currentValue={formData.description}
                subjectId={formData.subjectId}
                classId={formData.classId}
                aiPrimaryLanguage={formData.aiPrimaryLanguage || 'en'}
                aiSecondaryLanguage={formData.aiSecondaryLanguage || ''}
                title={formData.title}
                summary={formData.summary}
                contextText={formData.contextText}
                extractedMaterialText={formData.extractedMaterialText}
                lessonPlanId={editingId}
                onSuggestion={(s) => setFormData({ ...formData, description: s })}
              />
            </div>

            <div className="form-group form-group-with-suggest">
              <label>{t('lessonPlan:teacherForm.fields.homework')}</label>
              <textarea
                rows={4}
                value={formData.homework}
                onChange={(e) => setFormData({ ...formData, homework: e.target.value })}
                placeholder={t('lessonPlan:teacherForm.placeholders.homework')}
              />
              <AISuggestButton
                field="homework"
                currentValue={formData.homework}
                subjectId={formData.subjectId}
                classId={formData.classId}
                aiPrimaryLanguage={formData.aiPrimaryLanguage || 'en'}
                aiSecondaryLanguage={formData.aiSecondaryLanguage || ''}
                title={formData.title}
                summary={formData.summary}
                contextText={formData.contextText}
                extractedMaterialText={formData.extractedMaterialText}
                lessonPlanId={editingId}
                onSuggestion={(s) => setFormData({ ...formData, homework: s })}
              />
            </div>

            <div className="form-group form-group-with-suggest">
              <label>{t('lessonPlan:teacherForm.fields.previousKnowledge')}</label>
              <textarea
                rows={4}
                value={formData.previousKnowledge}
                onChange={(e) =>
                  setFormData({ ...formData, previousKnowledge: e.target.value })
                }
              />
              <AISuggestButton
                field="previousKnowledge"
                currentValue={formData.previousKnowledge}
                subjectId={formData.subjectId}
                classId={formData.classId}
                aiPrimaryLanguage={formData.aiPrimaryLanguage || 'en'}
                aiSecondaryLanguage={formData.aiSecondaryLanguage || ''}
                title={formData.title}
                contextText={formData.contextText}
                extractedMaterialText={formData.extractedMaterialText}
                lessonPlanId={editingId}
                onSuggestion={(s) =>
                  setFormData({ ...formData, previousKnowledge: s })
                }
              />
            </div>

            <div className="form-group form-group-with-suggest">
              <label>{t('lessonPlan:teacherForm.fields.teachingObjectives')}</label>
              <textarea
                rows={4}
                value={formData.teachingObjectives}
                onChange={(e) =>
                  setFormData({ ...formData, teachingObjectives: e.target.value })
                }
              />
              <AISuggestButton
                field="teachingObjectives"
                currentValue={formData.teachingObjectives}
                subjectId={formData.subjectId}
                classId={formData.classId}
                aiPrimaryLanguage={formData.aiPrimaryLanguage || 'en'}
                aiSecondaryLanguage={formData.aiSecondaryLanguage || ''}
                title={formData.title}
                summary={formData.summary}
                contextText={formData.contextText}
                extractedMaterialText={formData.extractedMaterialText}
                lessonPlanId={editingId}
                onSuggestion={(s) =>
                  setFormData({ ...formData, teachingObjectives: s })
                }
              />
            </div>

            <StandardsSuggester
              subjectId={formData.subjectId}
              classId={formData.classId}
              aiPrimaryLanguage={formData.aiPrimaryLanguage || 'en'}
              aiSecondaryLanguage={formData.aiSecondaryLanguage || ''}
              lessonText={`${formData.title || ''}\n${formData.summary || ''}\n${formData.description || ''}\n${formData.teachingObjectives || ''}`}
              selectedStandardIds={formData.standardIds}
              manualStandards={formData.manualStandards}
              onManualStandardsChange={(ms) => setFormData({ ...formData, manualStandards: ms })}
              contextText={formData.contextText}
              extractedMaterialText={formData.extractedMaterialText}
              lessonPlanId={editingId}
              onSelectionChange={(ids) => setFormData({ ...formData, standardIds: ids })}
              initialSuggestions={generatedStandards}
            />

            <div className="form-group form-group-with-suggest">
              <label>{t('lessonPlan:teacherForm.fields.vocabulary')}</label>
              <input
                type="text"
                value={formData.vocabulary}
                onChange={(e) => setFormData({ ...formData, vocabulary: e.target.value })}
                placeholder={t('lessonPlan:teacherForm.placeholders.vocabulary')}
              />
              <AISuggestButton
                field="vocabulary"
                currentValue={formData.vocabulary}
                subjectId={formData.subjectId}
                classId={formData.classId}
                aiPrimaryLanguage={formData.aiPrimaryLanguage || 'en'}
                aiSecondaryLanguage={formData.aiSecondaryLanguage || ''}
                title={formData.title}
                contextText={formData.contextText}
                extractedMaterialText={formData.extractedMaterialText}
                lessonPlanId={editingId}
                onSuggestion={(s) => setFormData({ ...formData, vocabulary: s })}
              />
            </div>

            <div className="form-group form-group-with-suggest">
              <label>{t('lessonPlan:teacherForm.fields.characterTraitLinks')}</label>
              <input
                type="text"
                value={formData.characterTraitLinks}
                onChange={(e) =>
                  setFormData({ ...formData, characterTraitLinks: e.target.value })
                }
              />
              <AISuggestButton
                field="characterTraitLinks"
                currentValue={formData.characterTraitLinks}
                subjectId={formData.subjectId}
                classId={formData.classId}
                aiPrimaryLanguage={formData.aiPrimaryLanguage || 'en'}
                aiSecondaryLanguage={formData.aiSecondaryLanguage || ''}
                title={formData.title}
                contextText={formData.contextText}
                extractedMaterialText={formData.extractedMaterialText}
                lessonPlanId={editingId}
                onSuggestion={(s) =>
                  setFormData({ ...formData, characterTraitLinks: s })
                }
              />
            </div>

            <div className="form-group form-group-with-suggest">
              <label>{t('lessonPlan:teacherForm.fields.techIntegration')}</label>
              <input
                type="text"
                value={formData.techIntegration}
                onChange={(e) =>
                  setFormData({ ...formData, techIntegration: e.target.value })
                }
              />
              <AISuggestButton
                field="techIntegration"
                currentValue={formData.techIntegration}
                subjectId={formData.subjectId}
                classId={formData.classId}
                aiPrimaryLanguage={formData.aiPrimaryLanguage || 'en'}
                aiSecondaryLanguage={formData.aiSecondaryLanguage || ''}
                title={formData.title}
                contextText={formData.contextText}
                extractedMaterialText={formData.extractedMaterialText}
                lessonPlanId={editingId}
                onSuggestion={(s) =>
                  setFormData({ ...formData, techIntegration: s })
                }
              />
            </div>

            <div className="stages-section">
              <h4>{t('lessonPlan:teacherForm.stages.title')}</h4>
              {formData.stages.map((stage, index) => (
                <div key={index} className="stage-block">
                  <div className="stage-name">
                    {stage.name || t('lessonPlan:teacherForm.stages.stageNumber', { number: index + 1 })}
                  </div>
                  <div className="form-group form-group-with-suggest">
                    <div>
                      <label>{t('lessonPlan:teacherForm.stages.procedure')}</label>
                      <textarea
                        rows={4}
                        value={stage.procedure}
                        onChange={(e) =>
                          handleStageChange(index, 'procedure', e.target.value)
                        }
                      />
                    </div>
                    <AISuggestButton
                      field="stageProcedure"
                      stageProcedure={stage.procedure}
                      stageIndex={index}
                      subjectId={formData.subjectId}
                      classId={formData.classId}
                      aiPrimaryLanguage={formData.aiPrimaryLanguage || 'en'}
                      aiSecondaryLanguage={formData.aiSecondaryLanguage || ''}
                      title={formData.title}
                      summary={formData.summary}
                      contextText={formData.contextText}
                      extractedMaterialText={formData.extractedMaterialText}
                      lessonPlanId={editingId}
                      onSuggestion={(s) => handleStageChange(index, 'procedure', s)}
                    />
                  </div>
                  <div className="form-group">
                    <label>{t('lessonPlan:teacherForm.stages.materials')}</label>
                    <input
                      type="text"
                      value={stage.materials}
                      onChange={(e) =>
                        handleStageChange(index, 'materials', e.target.value)
                      }
                    />
                  </div>
                  <div className="form-group">
                    <label>{t('lessonPlan:teacherForm.stages.timing')}</label>
                    <input
                      type="text"
                      value={stage.timing}
                      onChange={(e) =>
                        handleStageChange(index, 'timing', e.target.value)
                      }
                      placeholder={t('lessonPlan:teacherForm.stages.timingPlaceholder')}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              {t('lessonPlan:teacherForm.actions.cancel')}
            </button>
            <button type="submit" className="btn btn-primary">
              {editingId
                ? t('lessonPlan:teacherForm.actions.update')
                : t('lessonPlan:teacherForm.actions.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default LessonPlanFormModal;
