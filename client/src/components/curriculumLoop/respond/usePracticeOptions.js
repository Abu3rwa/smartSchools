import { useCallback, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { selectUser, updateProfile } from '../../../store/slices/authSlice';
import { defaultDueDate } from './respondModel';

/** How the practice is given. Remembers classwork or homework from last time. */
const usePracticeOptions = () => {
    const dispatch = useDispatch();
    const saved = useSelector(selectUser)?.uiPreferences?.academicExcellenceSupportPack;
    const initialType = saved?.sessionType === 'homework' ? 'homework' : 'classwork';
    const [options, setOptions] = useState(() => ({
        sessionType: initialType, dueDate: defaultDueDate(), wantsCheck: true, title: '', notifyStudents: true
    }));
    const [changed, setChanged] = useState(false);

    const change = useCallback((patch) => {
        setChanged(true);
        setOptions((current) => ({ ...current, ...patch }));
    }, []);
    // A convenience for next time, so it never holds up or fails the send.
    const remember = () => {
        if (options.sessionType === initialType) return;
        dispatch(updateProfile({
            uiPreferences: { academicExcellenceSupportPack: { ...saved, sessionType: options.sessionType } }
        }));
    };

    return { options, change, changed, remember };
};

export default usePracticeOptions;
