import { useCallback, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import curriculumLoopService from '../../../../../services/curriculumLoopService';

const countOf = (results, key) => results.reduce((sum, result) => sum + result[key].length, 0);

/** Sends "practice reminder" and "well done" messages, then refreshes the dashboard. */
const useStudentMessages = ({ onSent }) => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement.messages' });
    const [sendingKey, setSendingKey] = useState('');

    /** `groups` holds one { cycleId, studentIds } per support round. */
    const send = useCallback(async ({ key, kind, groups }) => {
        setSendingKey(key);
        try {
            const results = await Promise.all(groups.map(({ cycleId, studentIds }) => (
                curriculumLoopService.sendStudentMessages({ cycleId, kind, studentIds })
            )));
            const sent = countOf(results, 'sent');
            const noAccount = countOf(results, 'noAccount');
            if (sent > 0) toast.success(t('sent', { count: sent }));
            if (noAccount > 0) toast(t('noAccount', { count: noAccount }));
            if (sent === 0 && noAccount === 0) toast(t('nothingToSend'));
        } catch {
            toast.error(t('failed'));
        } finally {
            setSendingKey('');
            onSent();
        }
    }, [onSent, t]);

    return { send, sendingKey };
};

export default useStudentMessages;
