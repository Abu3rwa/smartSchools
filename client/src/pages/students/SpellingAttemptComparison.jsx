import { useTranslation } from 'react-i18next';
import { groupMarkedLetters, markSpellingLetters } from './spelling/spellingLetters';

/**
 * A wrong answer shows the right spelling with the letters the student missed
 * marked, and what the student wrote with the extra or wrong letters struck
 * through. Marks are boxes and lines as well as colour, and a screen reader
 * hears both words in a sentence.
 */
const Letters = ({ letters, flag, className }) => (
    <span className={className} dir="ltr" aria-hidden="true">
        {groupMarkedLetters(letters, flag).map((group, index) => (group.marked
            ? <mark key={index} className="spl-letter">{group.text}</mark>
            : <span key={index}>{group.text}</span>))}
    </span>
);

const SpellingAttemptComparison = ({ typed, correct, size = 'normal', showTyped = true }) => {
    const { t } = useTranslation('spelling');
    const answer = String(typed ?? '').trim();
    const marks = markSpellingLetters(answer, correct);
    return (
        <span className={`spl-compare spl-compare--${size}`}>
            <span className="spl-sr">{t('studentPage.compareAria', { correct, typed: answer })}</span>
            <Letters letters={marks.word} flag="missed" className="spl-compare__word" />
            {showTyped && answer && (
                <span className="spl-compare__typed" aria-hidden="true">
                    {t('studentPage.youWrote')}{' '}
                    <Letters letters={marks.typed} flag="extra" className="spl-compare__typed-letters" />
                </span>
            )}
        </span>
    );
};

export default SpellingAttemptComparison;
