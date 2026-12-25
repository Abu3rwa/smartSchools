import { useEffect, useState } from 'react';
import api from '../../config/api';

/** The saved choice about PLP progress emails, and the way to change it. */
const usePlpEmailConsent = (studentId = '') => {
    const [consent, setConsent] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);

    useEffect(() => {
        let active = true;
        const load = async () => {
            try {
                const response = await api.get('/plp/email-consent', {
                    params: studentId ? { studentId } : {},
                });
                if (active) setConsent(response.data.data);
            } catch (requestError) {
                if (active) setError({ kind: 'load', message: requestError.response?.data?.message || '' });
            } finally {
                if (active) setLoading(false);
            }
        };
        load();
        return () => { active = false; };
    }, [studentId]);

    const setOptIn = async (optedIn) => {
        setSaving(true);
        setError(null);
        try {
            const response = await api.put('/plp/email-consent', { studentId: consent.studentId, optedIn });
            setConsent((previous) => ({ ...previous, ...response.data.data }));
        } catch (requestError) {
            setError({ kind: 'save', message: requestError.response?.data?.message || '' });
        } finally {
            setSaving(false);
        }
    };

    return { consent, loading, saving, error, setOptIn };
};

export default usePlpEmailConsent;
