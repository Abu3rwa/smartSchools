import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import useTeacherMessages from '../hooks/useTeacherMessages';

// A reminder leads to the work it is about.
const OPEN_TEXTS = { practice_reminder: 'openPractice', quiz_reminder: 'openQuiz' };

const TeacherMessages = () => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'studentTeacherMessages' });
    const { messages, dismiss } = useTeacherMessages();

    if (messages.length === 0) return null;

    const handleDismiss = (id) => dismiss(id).catch(() => toast.error(t('dismissFailed')));

    return (
        <section className="student-teacher-messages" aria-label={t('title')}>
            <ul>
                {messages.map(({ _id, metadata }) => (
                    <li key={_id} data-kind={metadata.kind}>
                        <p>
                            <strong>{t('title')}:</strong> {t(metadata.kind, { subject: metadata.subjectName })}
                        </p>
                        {OPEN_TEXTS[metadata.kind] && metadata.assignmentId && (
                            <Link to={`/portal/practice/${metadata.assignmentId}`}>{t(OPEN_TEXTS[metadata.kind])}</Link>
                        )}
                        <button type="button" onClick={() => handleDismiss(_id)}>{t('dismiss')}</button>
                    </li>
                ))}
            </ul>
        </section>
    );
};

export default TeacherMessages;
