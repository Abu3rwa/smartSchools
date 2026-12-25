import { useTranslation } from 'react-i18next';
import { HiVolumeUp } from 'react-icons/hi';

const WordHelp = ({ word, words, onWord, onHear }) => {
  const { t } = useTranslation(['reading']);
  const definition = word?.definition || word?.meaning || '';
  const simple = word?.simple && word.simple.toLowerCase() !== String(word.original).toLowerCase() ? word.simple : '';

  return (
    <>
      <p className="rs-kicker">{t('reading:story.wordHelp')}</p>
      <div className="rs-word-card" role="status">
        {word ? (
          <>
            <div className="rs-word-head">
              <h2 dir="auto">{word.original}</h2>
              <button type="button" className="rs-button rs-button--dark" onClick={onHear}>
                <HiVolumeUp aria-hidden="true" />
                {t('reading:story.hearIt')}
              </button>
            </div>
            {simple ? <p className="rs-word-simple" dir="auto">{simple}</p> : null}
            {definition && definition !== simple ? (
              <p className={simple ? 'rs-word-more' : 'rs-word-simple'} dir="auto">{definition}</p>
            ) : null}
            {word.exampleSentence ? <p className="rs-word-more" dir="auto">“{word.exampleSentence}”</p> : null}
            {word.arabicMeaning ? <p className="rs-word-arabic" lang="ar" dir="rtl">{word.arabicMeaning}</p> : null}
          </>
        ) : (
          <p className="rs-word-simple">{t(words.length ? 'reading:story.tapWord' : 'reading:story.noWords')}</p>
        )}
      </div>
      {words.length ? (
        <div className="rs-words" role="group" aria-label={t('reading:story.wordsOnPage')}>
          {words.map((item) => (
            <button
              key={item.original}
              type="button"
              className="rs-button rs-button--word"
              aria-pressed={item === word}
              dir="auto"
              onClick={() => onWord(item)}
            >
              {item.original}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
};

export default WordHelp;
