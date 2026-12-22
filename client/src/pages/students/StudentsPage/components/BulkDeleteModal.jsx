import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineExclamation, HiOutlineTrash, HiOutlineX } from 'react-icons/hi';
import api from '../../../../config/api';

const NOT_CHECKED = { key: '', counts: null, error: '' };

/** Asks the server how many students the choice would really change. */
const useBulkDeletePreview = ({ show, request, failedText }) => {
    const key = show && request ? JSON.stringify(request) : '';
    const [state, setState] = useState(NOT_CHECKED);

    useEffect(() => {
        if (!key) return undefined;
        let cancelled = false;
        api.post('/students/bulk-delete', { ...JSON.parse(key), preview: true })
            .then((response) => { if (!cancelled) setState({ key, counts: response.data.data, error: '' }); })
            .catch((error) => {
                if (!cancelled) setState({ key, counts: null, error: error.response?.data?.message || failedText });
            });
        return () => {
            cancelled = true;
            setState(NOT_CHECKED);
        };
    }, [failedText, key]);

    return { ...(state.key === key ? state : NOT_CHECKED), checking: Boolean(key) && state.key !== key };
};

/**
 * Confirmation modal for bulk-deleting students.
 * Supports three scopes: selected IDs, by class, by academic year.
 * Supports two modes: soft-deactivate or permanent delete (inactive only).
 */
