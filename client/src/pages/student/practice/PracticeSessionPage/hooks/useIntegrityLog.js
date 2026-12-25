import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import api from '../../../../../config/api';

/** Tells the teacher when the student leaves the page during a question. */
const useIntegrityLog = (assignmentId, attemptId) => {
    const { t } = useTranslation('studentPractice');
    const lastLog = useRef(0);
    const wasHidden = useRef(false);
    const count = useRef(0);

    useEffect(() => {
        const log = async (eventType) => {
            if (!/^[a-fA-F0-9]{24}$/.test(assignmentId || '') || Date.now() - lastLog.current < 3000) return;
            lastLog.current = Date.now();
            try {
                const { data } = await api.post('/practice/integrity-event', {
                    assignmentId,
                    attemptId: attemptId || null,
                    eventType,
                    metadata: { path: window.location.pathname }
                }, { skipErrorToast: true });
                if (data?.data?.tabSwitchCount != null) count.current = data.data.tabSwitchCount;
            } catch {
                // A lost note must never disturb the student.
            }
        };
        const onVisibility = () => {
            if (document.visibilityState === 'hidden') {
                wasHidden.current = true;
                log('tab_hidden');
            } else if (wasHidden.current) {
                wasHidden.current = false;
                toast.error(t('session.messages.tabSwitch', { countInfo: count.current }), { duration: 4000 });
            }
        };
        const onBlur = () => log('window_blur');
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('blur', onBlur);
        return () => {
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('blur', onBlur);
        };
    }, [assignmentId, attemptId, t]);
};

export default useIntegrityLog;
