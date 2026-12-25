import { useTranslation } from 'react-i18next';

/** PDF and Word, with the filters that are on. */
const SaveCopy = ({ exportingFormat, onPdf, onWord, disabled }) => {
  const { t } = useTranslation('studentGrades');
  const isOff = disabled || Boolean(exportingFormat);
  return (
    <section className="mg-save" aria-labelledby="mg-save-title">
      <p id="mg-save-title">{t('save.title')}</p>
      <div>
        <button type="button" className="sp-chip" aria-label={t('save.pdf')} disabled={isOff} onClick={onPdf}>PDF</button>
        <button type="button" className="sp-chip" aria-label={t('save.word')} disabled={isOff} onClick={onWord}>Word</button>
      </div>
      <p role="status">{exportingFormat ? t('save.working') : ''}</p>
    </section>
  );
};

export default SaveCopy;
