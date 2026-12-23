import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineDocumentText } from 'react-icons/hi2';

const GeneratingProgress = () => {
  const { t } = useTranslation(['reportGenerator']);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="rg-generating">
      <p className="rg-generating-title" role="status">{t('generatingReport')}</p>
      <div className="rg-progress" aria-hidden="true"><span /></div>
      <p className="rg-hint">{t('generatingHint')}</p>
      <p className="rg-hint" aria-hidden="true">{t('generatingElapsed', { seconds })}</p>
    </div>
  );
};

// The preview pane before there is anything to preview.
const PreviewPlaceholder = ({ generating, studentChosen, studentName, step }) => {
  const { t } = useTranslation(['reportGenerator']);
  const message = !studentChosen
    ? t('previewNeedsStudent')
    : step < 3
      ? t('previewNeedsSteps', { name: studentName })
      : t('previewReady');

  return (
    <div className="rg-preview-panel">
      <div className="rg-preview-head">
        <h3>{t('reportPreviewTitle')}</h3>
      </div>
      <div className="rg-empty">
        {generating ? <GeneratingProgress /> : (
          <>
            <div className="rg-empty-icon"><HiOutlineDocumentText aria-hidden="true" /></div>
            <p dir="auto">{message}</p>
          </>
        )}
      </div>
    </div>
  );
};

export default PreviewPlaceholder;
