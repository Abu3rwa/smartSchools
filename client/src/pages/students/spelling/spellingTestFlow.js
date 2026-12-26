/**
 * The steps of one word in a spelling test.
 *
 *   answer  -> the student types and presses Check
 *   saving  -> the answer is on its way; nothing else can be sent
 *   checked -> the student sees the result and stays on the word until
 *              "Next word"; the next word is not shown or played before that
 *
 * An answer is sent once for each word: a second Check, a held Enter key or a
 * double click while saving or after checking is ignored.
 */
export const initialTestFlow = Object.freeze({ phase: 'answer', sequence: null, item: null, checked: null, answered: [] });

export const testFlowReducer = (state, action) => {
    switch (action.type) {
    case 'submit': {
        if (state.phase !== 'answer' || !action.sequence) return state;
        if (state.answered.includes(action.sequence)) return state;
        return { ...state, phase: 'saving', sequence: action.sequence, item: action.item || null };
    }
    case 'saved': {
        if (state.phase !== 'saving' || action.checked?.sequence !== state.sequence) return state;
        return {
            ...state,
            phase: 'checked',
            item: null,
            checked: action.checked,
            answered: [...state.answered, state.sequence].slice(-200)
        };
    }
    case 'failed':
        return state.phase === 'saving' ? { ...state, phase: 'answer', sequence: null, item: null } : state;
    case 'next':
        return state.phase === 'checked' ? { ...state, phase: 'answer', sequence: null, checked: null } : state;
    case 'reset':
        return initialTestFlow;
    default:
        return state;
    }
};

/**
 * The word on screen: the checked word until "Next word", then the store's
 * current word. A word that was already answered is never shown again as new.
 */
export const visibleTestItem = (flow, currentItem) => {
    if (flow.phase === 'checked') return flow.checked?.item || null;
    if (flow.phase === 'saving') return flow.item || currentItem || null;
    if (!currentItem?.sequence) return null;
    if (flow.phase === 'answer' && flow.answered.includes(currentItem.sequence)) return null;
    return currentItem;
};

/** Sound may play on its own only while the student is answering a new word. */
export const canPlayNewWord = (flow, currentItem) => flow.phase === 'answer'
    && Boolean(currentItem?.sequence)
    && !flow.answered.includes(currentItem.sequence);
