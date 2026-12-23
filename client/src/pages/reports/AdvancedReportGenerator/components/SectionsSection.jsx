import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { SECTIONS } from '../constants';

const SectionsSection = ({ sections, onChange }) => {
  const { t } = useTranslation(['reportGenerator']);

  return (
    <div className="rg-panel">
      <div className="rg-panel-head">
        <h3>{t('sectionsTitle')}</h3>
        <span className="rg-hint">{t('sectionsHint')}</span>
      </div>
      <div className="rg-section-list">
        {SECTIONS.map((section, idx) => (
          <div key={section.key} className="rg-section-row">
            <label className="rg-source-item">
              <input
                type="checkbox"
                name={`sections.${idx}.enabled`}
                checked={sections[idx]?.enabled ?? true}
                onChange={onChange}
              />
              <span className="rg-source-name">{t(`section.${section.key}`)}</span>
            </label>
            <input
              type="number"
              className="rg-words-input"
              name={`sections.${idx}.maxWords`}
              value={sections[idx]?.maxWords ?? section.defaultMaxWords}
              onChange={onChange}
              min={50}
              max={500}
              aria-label={t('maxWordsFor', { section: t(`section.${section.key}`) })}
              title={t('maxWordsFor', { section: t(`section.${section.key}`) })}
            />
          </div>
        ))}
      </div>
    </div>
  );
};

export default memo(SectionsSection);
