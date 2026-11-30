import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const RESOURCE_KINDS = ['link', 'drive_file', 'live_lesson'];

const EMPTY_FORM = { title: '', url: '', kind: 'link', standardId: '' };

const UnitResourcesSection = ({ resources, unitStandards, busy, onAdd, onRemove }) => {
  const { t } = useTranslation('curriculumLoop');
  const [form, setForm] = useState(EMPTY_FORM);

  const standardsWithIds = (unitStandards || []).filter((standard) => standard.id);
  const standardLabel = (standardId) => {
    const match = (unitStandards || []).find((standard) => String(standard.id) === String(standardId));
    return match ? match.code || match.name : '';
  };

  const updateField = (field, value) => setForm((prev) => ({ ...prev, [field]: value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    const saved = await onAdd({
      title: form.title.trim(),
      url: form.url.trim(),
      kind: form.kind,
      standardId: form.standardId || null
    });
    if (saved) setForm(EMPTY_FORM);
  };

  return (
    <section className="unit-hub-section">
      <div className="unit-hub-section-header">
        <h3>{t('hub.resources.title')}</h3>
      </div>

      {resources.length === 0 && <p className="unit-hub-note">{t('hub.resources.empty')}</p>}

      {resources.length > 0 && (
        <ul className="unit-hub-resource-list">
          {resources.map((resource) => (
            <li key={resource.id} className="unit-hub-resource-row">
              <div>
                <a href={resource.url} target="_blank" rel="noopener noreferrer">{resource.title}</a>
                <span className="unit-hub-assessment-meta">
                  {t(`hub.resources.kinds.${resource.kind}`)}
                  {resource.standardId && standardLabel(resource.standardId) && (
                    <span className="unit-hub-badge">{standardLabel(resource.standardId)}</span>
                  )}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onRemove(resource.id)}
                disabled={busy}
              >
                {t('hub.resources.remove')}
              </button>
            </li>
          ))}
        </ul>
      )}

      <form className="unit-hub-resource-form" onSubmit={handleSubmit}>
        <div className="unit-hub-form-row">
          <label className="unit-hub-field">
            <span>{t('hub.resources.titleLabel')}</span>
            <input
              type="text"
              value={form.title}
              maxLength={200}
              onChange={(event) => updateField('title', event.target.value)}
              required
            />
          </label>
          <label className="unit-hub-field">
            <span>{t('hub.resources.kindLabel')}</span>
            <select value={form.kind} onChange={(event) => updateField('kind', event.target.value)}>
              {RESOURCE_KINDS.map((kind) => (
                <option key={kind} value={kind}>{t(`hub.resources.kinds.${kind}`)}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="unit-hub-field">
          <span>{t('hub.resources.urlLabel')}</span>
          <input
            type="url"
            value={form.url}
            maxLength={2048}
            placeholder="https://"
            onChange={(event) => updateField('url', event.target.value)}
            required
          />
        </label>
        {standardsWithIds.length > 0 && (
          <label className="unit-hub-field">
            <span>{t('hub.resources.standardLabel')}</span>
            <select value={form.standardId} onChange={(event) => updateField('standardId', event.target.value)}>
              <option value="">{t('hub.resources.noStandard')}</option>
              {standardsWithIds.map((standard) => (
                <option key={standard.id} value={standard.id}>{standard.code || standard.name}</option>
              ))}
            </select>
          </label>
        )}
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !form.title.trim() || !form.url.trim()}>
          {t('hub.resources.add')}
        </button>
      </form>
    </section>
  );
};

export default UnitResourcesSection;
