import { useCallback, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import curriculumLoopService from '../../../../../services/curriculumLoopService';

/** Adds students who fell behind later to a round that is already running. */
const useAddStudents = ({ onAdded }) => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.support' });
    const [addingId, setAddingId] = useState('');

    const addStudents = useCallback(async (round) => {
        setAddingId(round.id);
        try {
            const { addedCount } = await curriculumLoopService.addRoundStudents({
                roundId: round.id, studentIds: round.uncovered
            });
            toast.success(t('added', { count: addedCount }));
            onAdded();
        } catch {
            toast.error(t('addFailed'));
        } finally {
            setAddingId('');
        }
    }, [onAdded, t]);

    return { addStudents, addingId };
};

export default useAddStudents;
