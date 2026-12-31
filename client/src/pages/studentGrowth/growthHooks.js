import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';
import { selectUser } from '../../store/slices/authSlice';
import { selectSchoolFeatures } from '../../store/slices/schoolFeaturesSlice';

export const useGrowthText = () => useTranslation(['studentGrowth', 'behaviorConsequences']);

/**
 * Loads one part of the page. `load` must be stable (useCallback): a new one
 * starts again, and the old answer is dropped.
 */
export const useGrowth = (load) => {
    const [state, setState] = useState({ load: null, data: null, error: null });
    const [round, setRound] = useState(0);
    useEffect(() => {
        const abort = new AbortController();
        load(abort.signal)
            .then((data) => { if (!abort.signal.aborted) setState({ load, data, error: null }); })
            .catch((error) => {
                if (!abort.signal.aborted) setState((now) => ({ load, data: now.load === load ? now.data : null, error }));
            });
        return () => abort.abort();
    }, [load, round]);
    const reload = useCallback(() => setRound((value) => value + 1), []);
    const fresh = state.load === load;
    return { data: fresh ? state.data : null, error: fresh ? state.error : null, loading: !fresh, reload };
};

export const errorText = (error, t) => {
    const code = error?.response?.data?.code;
    const known = code ? t(`errors.${code}`, { defaultValue: '' }) : '';
    return known || error?.response?.data?.message || t('errors.other');
};

export const useDates = () => {
    const { i18n } = useTranslation();
    const language = i18n.language;
    const day = useCallback((value) => new Date(value).toLocaleDateString(language, { day: 'numeric', month: 'long' }), [language]);
    const time = useCallback((value) => new Date(value).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' }), [language]);
    return { day, time, language };
};

/** What is written under a note: the problem's facts, or its trait and readers. */
export const useNoteLine = () => {
    const { t } = useGrowthText();
    const { day, language } = useDates();
    return (note) => {
        if (note.kind !== 'problem' || !note.problem) {
            return [note.trait?.name, t(note.visibility === 'family' ? 'readers.family' : 'readers.staff')].filter(Boolean).join('. ');
        }
        const { category, severity, place, action, dueAt, followUpNeeded, doneAt } = note.problem;
        const step = doneAt
            ? t('stepDone')
            : followUpNeeded && t('stepNext', { step: action || t('steps.talk'), date: dueAt ? day(dueAt) : '' }).replace(/[,،]\s*$/, '');
        return [
            [category && t(`behaviorConsequences:behaviorLog.categories.${category}`, { defaultValue: category }),
                severity && t(`behaviorConsequences:behaviorLog.severities.${severity}`, { defaultValue: severity })].filter(Boolean).join(t('comma')),
            place && (language.startsWith('ar') ? place.ar : place.en),
            step
        ].filter(Boolean).join('. ');
    };
};

export const placeName = (place, language) => (place ? (String(language).startsWith('ar') ? place.ar : place.en) || place.key : '');

/** The repeated problem in one sentence, for the page and the support form. */
export const usePatternText = () => {
    const { t } = useGrowthText();
    const { language } = useDates();
    return (pattern) => {
        const { count, place, category } = pattern;
        const where = place && t('pattern.place', { count: place.count, total: count, place: language.startsWith('ar') ? place.ar : place.en });
        const what = category && t('pattern.category', {
            count: category.count, total: count, name: t(`behaviorConsequences:behaviorLog.categories.${category.key}`, { defaultValue: category.key })
        });
        return [t('pattern.count', { count }), where, what].filter(Boolean).join(' ');
    };
};

export const useCanAskSupport = () => {
    const user = useSelector(selectUser);
    const features = useSelector(selectSchoolFeatures);
    return ['admin', 'teacher'].includes(user?.role) && Boolean(features.studentSupport);
};
