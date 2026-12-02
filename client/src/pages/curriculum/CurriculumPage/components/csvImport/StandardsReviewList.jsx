import { useTranslation } from 'react-i18next';

const defaultActionFor = (entry) => (entry.status === 'new' ? 'create' : '');

const currentActionFor = (entry, decisions) => {
    const decision = decisions[entry.key];
    return decision?.action || defaultActionFor(entry);
};

const statusLabelKey = (entry) => {
    if (entry.status === 'matched') return 'matched';
    if (entry.status === 'clash') return 'clash';
    if (entry.status === 'invalid') return 'invalid';
    return 'new';
};

const reasonLabelKey = (entry) => (entry.reason === 'description_differs'
    ? 'curriculumLoop:csvImport.standards.reasons.descriptionDiffers'
    : 'curriculumLoop:csvImport.standards.reasons.differentScope');

const GROUPS = [
    { key: 'attention', statuses: ['clash', 'invalid'] },
    { key: 'new', statuses: ['new'] },
    { key: 'matched', statuses: ['matched'] }
];

const StandardsReviewList = ({ entries = [], decisions = {}, onDecision, onCodeChange }) => {
    const { t } = useTranslation(['curriculumLoop']);

    if (entries.length === 0) return null;

    const toggleSkip = (entry) => {
        const action = currentActionFor(entry, decisions);
        onDecision(entry.key, action === 'skip' ? defaultActionFor(entry) : 'skip');
    };

    const renderEntries = (groupEntries) => (
        <ul className="csv-import-standards-list">
            {groupEntries.map((entry) => {
                const action = currentActionFor(entry, decisions);
                const isClash = entry.status === 'clash';
                const isNew = entry.status === 'new';
                const editable = isNew || isClash;
                const codeValue = decisions[entry.key]?.code ?? entry.code ?? entry.suggestedCode ?? '';
                const codeDisabled = !editable || action === 'skip' || action === 'use_existing';
                const displayCode = entry.status === 'matched' ? (entry.existing?.code || entry.code) : codeValue;
                return (
                    <li key={entry.key} className={`csv-import-standard csv-import-standard--${entry.status}`}>
                        <div className="csv-import-standard-main">
                            {editable ? (
                                <input
                                    className="csv-import-standard-code"
                                    aria-label={t('curriculumLoop:csvImport.standards.codeLabel')}
                                    value={codeValue}
                                    disabled={codeDisabled}
                                    onChange={(event) => onCodeChange(entry.key, event.target.value)}
                                />
                            ) : (
                                <code className="csv-import-standard-code-static">{displayCode}</code>
                            )}
                            <span className={`csv-import-standard-status status-${entry.status}`}>
                                {t(`curriculumLoop:csvImport.standards.status.${statusLabelKey(entry)}`)}
                            </span>
                            {entry.occurrences > 0 && (
                                <span className="csv-import-standard-occurrences">
                                    {t('curriculumLoop:csvImport.standards.occurrences', { countText: entry.occurrences })}
                                </span>
                            )}
                        </div>

                        {(entry.description || entry.title) && (
                            <p className="csv-import-standard-text">{entry.description || entry.title}</p>
                        )}

                        {entry.status === 'matched' && entry.existing?.name && (
                            <p className="csv-import-standard-existing">
                                {t('curriculumLoop:csvImport.standards.usesExisting', { name: entry.existing.name })}
                            </p>
                        )}

                        {isClash && (
                            <p className="csv-import-standard-existing">
                                {t(reasonLabelKey(entry), { code: entry.existing?.code || entry.code })}
                                {entry.existing?.name ? ` — ${entry.existing.name}` : ''}
                            </p>
                        )}

                        {entry.status === 'invalid' && (
                            <p className="error-text">{t('curriculumLoop:csvImport.standards.invalid')}</p>
                        )}

                        {entry.status !== 'invalid' && (
                            <div className="csv-import-standard-actions">
                                {isClash && (
                                    <>
                                        <button
                                            type="button"
                                            className={`btn btn-sm ${action === 'use_existing' ? 'btn-primary' : 'btn-secondary'}`}
                                            onClick={() => onDecision(entry.key, 'use_existing')}
                                        >
                                            {t('curriculumLoop:csvImport.standards.useExisting')}
                                        </button>
                                        <button
                                            type="button"
                                            className={`btn btn-sm ${action === 'keep_both' ? 'btn-primary' : 'btn-secondary'}`}
                                            onClick={() => onDecision(entry.key, 'keep_both')}
                                        >
                                            {t('curriculumLoop:csvImport.standards.keepBoth')}
                                        </button>
                                    </>
                                )}
                                <button
                                    type="button"
                                    className={`btn btn-sm ${action === 'skip' ? 'btn-primary' : 'btn-ghost'}`}
                                    onClick={() => toggleSkip(entry)}
                                >
                                    {t('curriculumLoop:csvImport.standards.skip')}
                                </button>
                            </div>
                        )}
                    </li>
                );
            })}
        </ul>
    );

    const groups = GROUPS
        .map((group) => ({ ...group, entries: entries.filter((entry) => group.statuses.includes(entry.status)) }))
        .filter((group) => group.entries.length > 0);

    return (
        <fieldset className="csv-import-standards">
            <legend>{t('curriculumLoop:csvImport.standards.title')}</legend>
            <p className="empty-hint">{t('curriculumLoop:csvImport.standards.intro')}</p>
            {groups.map((group) => (
                <details
                    key={group.key}
                    className={`csv-import-standards-group csv-import-standards-group--${group.key}`}
                    open={group.key !== 'matched'}
                >
                    <summary>
                        <span>{t(`curriculumLoop:csvImport.standards.groups.${group.key}`)}</span>
                        <span className="csv-import-standards-group-count">{group.entries.length}</span>
                    </summary>
                    {renderEntries(group.entries)}
                </details>
            ))}
        </fieldset>
    );
};

export default StandardsReviewList;
