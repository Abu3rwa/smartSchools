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
    decisions: {},
    busy: false,
    error: null
};

const clearPreview = (state) => ({ ...state, preview: null, decisions: {}, step: 'upload' });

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
    case 'PREVIEW_LOADED': {
        const decisions = {};
        for (const entry of action.preview?.unmatchedCodes || []) {
            decisions[entry.code] = '';
        }
        return { ...state, busy: false, step: 'preview', preview: action.preview, decisions };
    }
    case 'PREVIEW_FAILED':
        return { ...state, busy: false, error: action.error };
    case 'DECISION_SET':
        return { ...state, decisions: { ...state.decisions, [action.code]: action.decision } };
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

export const missingDecisionCodes = (state) => Object.entries(state.decisions)
    .filter(([, decision]) => !decision)
    .map(([code]) => code);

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
