import { Dialog } from '@mui/material';
import SpellingAttemptComparison from '../SpellingAttemptComparison';
import { formatDay } from './spellingDates';
import { MarkIcon } from './SpellingIcons';
import { isSkippedAttempt } from './spellingStudentModel';

const Words = ({ title, words, kind, t }) => (
    <section className="spl-details__part">
        <h3>{title}</h3>
        {words.length ? (
            <ul className="spl-details__chips">
                {words.map((attempt) => (
                    <li key={attempt._id || attempt.sequence} className={`spl-chipword is-${kind}`}>
                        <MarkIcon kind={kind} size={18} />
                        <bdi dir="ltr">{attempt.wordSnapshot}</bdi>
                    </li>
                ))}
            </ul>
        ) : <p className="spl-muted">{t('none')}</p>}
    </section>
);

/**
 * "See words" for one past test: right, wrong and skipped words, what the
 * student wrote, words the teacher accepted, and the practice passage.
 */
const SpellingSessionDetails = ({ entry, passage, passageLoading, onClose, t, language, direction }) => {
    const attempts = entry?.attempts || [];
    const mode = entry?.mode;
    const right = attempts.filter((attempt) => attempt.correct);
    const skipped = attempts.filter((attempt) => isSkippedAttempt(attempt, mode));
    const wrong = attempts.filter((attempt) => !attempt.correct && !isSkippedAttempt(attempt, mode));
    // What the student wrote, for wrong words and for words the teacher accepted later.
    const answers = attempts.filter((attempt) => (
        mode === 'self-serve'
        && String(attempt.studentInput ?? '').trim()
        && (!attempt.correct || attempt.correctedAt)
    ));

    return (
        <Dialog
            open={Boolean(entry)}
            onClose={onClose}
            fullWidth
            maxWidth="sm"
            aria-labelledby="spl-details-title"
            PaperProps={{ className: 'sp-page sp-headings spl spl-dialog', dir: direction }}
        >
            <div className="spl-details">
                <header className="spl-details__head">
                    <h2 id="spl-details-title">{t('sessionDetails')}</h2>
                    {entry && <p className="spl-muted">{formatDay(entry.startedAt, language)}</p>}
                </header>
                <div className="spl-details__body">
                    <Words title={t('correctWords')} words={right} kind="right" t={t} />
                    <Words title={t('incorrectWords')} words={wrong} kind="wrong" t={t} />
                    {answers.length > 0 && (
                        <section className="spl-details__part">
                            <h3>{t('answerComparison')}</h3>
                            <ul className="spl-details__answers">
                                {answers.map((attempt) => (
                                    <li key={attempt._id || attempt.sequence} className={attempt.correctedAt && attempt.correct ? 'is-accepted' : ''}>
                                        {attempt.correctedAt && attempt.correct ? (
                                            <>
                                                <span>
                                                    {t('yourAnswerLabel')} <bdi dir="ltr" className="spl-strong">{String(attempt.studentInput).trim()}</bdi>
                                                    {' · '}<bdi dir="ltr">{attempt.wordSnapshot}</bdi>
                                                </span>
                                                <span className="spl-tag is-good">
                                                    <MarkIcon kind="right" size={16} />
                                                    {t('acceptedByTeacher')}
                                                </span>
                                            </>
                                        ) : (
                                            <SpellingAttemptComparison typed={attempt.studentInput} correct={attempt.wordSnapshot} />
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                    {skipped.length > 0 && <Words title={t('skippedWords')} words={skipped} kind="skipped" t={t} />}
                    {passageLoading && (
                        <p className="spl-loading" role="status">
                            <span className="spl-spinner" aria-hidden="true" />
                            {t('practicePassageLoading')}
                        </p>
                    )}
                    {!passageLoading && passage && (
                        <section className="spl-details__part">
                            <h3>{t('practicePassage')}</h3>
                            <p className="spl-muted">{t('practicePassageHint')}</p>
                            {(passage.missedWords || []).length > 0 && (
                                <ul className="spl-details__chips">
                                    {passage.missedWords.map((word) => (
                                        <li key={word} className="spl-chipword is-skipped"><bdi dir="ltr">{word}</bdi></li>
                                    ))}
                                </ul>
                            )}
                            <p className="spl-passage" dir="auto">{passage.content}</p>
                        </section>
                    )}
                </div>
                <footer className="spl-details__foot">
                    <button type="button" className="spl-secondary spl-secondary--auto" onClick={onClose}>{t('close')}</button>
                </footer>
            </div>
        </Dialog>
    );
};

export default SpellingSessionDetails;
