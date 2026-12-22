import { useCallback, useEffect, useState } from 'react';
import curriculumLoopService from '../../../services/curriculumLoopService';

const EMPTY = { key: '', data: null, error: false };

/** What the chosen students got wrong. Loaded only when the teacher opens something that shows it. */
const useMistakes = ({ scope, studentIds }) => {
    const [state, setState] = useState(EMPTY);
    const [wanted, setWanted] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const ids = studentIds.join(',');
    const key = `${scope.standardId}:${ids}:${attempt}`;

    useEffect(() => {
        if (!wanted || !ids) return undefined;
        let cancelled = false;
        curriculumLoopService.getMistakes({ scope, studentIds: ids.split(',') })
            .then((data) => { if (!cancelled) setState({ key, data, error: false }); })
            .catch(() => { if (!cancelled) setState({ key, data: null, error: true }); });
        return () => { cancelled = true; };
    }, [wanted, ids, key, scope]);

    const load = useCallback(() => setWanted(true), []);
    const retry = useCallback(() => setAttempt((value) => value + 1), []);
    const isCurrent = state.key === key;

    return { data: isCurrent ? state.data : null, error: isCurrent && state.error, load, retry };
};

export default useMistakes;
