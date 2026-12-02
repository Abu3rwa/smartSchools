export const MAX_CSV_FILE_BYTES = 1024 * 1024;

export const initialCsvImportState = {
    step: 'upload',
    fileName: '',
    csvText: '',
    options: {
        targetMode: 'existing',
        unitKey: '',
        newUnitTitle: '',
        startWeek: 1
    },
    preview: null,
    // Keyed by preview entry key ({ action, code }), mirroring the server.
    decisions: {},
    busy: false,
    error: null
};

const clearPreview = (state) => ({ ...state, preview: null, decisions: {}, step: 'upload' });

const standardEntries = (preview) => (Array.isArray(preview?.standards?.entries) ? preview.standards.entries : []);

// New standards default to "create". A clash needs the teacher's choice.
export const defaultStandardDecisions = (entries = []) => {
    const decisions = {};
    for (const entry of entries) {
        if (entry.status === 'new') {
            decisions[entry.key] = { action: 'create', code: entry.code || entry.suggestedCode || '' };
        } else if (entry.status === 'clash') {
            decisions[entry.key] = { action: '', code: entry.code || entry.suggestedCode || '' };
        }
    }
    return decisions;
};

export const csvImportReducer = (state, action) => {
    switch (action.type) {
    case 'FILE_SELECTED':
        return {
            ...clearPreview(state),
            fileName: action.fileName,
            csvText: action.csvText,
            error: null
        };
    case 'FILE_REJECTED':
        return { ...state, error: { code: action.code, message: '' } };
    case 'OPTION_CHANGED':
        return { ...clearPreview(state), options: { ...state.options, ...action.patch }, error: null };
    case 'PREVIEW_STARTED':
        return { ...state, busy: true, error: null };
    case 'PREVIEW_LOADED':
        return {
            ...state,
            busy: false,
            step: 'preview',
            preview: action.preview,
            decisions: defaultStandardDecisions(standardEntries(action.preview))
        };
    case 'PREVIEW_FAILED':
        return { ...state, busy: false, error: action.error };
    case 'STANDARD_DECISION_SET':
        return {
            ...state,
            decisions: {
                ...state.decisions,
                [action.key]: { ...(state.decisions[action.key] || { code: '' }), action: action.action }
            }
        };
    case 'STANDARD_CODE_SET':
        return {
            ...state,
            decisions: {
                ...state.decisions,
                [action.key]: { action: 'create', ...(state.decisions[action.key] || {}), code: action.code }
            }
        };
    case 'BACK_TO_UPLOAD':
        return clearPreview({ ...state, error: null });
    case 'APPLY_STARTED':
        return { ...state, busy: true, error: null };
    case 'APPLY_FAILED':
        return { ...state, busy: false, error: action.error };
    case 'RESET':
        return initialCsvImportState;
    default:
        return state;
    }
};

export const missingStandardDecisions = (state) => standardEntries(state.preview)
    .filter((entry) => entry.status === 'clash' && !state.decisions[entry.key]?.action)
    .map((entry) => entry.key);

export const toStandardDecisionsPayload = (decisions = {}) => {
    const payload = {};
    for (const [key, decision] of Object.entries(decisions)) {
        if (!decision?.action) continue;
        payload[key] = decision.code && decision.action !== 'skip'
            ? { action: decision.action, code: decision.code }
            : { action: decision.action };
    }
    return payload;
};

export const toApiOptions = (options) => {
    const startWeek = Number(options.startWeek) || 1;
    if (options.targetMode === 'new') {
        return { targetUnit: { mode: 'new', title: String(options.newUnitTitle || '').trim() }, startWeek };
    }
    return {
        targetUnit: { mode: 'existing', unitKey: String(options.unitKey || '').trim() },
        startWeek
    };
};
