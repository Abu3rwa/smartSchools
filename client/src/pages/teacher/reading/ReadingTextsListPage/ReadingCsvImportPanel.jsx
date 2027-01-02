import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import readingService from '../../../../services/readingService.js';
import {
  buildLevelledReadingCsvTemplate,
  buildReadingCsvTemplate,
  parseReadingCsv,
  readAloudPartsOf,
} from './readingCsvImport.js';

export default function ReadingCsvImportPanel({ onImported, onClose }) {
  const { t } = useTranslation(['reading']);
  const inputRef = useRef(null);
  const [reading, setReading] = useState(null);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  const [isShared, setIsShared] = useState(false);

  const downloadTemplate = (csv, name) => {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    setReading(null);
    setError('');
    setFileName(file?.name || '');
    if (!file) return;
    try {
      const parsed = parseReadingCsv(await file.text());
      setReading(parsed);
      setIsShared(parsed.isShared);
    } catch (parseError) {
      setError(parseError.message || 'Could not read this CSV file.');
    }
  };

  const handleImport = async () => {
    if (!reading || importing) return;
    setImporting(true);
    setError('');
    try {
      await readingService.importCsv({ ...reading, isShared });
      toast.success(t('reading:texts.importSuccess'));
      setReading(null);
      setFileName('');
      if (inputRef.current) inputRef.current.value = '';
      onImported();
    } catch (requestError) {
      setError(requestError.response?.data?.message || t('reading:texts.importFailed'));
    } finally {
      setImporting(false);
    }
  };

  const levels = reading?.levels || [];
  const tagged = (reading?.questions || []).filter(({ standardCode }) => standardCode);
  const codes = [...new Set(tagged.map(({ standardCode }) => standardCode))];
  const partsDiffer = new Set(levels.map(readAloudPartsOf)).size > 1;

  return (
    <section className="rw-import" aria-labelledby="reading-import-title">
      <div className="rw-import-head">
        <h2 id="reading-import-title">{t('reading:texts.importTitle')}</h2>
        <button type="button" className="rw-btn" onClick={onClose}>{t('reading:common.close')}</button>
      </div>
      <p className="rw-muted">{t('reading:texts.importDescription')}</p>
      <div className="rw-actions">
        <label className="rw-btn is-primary rw-file">
          {t('reading:texts.chooseCsv')}
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFile}
            aria-label={t('reading:texts.chooseCsvAriaLabel')}
          />
        </label>
        <button
          type="button"
          className="rw-btn"
          onClick={() => downloadTemplate(buildReadingCsvTemplate(), 'reading-lesson-template.csv')}
        >
          {t('reading:texts.downloadCsvTemplate')}
        </button>
        <button
          type="button"
          className="rw-btn"
          onClick={() => downloadTemplate(buildLevelledReadingCsvTemplate(), 'reading-levels-template.csv')}
        >
          {t('reading:texts.downloadLevelsTemplate')}
        </button>
      </div>
      {fileName && <p className="rw-muted">{fileName}</p>}
      {error && <p className="reading-csv-error" role="alert">{error}</p>}
      {reading && (
        <div className="reading-csv-preview">
          <div className="reading-csv-preview-title">
            <strong>{reading.title}</strong>
            <span>
              {t('reading:texts.questionCount', { total: reading.questions.length })}
              {' · '}
              {reading.subjectArea || t('reading:texts.noSubjectSpecified')}
              {reading.sections.length > 0
                && ` · ${t('reading:texts.sectionCount', { total: reading.sections.length })}`}
              {' · '}
              {levels.length > 0
                ? t('reading:texts.levelList', { levels: levels.map(({ level }) => level).join(', ') })
                : t('reading:texts.singleLevel')}
            </span>
            {reading.questions.length > 0 && (
              <span>
                {t('reading:texts.standardCount', { total: tagged.length })}
                {codes.length > 0 && <> · <bdi>{codes.join(', ')}</bdi></>}
              </span>
            )}
            {partsDiffer && <span>{t('reading:texts.levelPartsNote')}</span>}
          </div>
          <label>
            <input type="checkbox" checked={isShared} onChange={(event) => setIsShared(event.target.checked)} />
            {t('reading:texts.shareWithSchool')}
          </label>
          <button type="button" className="rw-btn is-primary" onClick={handleImport} disabled={importing}>
            {importing ? t('reading:texts.importing') : t('reading:texts.importReading')}
          </button>
        </div>
      )}
      <div className="rw-import-help">
        <h3>{t('reading:texts.importHelpSummary')}</h3>
        <p>{t('reading:texts.csvHelp')}</p>
        <p>{t('reading:texts.csvLevelsHelp')}</p>
      </div>
    </section>
  );
}