const BulkDeleteModal = ({
    show,
    onClose,
    onConfirm,
    loading,
    // what would be sent, or null until a class or year is chosen
    request,
    // selection
    selectedCount,
    // dropdowns
    classes,
    academicYears,
    // controlled state
    mode,
    setMode,
    deleteClassId,
    setDeleteClassId,
    deleteYear,
    setDeleteYear,
    permanent,
    setPermanent,
}) => {
    const { t } = useTranslation(['students', 'common']);
    const { counts, error, checking } = useBulkDeletePreview({
        show, request, failedText: t('students:bulkDelete.previewFailed')
    });
    if (!show) return null;

    const affected = counts ? (permanent ? counts.willDelete : counts.willDeactivate) : 0;
    const canConfirm = !loading && affected > 0;

    return (
        <div
            className="modal-overlay"
            onClick={onClose}
            role="dialog"
            aria-modal="true"
            aria-labelledby="bulk-delete-title"
        >
            <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
                {/* Header */}
                <div className="modal-header">
                    <h3
                        id="bulk-delete-title"
                        style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                    >
                        <HiOutlineExclamation size={20} style={{ color: 'var(--error-500, #ef4444)', flexShrink: 0 }} />
                        {t('students:bulkDelete.title')}
                    </h3>
                    <button type="button" className="modal-close" onClick={onClose} aria-label={t('common:actions.close')}>
                        <HiOutlineX size={18} />
                    </button>
                </div>

                {/* Body */}
                <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>

                    {/* Scope */}
                    <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
                        <legend style={{ fontWeight: 600, fontSize: '0.875rem', marginBottom: 8 }}>{t('students:bulkDelete.scope')}</legend>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            {selectedCount > 0 && (
                                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.9rem' }}>
                                    <input
                                        type="radio"
                                        name="bulkDeleteMode"
                                        value="selected"
                                        checked={mode === 'selected'}
                                        onChange={() => setMode('selected')}
                                    />
                                    {t('students:bulkDelete.selected', { total: selectedCount })}
                                </label>
                            )}

                            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.9rem' }}>
                                <input
                                    type="radio"
                                    name="bulkDeleteMode"
                                    value="class"
                                    checked={mode === 'class'}
                                    onChange={() => setMode('class')}
                                />
                                {t('students:bulkDelete.byClass')}
                            </label>
                            {mode === 'class' && (
                                <select
                                    value={deleteClassId}
                                    onChange={(e) => setDeleteClassId(e.target.value)}
                                    style={{ marginInlineStart: 24, width: 'calc(100% - 24px)' }}
                                    aria-label={t('students:bulkDelete.chooseClass')}
                                >
                                    <option value="">{t('students:bulkDelete.chooseClass')}</option>
                                    {classes.map((cls) => (
                                        <option key={cls._id} value={cls._id}>{cls.name}</option>
                                    ))}
                                </select>
                            )}

                            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.9rem' }}>
                                <input
                                    type="radio"
                                    name="bulkDeleteMode"
                                    value="year"
                                    checked={mode === 'year'}
                                    onChange={() => setMode('year')}
                                />
                                {t('students:bulkDelete.byYear')}
                            </label>
                            {mode === 'year' && (
                                <select
                                    value={deleteYear}
                                    onChange={(e) => setDeleteYear(e.target.value)}
                                    style={{ marginInlineStart: 24, width: 'calc(100% - 24px)' }}
                                    aria-label={t('students:bulkDelete.chooseYear')}
                                >
                                    <option value="">{t('students:bulkDelete.chooseYear')}</option>
                                    {academicYears.map((y) => (
                                        <option key={y} value={y}>{y}</option>
                                    ))}
                                </select>
                            )}
                        </div>
                    </fieldset>

                    {/* Type */}
                    <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
                        <legend style={{ fontWeight: 600, fontSize: '0.875rem', marginBottom: 8 }}>{t('students:bulkDelete.type')}</legend>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer' }}>
                                <input
                                    type="radio"
                                    name="bulkDeleteType"
                                    value="soft"
                                    checked={!permanent}
                                    onChange={() => setPermanent(false)}
                                    style={{ marginTop: 3 }}
                                />
                                <span style={{ fontSize: '0.9rem' }}>
                                    <strong>{t('students:bulkDelete.deactivate')}</strong>
                                    <span style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', display: 'block' }}>
                                        {t('students:bulkDelete.deactivateHelp')}
                                    </span>
                                </span>
                            </label>

                            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer' }}>
                                <input
                                    type="radio"
                                    name="bulkDeleteType"
                                    value="permanent"
                                    checked={permanent}
                                    onChange={() => setPermanent(true)}
                                    style={{ marginTop: 3 }}
                                />
                                <span style={{ fontSize: '0.9rem' }}>
                                    <strong style={{ color: 'var(--error-500, #ef4444)' }}>{t('students:bulkDelete.permanent')}</strong>
                                    <span style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', display: 'block' }}>
                                        {t('students:bulkDelete.permanentHelp')}
                                    </span>
                                </span>
                            </label>
                        </div>
                    </fieldset>

                    {(checking || error || counts) && (
                        <p role="status" style={{ margin: 0, fontSize: '0.9rem' }}>
                            {checking && t('students:bulkDelete.checking')}
                            {error}
                            {counts && t(permanent ? 'students:bulkDelete.previewPermanent' : 'students:bulkDelete.previewDeactivate', counts)}
                        </p>
                    )}

                    {/* Warning banner */}
                    {permanent && (
                        <div style={{
                            background: 'rgba(239,68,68,0.08)',
                            border: '1px solid rgba(239,68,68,0.35)',
                            borderRadius: 8,
                            padding: '0.6rem 0.8rem',
                            fontSize: '0.85rem',
                            color: 'var(--text-secondary)',
                        }}>
                            {t('students:bulkDelete.warning')}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="modal-footer" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <button type="button" className="btn btn-secondary" onClick={onClose}>
                        {t('common:actions.cancel')}
                    </button>
                    <button
                        type="button"
                        className="btn btn-danger"
                        onClick={onConfirm}
                        disabled={!canConfirm}
                    >
                        <HiOutlineTrash size={16} />
                        {loading
                            ? t('students:bulkDelete.working')
                            : t(permanent ? 'students:bulkDelete.permanentAction' : 'students:bulkDelete.deactivateAction', { total: affected })}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default BulkDeleteModal;
