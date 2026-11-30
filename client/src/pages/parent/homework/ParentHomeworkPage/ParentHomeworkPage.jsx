import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
    HiOutlineArrowLeft,
    HiOutlineCamera,
    HiOutlineCheckCircle,
    HiOutlineRefresh,
    HiOutlineSparkles
} from 'react-icons/hi';
import api from '../../../../config/api';
import './ParentHomeworkPage.css';

const LANGUAGES = ['en', 'ar', 'en_ar'];

const formatDate = (value, locale, options = { day: 'numeric', month: 'short' }) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(locale, options).format(date);
};

const errorCodeOf = (error) => String(error?.response?.data?.code || '');

const ParentHomeworkPage = () => {
    const { childId } = useParams();
    const { t, i18n } = useTranslation(['parentPortal', 'tutor']);
    const language = i18n.language?.startsWith('ar') ? 'ar' : 'en';
    const locale = language === 'ar' ? 'ar-EG' : 'en-GB';

    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [errorCode, setErrorCode] = useState('');
    const [errorMessage, setErrorMessage] = useState('');

    const [allowExplain, setAllowExplain] = useState(false);
    const [replyLanguage, setReplyLanguage] = useState('');
    const [saving, setSaving] = useState(false);
    const [saveState, setSaveState] = useState('');

    const [sessionId, setSessionId] = useState('');
    const [session, setSession] = useState(null);
    const [sessionLoading, setSessionLoading] = useState(false);
    const [sessionError, setSessionError] = useState('');

    const applyData = useCallback((payload) => {
        setData(payload);
        setAllowExplain((payload?.preference?.allowedModes || ['guide']).includes('explain'));
        setReplyLanguage(payload?.preference?.defaultLanguage || '');
    }, []);

    const load = useCallback(async () => {
        setLoading(true);
        setErrorCode('');
        setErrorMessage('');
        try {
            const response = await api.get(`/parent/children/${childId}/homework`);
            applyData(response.data?.data || null);
        } catch (requestError) {
            const code = errorCodeOf(requestError);
            setData(null);
            setErrorCode(code);
            setErrorMessage(requestError.response?.data?.message || t('parentPortal:homework.loadFailed'));
        } finally {
            setLoading(false);
        }
    }, [applyData, childId, t]);

    useEffect(() => {
        load();
    }, [load]);

    const save = async () => {
        setSaving(true);
        setSaveState('');
        try {
            const response = await api.put(`/parent/children/${childId}/homework/preference`, {
                allowedModes: allowExplain ? ['guide', 'explain'] : ['guide'],
                defaultLanguage: replyLanguage || null
            });
            applyData(response.data?.data || null);
            setSaveState('saved');
        } catch (requestError) {
            setSaveState(
                errorCodeOf(requestError) === 'HOMEWORK_DISABLED_PLATFORM'
                    ? t('parentPortal:homework.disabled')
                    : (requestError.response?.data?.message || t('parentPortal:homework.saveFailed'))
            );
        } finally {
            setSaving(false);
        }
    };

    const openSession = async (id) => {
        setSessionId(id);
        setSession(null);
        setSessionError('');
        setSessionLoading(true);
        try {
            const response = await api.get(`/parent/children/${childId}/homework/${id}`);
            setSession(response.data?.data || null);
        } catch (requestError) {
            setSessionError(
                errorCodeOf(requestError) === 'HOMEWORK_NOT_FOUND'
                    ? t('parentPortal:homework.notFound')
                    : t('parentPortal:homework.loadFailed')
            );
        } finally {
            setSessionLoading(false);
        }
    };

    const closeSession = () => {
        setSessionId('');
        setSession(null);
        setSessionError('');
    };

    const classBlocked = data?.explainBlockedUntil
        ? formatDate(data.explainBlockedUntil, locale, { day: 'numeric', month: 'short' })
        : '';
    const consentDate = data?.preference?.explainConsentAt
        ? formatDate(data.preference.explainConsentAt, locale, { day: 'numeric', month: 'long', year: 'numeric' })
        : '';
    const dirty = data
        ? allowExplain !== (data.preference?.allowedModes || ['guide']).includes('explain')
            || replyLanguage !== (data.preference?.defaultLanguage || '')
        : false;

    const sessions = useMemo(() => data?.sessions || [], [data]);
    const messages = session?.session?.messages || [];

    return (
        <div className="parent-homework" dir={language === 'ar' ? 'rtl' : 'ltr'}>
            <header className="ph-header">
                <div>
                    <Link className="ph-back" to="/portal/dashboard">
                        <HiOutlineArrowLeft size={15} aria-hidden="true" />
                        {t('parentPortal:homework.back')}
                    </Link>
                    <h1>{t('parentPortal:homework.title')}</h1>
                    <p className="ph-intro">{t('parentPortal:homework.intro')}</p>
                    {data?.childName && (
                        <p className="ph-child">{t('parentPortal:homework.childLabel', { name: data.childName })}</p>
                    )}
                </div>
                <button type="button" className="ph-refresh" onClick={load} aria-label={t('parentPortal:states.refresh')}>
                    <HiOutlineRefresh size={16} aria-hidden="true" />
                </button>
            </header>

            {loading && <p className="ph-state">{t('parentPortal:homework.loading')}</p>}

            {!loading && errorMessage && (
                <div className="ph-state ph-state-error">
                    <p>{errorCode === 'HOMEWORK_DISABLED_PLATFORM'
                        ? t('parentPortal:homework.disabled')
                        : errorMessage}</p>
                    <button type="button" className="ph-btn" onClick={load}>{t('parentPortal:states.retry')}</button>
                </div>
            )}

            {!loading && !errorMessage && data && (sessionId ? (
                <section className="ph-card" aria-labelledby="ph-thread-title">
                    <div className="ph-card-head">
                        <button type="button" className="ph-back" onClick={closeSession}>
                            <HiOutlineArrowLeft size={15} aria-hidden="true" />
                            {t('parentPortal:homework.transcriptBack')}
                        </button>
                        <h2 id="ph-thread-title">{t('parentPortal:homework.transcriptTitle')}</h2>
                    </div>
                    {sessionLoading && <p className="ph-state">{t('parentPortal:homework.loading')}</p>}
                    {sessionError && <p className="ph-state ph-state-error">{sessionError}</p>}
                    {!sessionLoading && !sessionError && messages.length === 0 && (
                        <p className="ph-state">{t('parentPortal:homework.transcriptEmpty')}</p>
                    )}
                    {!sessionLoading && !sessionError && messages.length > 0 && (
                        <ol className="ph-thread">
                            {messages.map((message) => (
                                <li key={message.id} className={`ph-msg is-${message.role}`}>
                                    <div className="ph-msg-meta">
                                        <span className="ph-msg-by">
                                            {message.role === 'student'
                                                ? t('parentPortal:homework.studentRole')
                                                : t('parentPortal:homework.tutorRole')}
                                        </span>
                                        {message.mode === 'explain' && (
                                            <span className="ph-chip is-explain">{t('parentPortal:homework.fullAnswer')}</span>
                                        )}
                                        {message.stage && (
                                            <span className="ph-chip">{t(`tutor:homework.stage.${message.stage}`, { defaultValue: '' })}</span>
                                        )}
                                    </div>
                                    <p dir="auto">{message.text}</p>
                                </li>
                            ))}
                        </ol>
                    )}
                </section>
            ) : (
                <>
                    <section className="ph-card" aria-labelledby="ph-settings-title">
                        <h2 id="ph-settings-title">{t('parentPortal:homework.settingsTitle')}</h2>
                        <label className="ph-switch">
                            <input
                                type="checkbox"
                                checked={allowExplain}
                                disabled={saving || data.schoolExplainAllowed === false}
                                onChange={(event) => {
                                    setAllowExplain(event.target.checked);
                                    setSaveState('');
                                }}
                            />
                            <span>{t('parentPortal:homework.allowExplain')}</span>
                        </label>
                        {data.schoolExplainAllowed === false && (
                            <p className="ph-note">{t('parentPortal:homework.schoolOff')}</p>
                        )}
                        <p className="ph-hint">{t('parentPortal:homework.consent')}</p>
                        {consentDate && (
                            <p className="ph-hint">{t('parentPortal:homework.consentAt', { date: consentDate })}</p>
                        )}
                        {classBlocked && data.schoolExplainAllowed !== false && (
                            <p className="ph-note is-warn">{t('parentPortal:homework.classBlocked', { date: classBlocked })}</p>
                        )}
                        <div className="ph-field">
                            <label htmlFor="ph-language">{t('parentPortal:homework.defaultLanguage')}</label>
                            <select
                                id="ph-language"
                                value={replyLanguage}
                                disabled={saving}
                                onChange={(event) => {
                                    setReplyLanguage(event.target.value);
                                    setSaveState('');
                                }}
                            >
                                <option value="">{t('parentPortal:homework.languageInherit')}</option>
                                {LANGUAGES.map((value) => (
                                    <option key={value} value={value}>{t(`tutor:homework.language.${value}`)}</option>
                                ))}
                            </select>
                            <p className="ph-hint">{t('parentPortal:homework.defaultLanguageHint')}</p>
                        </div>
                        <div className="ph-actions">
                            <button
                                type="button"
                                className="ph-btn is-primary"
                                onClick={save}
                                disabled={saving || !dirty}
                            >
                                {saving ? t('parentPortal:homework.saving') : t('parentPortal:homework.save')}
                            </button>
                            {saveState && (
                                <span className={`ph-save-note${saveState === 'saved' ? ' is-ok' : ' is-error'}`}>
                                    {saveState === 'saved' ? t('parentPortal:homework.saved') : saveState}
                                </span>
                            )}
                        </div>
                    </section>

                    <section className="ph-card" aria-labelledby="ph-list-title">
                        <h2 id="ph-list-title">{t('parentPortal:homework.listTitle')}</h2>
                        {sessions.length === 0 ? (
                            <p className="ph-state">{t('parentPortal:homework.empty')}</p>
                        ) : (
                            <ul className="ph-list">
                                {sessions.map((row) => (
                                    <li key={row.id}>
                                        <button type="button" className="ph-row" onClick={() => openSession(row.id)}>
                                            <span className="ph-row-icon" aria-hidden="true"><HiOutlineCamera size={18} /></span>
                                            <span className="ph-row-main">
                                                <span className="ph-row-title">
                                                    {t(`tutor:homework.subjectGuess.${row.subjectGuess}`, { defaultValue: '' })}
                                                    <span className="ph-row-date">{formatDate(row.createdAt, locale)}</span>
                                                </span>
                                                <span className="ph-row-meta">
                                                    {t('parentPortal:homework.summary', {
                                                        solved: row.solved + row.explained,
                                                        total: row.problemCount
                                                    })}
                                                    {row.usedExplainMode && (
                                                        <span className="ph-chip is-explain">
                                                            <HiOutlineSparkles size={12} aria-hidden="true" />
                                                            {t('parentPortal:homework.usedFullAnswers')}
                                                        </span>
                                                    )}
                                                    {(row.struggled || []).length > 0 && (
                                                        <span className="ph-row-struggle">
                                                            <HiOutlineCheckCircle size={12} aria-hidden="true" />
                                                            {t('parentPortal:homework.struggled', { list: row.struggled.join(', ') })}
                                                        </span>
                                                    )}
                                                </span>
                                            </span>
                                            <span className="ph-row-open">{t('parentPortal:homework.open')}</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </>
            ))}
        </div>
    );
};

export default ParentHomeworkPage;