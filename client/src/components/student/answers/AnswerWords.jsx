import { useTranslation } from 'react-i18next';
import MarkedText from '../question/MarkedText';

/** An answer in words. Steps and blanks are numbered; pairs and several choices get a line each. */
const AnswerWords = ({ words }) => {
    const { t } = useTranslation('studentPractice');
    if (!words) return <p className="sa-words">{t('history.noAnswer')}</p>;
    if (words.kind === 'text') return <p className="sa-words" dir="auto"><MarkedText>{words.lines[0]}</MarkedText></p>;
    const List = words.kind === 'steps' ? 'ol' : 'ul';
    return (
        <List className="sa-words">
            {words.lines.map((entry, index) => <li key={index}><bdi><MarkedText>{entry}</MarkedText></bdi></li>)}
        </List>
    );
};

export default AnswerWords;
