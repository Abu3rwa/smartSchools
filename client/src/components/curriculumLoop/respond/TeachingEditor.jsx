import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import curriculumLoopService from '../../../services/curriculumLoopService';

const MAX_LENGTH = 2000;

/** What the class reads before the questions: a short explanation and one worked example. */
const TeachingEditor = ({ teaching, onChange, onWriting, writing, scope, studentIds, language }) => {
    const { t } = useTranslation('respond');
    const id = useId();
    const alive = useRef(true);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        alive.current = true;
        return () => { alive.current = false; };
    }, []);

    const write = async () => {
        setFailed(false);
        onWriting(true);
        try {
            const written = await curriculumLoopService.writeTeaching({ scope, studentIds, language });
            if (alive.current) onChange(written);
        } catch {
            if (alive.current) setFailed(true);
        } finally {
            if (alive.current) onWriting(false);
        }
    };

    const field = (key, rows) => (
        <label>
            <span className="rs-label">{t(`teaching.${key}`)}</span>
            <textarea
                className="rs-input rs-area"
                dir="auto"
                rows={rows}
                maxLength={MAX_LENGTH}
                value={teaching[key]}
                disabled={writing}
                placeholder={t(`teaching.${key}Hint`)}
                onChange={(event) => onChange({ ...teaching, [key]: event.target.value })}
            />
        </label>
    );

    return (
        <section className="rs-section" aria-labelledby={`${id}-title`} aria-busy={writing}>
            <h3 id={`${id}-title`}>{t('teaching.title')}</h3>
            <p className="rs-hint">{t('teaching.text')}</p>
            {field('explanation', 3)}
            {field('example', 8)}
            <button type="button" className="rs-way" onClick={write} disabled={writing || studentIds.length === 0}>
                <b>{t(writing ? 'teaching.writing' : 'teaching.write')}</b>
                <span>{t('teaching.writeText')}</span>
            </button>
            {failed && <div className="rs-box error" role="alert"><b>{t('teaching.failed')}</b>{t('teaching.failedText')}</div>}
        </section>
    );
};

export default TeachingEditor;
