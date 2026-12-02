import { useCallback, useReducer } from 'react';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import {
    MAX_CSV_FILE_BYTES,
    csvImportReducer,
    initialCsvImportState,
    missingStandardDecisions,
    toApiOptions,
    toStandardDecisionsPayload
} from './csvImportState';

const toError = (error) => ({
    code: error?.response?.data?.code || '',
    message: error?.response?.data?.message || '',
    details: error?.response?.data?.details || null
});

export const useCurriculumCsvImport = ({ mapId, updatedAt, onApplied, initialOptions } = {}) => {
    const [state, dispatch] = useReducer(csvImportReducer, {
        ...initialCsvImportState,
        options: { ...initialCsvImportState.options, ...(initialOptions || {}) }
    });

    const chooseFile = useCallback(async (file) => {
        if (!file) return;
        if (!/\.csv$/i.test(file.name || '')) {
            dispatch({ type: 'FILE_REJECTED', code: 'notCsv' });
            return;
        }
        if (file.size > MAX_CSV_FILE_BYTES) {
            dispatch({ type: 'FILE_REJECTED', code: 'tooLarge' });
            return;
        }
        const csvText = await file.text();
        dispatch({ type: 'FILE_SELECTED', fileName: file.name, csvText });
    }, []);

    const preview = useCallback(async () => {
        if (!state.csvText) {
            dispatch({ type: 'FILE_REJECTED', code: 'fileRequired' });
            return;
        }
        dispatch({ type: 'PREVIEW_STARTED' });
        try {
            const previewData = await curriculumLoopService.previewMapCsvImport(mapId, {
                csvText: state.csvText,
                options: toApiOptions(state.options)
            });
            dispatch({ type: 'PREVIEW_LOADED', preview: previewData });
        } catch (error) {
            dispatch({ type: 'PREVIEW_FAILED', error: toError(error) });
        }
    }, [mapId, state.csvText, state.options]);

    const apply = useCallback(async () => {
        if (!state.csvText) {
            dispatch({ type: 'FILE_REJECTED', code: 'fileRequired' });
            return null;
        }
        if (missingStandardDecisions(state).length > 0) {
            dispatch({ type: 'PREVIEW_FAILED', error: { code: 'decisionsRequired', message: '' } });
            return null;
        }
        dispatch({ type: 'APPLY_STARTED' });
        try {
            const result = await curriculumLoopService.applyMapCsvImport(mapId, {
                csvText: state.csvText,
                options: toApiOptions(state.options),
                standardDecisions: toStandardDecisionsPayload(state.decisions),
                ...(updatedAt ? { expectedUpdatedAt: updatedAt } : {})
            });
            onApplied?.(result);
            return result;
        } catch (error) {
            dispatch({ type: 'APPLY_FAILED', error: toError(error) });
            return null;
        }
    }, [mapId, state, updatedAt, onApplied]);

    const setStandardDecision = useCallback((key, action) => {
        dispatch({ type: 'STANDARD_DECISION_SET', key, action });
    }, []);

    const setStandardCode = useCallback((key, code) => {
        dispatch({ type: 'STANDARD_CODE_SET', key, code });
    }, []);

    const changeOptions = useCallback((patch) => {
        dispatch({ type: 'OPTION_CHANGED', patch });
    }, []);

    return {
        state,
        chooseFile,
        preview,
        apply,
        setStandardDecision,
        setStandardCode,
        changeOptions,
        backToUpload: () => dispatch({ type: 'BACK_TO_UPLOAD' }),
        reset: () => dispatch({ type: 'RESET' })
    };
};

export default useCurriculumCsvImport;
