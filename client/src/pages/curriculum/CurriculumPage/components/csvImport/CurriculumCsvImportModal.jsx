import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { HiOutlineArrowLeft, HiOutlineDocumentText, HiOutlineDownload, HiOutlineUpload, HiOutlineX } from 'react-icons/hi';
import useFocusTrap from '../../../../../hooks/useFocusTrap';
import { downloadBlob } from '../../../../../utils/downloadBlob';
import { useCurriculumCsvImport } from './useCurriculumCsvImport';
import { missingStandardDecisions } from './csvImportState';
import StandardsReviewList from './StandardsReviewList';
import './CurriculumCsvImportModal.css';

const TEMPLATE_CSV = [
    'Unit,Week,Lesson,Date,Standards,Skills,Objectives,Essential Questions,Resources',
    'Unit 1,1,Sample lesson,2026-01-21,RL.5.1 – Quote accurately from a text;RL.5.2,Summarize,Identify theme,Why do we read?,Anchor text'
].join('\n');

const ERROR_MESSAGE_KEYS = {
    notCsv: 'notCsv',
    tooLarge: 'tooLarge',
    fileRequired: 'fileRequired',
    CSV_TOO_LARGE: 'tooLarge',
    CSV_TOO_MANY_ROWS: 'tooManyRows',
    CSV_FORMAT_UNSUPPORTED: 'invalidFormat',
    CSV_INVALID: 'invalidFormat',
    TARGET_UNIT_REQUIRED: 'unitRequired',
    TARGET_UNIT_MISSING: 'targetUnitMissing',
    STANDARDS_DECISIONS_REQUIRED: 'decisionsRequired',
    STANDARDS_INVALID: 'invalidStandard',
    VERSION_CONFLICT: 'versionConflict',
    FEATURE_LOCKED: 'featureLocked'
};

const STEP_KEYS = ['upload', 'preview', 'apply'];

const PRIMARY_COUNT_KEYS = new Set(['rows', 'lessons']);

const COUNT_KEYS = [
    'rows',
    'lessons',
    'skippedDifferentiation',
    'skippedEmpty',
    'invalidDates',
    'duplicates',
    'invalidWeeks',
    'missingUnits'
];

const maxWeekOfSection = (section) => (section?.items || []).reduce((highest, item) => {
    const endWeek = Number(item?.endWeek || item?.startWeek);
    return Number.isFinite(endWeek) ? Math.max(highest, endWeek) : highest;
}, 0);

const nextWeekForSection = (section) => {
    const next = maxWeekOfSection(section) + 1;
    return Math.min(Math.max(next, 1), 53);
};

