import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    createStandardAssignDraftStore,
    hasStandardAssignDraftContent
} from '../utils/standardAssignDraft';

const DRAFT_DEBOUNCE_MS = 1000;

const getStorage = () => {
    try {
        return window.localStorage;
    } catch {
        return null;
    }
};

const useStandardAssignDraft = ({ userId, scope = 'standard', open, enabled, formData }) => {
    const storage = useMemo(() => getStorage(), []);
    const store = useMemo(
        () => createStandardAssignDraftStore({ storage, userId, scope }),
        [storage, userId, scope]
    );

    const [pendingDraft, setPendingDraft] = useState(null);
    const [status, setStatus] = useState('idle');
    const [lastSavedAt, setLastSavedAt] = useState(null);
    const [omittedImportedQuestions, setOmittedImportedQuestions] = useState(false);

    useEffect(() => {
        if (!open || !enabled) {
            setPendingDraft(null);
            setStatus('idle');
            setLastSavedAt(null);
            setOmittedImportedQuestions(false);
            return;
        }

        const draft = store.read();
        if (draft) {
            setPendingDraft(draft);
            setStatus('saved');
            setLastSavedAt(draft.savedAt);
            setOmittedImportedQuestions(Boolean(draft.omittedImportedQuestions));
        }
    }, [open, enabled, store]);

    useEffect(() => {
        if (!open || !enabled || pendingDraft) return undefined;
        if (!hasStandardAssignDraftContent(formData)) return undefined;

        const timer = setTimeout(() => {
            setStatus('saving');
            const result = store.write(formData);
            if (!result.ok) {
                setStatus('unavailable');
                return;
            }
            setStatus('saved');
            setLastSavedAt(result.savedAt);
            setOmittedImportedQuestions(Boolean(result.omittedImportedQuestions));
        }, DRAFT_DEBOUNCE_MS);

        return () => clearTimeout(timer);
    }, [open, enabled, pendingDraft, formData, store]);

    const resumeDraft = useCallback(() => {
        const draft = pendingDraft;
        setPendingDraft(null);
        return draft;
    }, [pendingDraft]);

    const discardDraft = useCallback(() => {
        store.remove();
        setPendingDraft(null);
        setStatus('idle');
        setLastSavedAt(null);
        setOmittedImportedQuestions(false);
    }, [store]);

    const clearDraft = useCallback(() => {
        store.remove();
        setPendingDraft(null);
        setStatus('idle');
        setLastSavedAt(null);
        setOmittedImportedQuestions(false);
    }, [store]);

    return {
        pendingDraft,
        status,
        lastSavedAt,
        omittedImportedQuestions,
        resumeDraft,
        discardDraft,
        clearDraft
    };
};

export default useStandardAssignDraft;