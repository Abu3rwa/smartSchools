import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlinePlus, HiOutlineXMark } from 'react-icons/hi2';
import api from '../../../../config/api';
import { SOURCES, SECTIONS } from '../constants';
import { canManageProfile } from '../reportDeliveryUi';
import useBodyScrollLock from '../utils/useBodyScrollLock';
import useModalFocus from '../utils/useModalFocus';

const SCOPE_KEYS = { school: 'scopeSchool', teacher: 'scopeTeacher', class: 'scopeClass' };

// Teacher is the default scope: a school-wide template silently changing what
// another teacher's reports look like is exactly the surprise we want to avoid.
const emptyForm = () => ({
  name: '',
  scope: 'teacher',
  classId: '',
  isDefault: false,
  sources: SOURCES.filter(s => s.default).map(s => s.key),
  sections: SECTIONS.map(s => ({ key: s.key, enabled: true, maxWords: s.defaultMaxWords })),
  templatePrompt: '',
  defaultLanguage: 'en',
  secondaryLanguage: ''
});

const TemplateSettingsModal = ({ open, onClose, profiles, onProfilesChange, classes = [], canUseSchoolScope = false, user = null }) => {
  const { t } = useTranslation(['reportGenerator']);
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const closeRef = useRef(null);
  const containerRef = useModalFocus({ open, onClose, initialFocusRef: closeRef });
  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) {
      setEditing(null);
      setCreating(false);
      setError(null);
    }
  }, [open]);

  const handleEdit = (profile) => {
    setEditing(profile);
    setCreating(false);
    setForm({
      name: profile.name,
      // Scope is fixed at creation (the server does not accept changes to it).
      scope: profile.scope,
      classId: profile.classId || '',
      isDefault: !!profile.isDefault,
      sources: profile.sources || [],
      sections: profile.sections || SECTIONS.map(s => ({ key: s.key, enabled: true, maxWords: s.defaultMaxWords })),
      templatePrompt: profile.templatePrompt || '',
      defaultLanguage: profile.defaultLanguage || 'en',
      secondaryLanguage: profile.secondaryLanguage || ''
    });
    setError(null);
  };

  const handleCreate = () => {
    setCreating(true);
    setEditing(null);
    setForm(emptyForm());
    setError(null);
  };

  const handleSave = async () => {
    if (form.scope === 'class' && !form.classId) {
      setError(t('templateClassRequired'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        const res = await api.put(`/reports/profiles/${editing._id}`, form);
        if (res.data?.success) {
          onProfilesChange(profiles.map(p => p._id === editing._id ? res.data.data : p));
          setEditing(null);
        } else {
          setError(res.data?.message || t('templateUpdateFailed'));
        }
      } else {
        const res = await api.post('/reports/profiles', form);
        if (res.data?.success) {
          onProfilesChange([...profiles, res.data.data]);
          setCreating(false);
        } else {
          setError(res.data?.message || t('templateCreateFailed'));
        }
      }
    } catch (err) {
      setError(err.response?.data?.message || t('templateSaveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm(t('templateDeleteConfirm'))) return;
    setError(null);
    try {
      const res = await api.delete(`/reports/profiles/${id}`);
      if (res.data?.success) {
        onProfilesChange(profiles.filter(p => p._id !== id));
        if (editing?._id === id) setEditing(null);
      } else {
        // A refused delete must not look like a button that does nothing.
        setError(res.data?.message || t('templateDeleteFailed'));
      }
    } catch (err) {
      setError(err.response?.data?.message || t('templateDeleteFailed'));
    }
  };

  const handleSourceToggle = (key) => {
    setForm(prev => ({
      ...prev,
      sources: prev.sources.includes(key)
        ? prev.sources.filter(s => s !== key)
        : [...prev.sources, key]
    }));
  };

  const handleSectionToggle = (key) => {
    setForm(prev => ({
      ...prev,
      sections: prev.sections.map(s =>
        s.key === key ? { ...s, enabled: !s.enabled } : s
      )
    }));
  };

  const handleSectionWords = (key, maxWords) => {
    setForm(prev => ({
      ...prev,
      sections: prev.sections.map(s =>
        s.key === key ? { ...s, maxWords: parseInt(maxWords, 10) || 50 } : s
      )
    }));
  };

  if (!open) return null;

  const isFormOpen = editing || creating;

  return (
    <div className="rg-modal-overlay" onClick={onClose}>
      <div
        ref={containerRef}
        tabIndex={-1}
        className="rg-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rg-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rg-modal-head">
          <h2 id="rg-modal-title">
            {isFormOpen ? (editing ? t('templateEdit') : t('templateNew')) : t('templatesTitle')}
          </h2>
          <button
            type="button"
            className="rg-btn rg-btn-ghost rg-btn-icon"
            ref={closeRef}
            onClick={onClose}
            title={t('close')}
            aria-label={t('close')}
          >
            <HiOutlineXMark aria-hidden="true" />
          </button>
        </div>

        {!isFormOpen ? (
          <>
            <div className="rg-modal-body">
              {error && <div className="rg-notice is-error" role="alert">{error}</div>}
              {profiles.length === 0 ? (
                <p className="rg-empty-text">{t('templateEmpty')}</p>
              ) : (
                <div className="rg-template-list">
                  {profiles.map((p) => {
                    const manageable = canManageProfile(user, p);
                    return (
                      <div key={p._id} className="rg-template-card">
                        <div className="rg-template-info">
                          <h4 dir="auto">{p.name}</h4>
                          <p>
                            {t('templateMeta', {
                              scope: t(SCOPE_KEYS[p.scope] || p.scope),
                              sources: p.sources?.length || 0,
                              sections: p.sections?.length || 0
                            })}
                          </p>
                          {!manageable && <p className="rg-hint">{t('templateManageRestricted')}</p>}
                        </div>
                        {manageable && (
                          <div className="rg-template-actions">
                            <button type="button" className="rg-btn rg-btn-secondary" onClick={() => handleEdit(p)}>
                              {t('editAction')}
                            </button>
                            <button type="button" className="rg-btn rg-btn-ghost" onClick={() => handleDelete(p._id)}>
                              {t('deleteAction')}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="rg-modal-foot">
              <button type="button" className="rg-btn rg-btn-primary" onClick={handleCreate}>
                <HiOutlinePlus aria-hidden="true" /> {t('templateNew')}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="rg-modal-body">
              {error && <div className="rg-notice is-error">{error}</div>}

              <div className="rg-field">
                <label className="rg-label" htmlFor="tpl-name">{t('templateName')}</label>
                <input
                  id="tpl-name"
                  className="rg-input"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder={t('templateNamePlaceholder')}
                  dir="auto"
                />
              </div>

              <div className="rg-field">
                <label className="rg-label" htmlFor="tpl-scope">{t('templateScope')}</label>
                <select
                  id="tpl-scope"
                  className="rg-select"
                  value={form.scope}
                  onChange={(e) => setForm({ ...form, scope: e.target.value })}
                  disabled={!!editing}
                  title={editing ? t('templateScopeFixed') : t('templateScope')}
                >
                  {canUseSchoolScope && <option value="school">{t('scopeSchool')}</option>}
                  <option value="teacher">{t('scopeTeacher')}</option>
                  <option value="class">{t('scopeClass')}</option>
                </select>
                {editing && <p className="rg-hint">{t('templateScopeFixed')}</p>}
                {!canUseSchoolScope && <p className="rg-hint">{t('templateScopeRestricted')}</p>}
              </div>

              {form.scope === 'class' && (
                <div className="rg-field">
                  <label className="rg-label" htmlFor="tpl-class">{t('templateAppliesTo')}</label>
                  <select
                    id="tpl-class"
                    className="rg-select"
                    value={form.classId}
                    onChange={(e) => setForm({ ...form, classId: e.target.value })}
                  >
                    <option value="">{t('templateSelectClass')}</option>
                    {classes.map((cls) => (
                      <option key={cls._id} value={cls._id}>{cls.name}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="rg-field">
                <label className="rg-source-item">
                  <input
                    type="checkbox"
                    checked={form.isDefault}
                    onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
                  />
                  <span className="rg-source-name">{t('templateDefault')}</span>
                </label>
                <p className="rg-hint">{t('templateDefaultHint')}</p>
              </div>

              <div className="rg-field">
                <span className="rg-label">{t('templateSources')}</span>
                <div className="rg-source-grid">
                  {SOURCES.map((source) => (
                    <label key={source.key} className="rg-source-item">
                      <input
                        type="checkbox"
                        checked={form.sources.includes(source.key)}
                        onChange={() => handleSourceToggle(source.key)}
                      />
                      <span className="rg-source-name">{t(`source.${source.key}`)}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="rg-field">
                <span className="rg-label">{t('templateSections')}</span>
                <div className="rg-section-list">
                  {SECTIONS.map((section) => {
                    const current = form.sections.find(s => s.key === section.key);
                    return (
                      <div key={section.key} className="rg-section-row">
                        <label className="rg-source-item">
                          <input
                            type="checkbox"
                            checked={current?.enabled ?? true}
                            onChange={() => handleSectionToggle(section.key)}
                          />
                          <span className="rg-source-name">{t(`section.${section.key}`)}</span>
                        </label>
                        <input
                          type="number"
                          className="rg-words-input"
                          value={current?.maxWords ?? section.defaultMaxWords}
                          onChange={(e) => handleSectionWords(section.key, e.target.value)}
                          min={50}
                          max={500}
                          aria-label={t('maxWordsFor', { section: t(`section.${section.key}`) })}
                          title={t('maxWordsFor', { section: t(`section.${section.key}`) })}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rg-field">
                <label className="rg-label" htmlFor="tpl-prompt">{t('templatePrompt')}</label>
                <textarea
                  id="tpl-prompt"
                  className="rg-textarea"
                  value={form.templatePrompt}
                  onChange={(e) => setForm({ ...form, templatePrompt: e.target.value })}
                  placeholder={t('templatePromptPlaceholder')}
                  dir="auto"
                  rows={4}
                />
              </div>

              <div className="rg-field">
                <label className="rg-label" htmlFor="tpl-lang">{t('templateLanguage')}</label>
                <select
                  id="tpl-lang"
                  className="rg-select"
                  value={form.defaultLanguage}
                  onChange={(e) => setForm({ ...form, defaultLanguage: e.target.value })}
                >
                  <option value="en">{t('languageEnglish')}</option>
                  <option value="ar">{t('languageArabic')}</option>
                </select>
              </div>
            </div>
            <div className="rg-modal-foot">
              <button type="button" className="rg-btn rg-btn-ghost" onClick={() => { setEditing(null); setCreating(false); }}>
                {t('cancelAction')}
              </button>
              <button type="button" className="rg-btn rg-btn-primary" onClick={handleSave} disabled={saving || !form.name}>
                {saving ? t('templateSaving') : (editing ? t('templateSave') : t('templateCreate'))}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default TemplateSettingsModal;