const CurriculumCsvImportModal = ({ map, onClose, onApplied }) => {
    const { t } = useTranslation(['curriculumLoop']);
    const fileInputRef = useRef(null);
    const sections = Array.isArray(map?.sections) ? map.sections : [];
    const firstSection = sections[0] || null;
    const [initialOptions] = useState(() => ({
        targetMode: 'existing',
        unitKey: firstSection?.unitKey || '',
        newUnitTitle: '',
        startWeek: firstSection ? nextWeekForSection(firstSection) : 1
    }));

    const { state, chooseFile, preview, apply, setStandardDecision, setStandardCode, changeOptions, backToUpload } = useCurriculumCsvImport({
        mapId: map?._id,
        updatedAt: map?.updatedAt,
        onApplied,
        initialOptions
    });

    const [dragActive, setDragActive] = useState(false);
    const dialogRef = useRef(null);
    const chooseFileButtonRef = useRef(null);
    useFocusTrap({
        active: true,
        containerRef: dialogRef,
        initialFocusRef: chooseFileButtonRef,
        onEscape: state.busy ? undefined : onClose
    });

    const errorKey = state.error ? ERROR_MESSAGE_KEYS[state.error.code] : '';
    const errorMessage = errorKey
        ? t(`curriculumLoop:csvImport.errors.${errorKey}`)
        : (state.error?.message || t('curriculumLoop:csvImport.errors.previewFailed'));
    const missingDecisions = missingStandardDecisions(state);
    const canApply = state.preview && missingDecisions.length === 0 && !state.busy;

    const handleTargetModeChange = (targetMode) => {
        const startWeek = targetMode === 'new' ? 1 : (firstSection ? nextWeekForSection(firstSection) : 1);
        changeOptions({ targetMode, startWeek });
    };

    const handleUnitChange = (unitKey) => {
        const section = sections.find((entry) => entry.unitKey === unitKey);
        changeOptions({ unitKey, startWeek: section ? nextWeekForSection(section) : 1 });
    };

    const handleDownloadTemplate = () => {
        downloadBlob(new Blob([`\uFEFF${TEMPLATE_CSV}`], { type: 'text/csv;charset=utf-8' }), 'curriculum-import-template.csv');
    };

    const handleApply = async () => {
        const response = await apply();
        if (!response) return;
        toast.success(t('curriculumLoop:csvImport.successWithCounts', { countText: response?.result?.addedLessons ?? 0 }));
        onClose();
    };

    const handleDrop = (event) => {
        event.preventDefault();
        setDragActive(false);
        if (state.busy) return;
        const file = event.dataTransfer?.files?.[0];
        if (file) chooseFile(file);
    };

    const activeStepIndex = state.step === 'upload' ? 0 : 1;

    const renderSteps = () => (
        <ol className="csv-import-steps">
            {STEP_KEYS.map((key, index) => (
                <li
                    key={key}
                    className={index === activeStepIndex ? 'is-active' : index < activeStepIndex ? 'is-done' : ''}
                    aria-current={index === activeStepIndex ? 'step' : undefined}
                >
                    {t(`curriculumLoop:csvImport.steps.${key}`)}
                </li>
            ))}
        </ol>
    );

    const renderCounts = () => (
        <div className="csv-import-summary">
            {COUNT_KEYS
                .filter((key) => state.preview?.counts?.[key] !== undefined)
                .filter((key) => PRIMARY_COUNT_KEYS.has(key) || Number(state.preview.counts[key]) > 0)
                .map((key) => {
                    const tone = key === 'lessons' ? 'is-primary' : PRIMARY_COUNT_KEYS.has(key) ? '' : 'is-issue';
                    return (
                        <div key={key} className={tone}>
                            <strong>{state.preview.counts[key]}</strong>
                            <span>{t(`curriculumLoop:csvImport.counts.${key}`)}</span>
                        </div>
                    );
                })}
        </div>
    );

    const renderUploadStep = () => (
        <>
            <div
                className={`csv-import-dropzone${dragActive ? ' is-dragging' : ''}${state.fileName ? ' has-file' : ''}`}
                onDragOver={(event) => {
                    event.preventDefault();
                    if (!dragActive) setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
            >
                {state.fileName
                    ? <HiOutlineDocumentText size={28} aria-hidden="true" />
                    : <HiOutlineUpload size={28} aria-hidden="true" />}
                <p className="csv-import-dropzone-text">
                    {state.fileName
                        ? <strong><bdi>{state.fileName}</bdi></strong>
                        : t('curriculumLoop:csvImport.dropHint')}
                </p>
                <button ref={chooseFileButtonRef} type="button" className="btn btn-secondary btn-sm" onClick={() => fileInputRef.current?.click()}>
                    {state.fileName ? t('curriculumLoop:csvImport.actions.changeFile') : t('curriculumLoop:csvImport.actions.chooseFile')}
                </button>
                <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    hidden
                    onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        chooseFile(file);
                    }}
                />
            </div>
            <p className="csv-import-template-hint">
                {t('curriculumLoop:csvImport.templateHint')}
                {' '}
                <button type="button" className="btn btn-ghost btn-sm" onClick={handleDownloadTemplate}>
                    <HiOutlineDownload size={16} aria-hidden="true" /> {t('curriculumLoop:csvImport.actions.downloadTemplate')}
                </button>
            </p>

            <fieldset className="csv-import-target">
                <legend>{t('curriculumLoop:csvImport.fields.targetUnit')}</legend>
                <label>
                    <input
                        type="radio"
                        name="csv-target-mode"
                        checked={state.options.targetMode === 'existing'}
                        onChange={() => handleTargetModeChange('existing')}
                    />
                    {t('curriculumLoop:csvImport.targetUnit.existing')}
                </label>
                {state.options.targetMode === 'existing' && (
                    <select value={state.options.unitKey} onChange={(event) => handleUnitChange(event.target.value)}>
                        <option value="">{t('curriculumLoop:csvImport.fields.targetUnit')}</option>
                        {sections.map((section) => (
                            <option key={section.unitKey} value={section.unitKey}>{section.title}</option>
                        ))}
                    </select>
                )}
                <label>
                    <input
                        type="radio"
                        name="csv-target-mode"
                        checked={state.options.targetMode === 'new'}
                        onChange={() => handleTargetModeChange('new')}
                    />
                    {t('curriculumLoop:csvImport.targetUnit.new')}
                </label>
                {state.options.targetMode === 'new' && (
                    <input
                        value={state.options.newUnitTitle}
                        placeholder={t('curriculumLoop:csvImport.fields.newUnitTitle')}
                        onChange={(event) => changeOptions({ newUnitTitle: event.target.value })}
                    />
                )}
            </fieldset>

            <label className="csv-import-week">
                {t('curriculumLoop:csvImport.fields.startWeek')}
                <input
                    type="number"
                    min="1"
                    max="53"
                    value={state.options.startWeek}
                    onChange={(event) => changeOptions({ startWeek: Number(event.target.value) })}
                />
            </label>
        </>
    );

    const renderPreviewStep = () => (
        <>
            <p className="csv-import-format">
                {t('curriculumLoop:csvImport.fields.format')}: <strong>{t(`curriculumLoop:csvImport.formats.${state.preview?.format}`, { defaultValue: state.preview?.format })}</strong>
            </p>
            {renderCounts()}
            {(state.preview?.warnings || []).length > 0 && (
                <ul className="csv-import-warnings">
                    {state.preview.warnings.map((warning) => (
                        <li key={warning.code}>
                            {t(`curriculumLoop:csvImport.warnings.${warning.code}`, { countText: warning.count, defaultValue: warning.code })}
                        </li>
                    ))}
                </ul>
            )}

            <div className="csv-import-units">
                {(state.preview?.unitsPreview || []).map((unit, unitIndex) => (
                    <details key={`${unit.mode}-${unit.unitKey || unit.title}`} className="csv-import-unit" open={unitIndex === 0}>
                        <summary>
                            <span className="csv-import-unit-title">{unit.title}</span>
                            <span className="csv-import-unit-meta">
                                {t('curriculumLoop:csvImport.unitSummary', {
                                    items: unit.items.length,
                                    lessons: unit.items.reduce((total, item) => total + (Number(item.lessonCount) || 0), 0)
                                })}
                            </span>
                        </summary>
                        <div className="csv-import-table-scroll">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th>{t('curriculumLoop:csvImport.labels.item')}</th>
                                        <th>{t('curriculumLoop:csvImport.labels.lessons')}</th>
                                        <th>{t('curriculumLoop:csvImport.labels.standards')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {unit.items.map((item) => (
                                        <tr key={item.title}>
                                            <td>{item.title}</td>
                                            <td>{item.lessonCount}</td>
                                            <td>{item.standardCodes.length}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </details>
                ))}
            </div>

            <StandardsReviewList
                entries={state.preview?.standards?.entries || []}
                decisions={state.decisions}
                onDecision={setStandardDecision}
                onCodeChange={setStandardCode}
            />
            {missingDecisions.length > 0 && (
                <p className="error-text">{t('curriculumLoop:csvImport.errors.decisionsRequired')}</p>
            )}
        </>
    );

    return (
        <div className="csv-import-overlay" role="presentation">
            <div ref={dialogRef} className="csv-import-modal" role="dialog" aria-modal="true" aria-labelledby="csv-import-title" tabIndex={-1}>
                <div className="csv-import-header">
                    <h2 id="csv-import-title">{t('curriculumLoop:csvImport.title')}</h2>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label={t('curriculumLoop:csvImport.actions.close')}>
                        <HiOutlineX size={18} />
                    </button>
                </div>
                <p className="text-muted">{t('curriculumLoop:csvImport.intro')}</p>
                {renderSteps()}

                {state.step === 'upload' ? renderUploadStep() : renderPreviewStep()}

                {state.error && <p className="error-text" role="alert">{errorMessage}</p>}

                <div className="csv-import-footer">
                    {state.step === 'preview' && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={backToUpload} disabled={state.busy}>
                            <HiOutlineArrowLeft size={16} /> {t('curriculumLoop:csvImport.actions.back')}
                        </button>
                    )}
                    <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>{t('curriculumLoop:csvImport.actions.close')}</button>
                    {state.step === 'upload' ? (
                        <button type="button" className="btn btn-primary" onClick={preview} disabled={!state.csvText || state.busy}>
                            {state.busy ? t('curriculumLoop:csvImport.actions.previewing') : t('curriculumLoop:csvImport.actions.preview')}
                        </button>
                    ) : (
                        <button type="button" className="btn btn-primary" onClick={handleApply} disabled={!canApply}>
                            {state.busy ? t('curriculumLoop:csvImport.actions.applying') : t('curriculumLoop:csvImport.actions.apply')}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};

export default CurriculumCsvImportModal;
