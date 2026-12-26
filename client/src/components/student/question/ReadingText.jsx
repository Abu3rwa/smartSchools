import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { canSpeak, chunkForSpeech, speakChunks, speechLang } from '../../../pages/student/reading/ReadingViewPage/readAloud';
import MarkedText from './MarkedText';
import { plainText } from './textMarks';
import { needsNumbers, paragraphsOf, withTitle } from './readingParagraphs';

const languageOf = (passage, text) => passage.language || (/[\u0600-\u06ff]/.test(text) ? 'ar' : 'en');

/** The text a question is about. It scrolls by itself, so the question stays in place. */
const ReadingText = ({ passage: given }) => {
  const passage = withTitle(given);
  const { t } = useTranslation('studentPractice');
  const titleId = useId();
  const [speaking, setSpeaking] = useState(false);
  const voice = useRef(null);
  const text = String(passage.text || '');
  const paragraphs = paragraphsOf(text);
  const numbered = needsNumbers(paragraphs);

  useEffect(() => () => voice.current?.cancel(), []);

  const listen = () => {
    if (speaking) {
      voice.current?.cancel();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    voice.current = speakChunks(chunkForSpeech([passage.title, plainText(text)].filter(Boolean).join('. ')), {
      lang: speechLang(languageOf(passage, text)),
      rate: 0.9,
      onEnd: () => setSpeaking(false),
    });
  };

  return (
    <section className="sq-text" aria-labelledby={titleId}>
      <div className="sq-text__head">
        <h2 id={titleId} dir="auto">{passage.title || t('question.text.title')}</h2>
        {canSpeak() ? (
          <button type="button" className="sq-listen" onClick={listen} aria-pressed={speaking}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {speaking ? <path d="M7 6v12M17 6v12" /> : <path d="M4 9v6h4l5 4V5L8 9H4zM16.500 8.500a5 5 0 0 1 0 7M19 6a8.500 8.500 0 0 1 0 12" />}
            </svg>
            {t(speaking ? 'question.text.stop' : 'question.text.listen')}
          </button>
        ) : null}
      </div>
      {/* Focusable, so the arrow keys can scroll it. */}
      <div className="sq-text__body" role="group" aria-labelledby={titleId} tabIndex={0}>
        {paragraphs.map((paragraph, index) => (
          <p key={index} dir="auto">
            {numbered ? <span className="sq-text__number">{index + 1}</span> : null}
            <span><MarkedText>{paragraph}</MarkedText></span>
          </p>
        ))}
        {passage.source ? <p className="sq-text__source">{t('question.text.source')} <bdi>{passage.source}</bdi></p> : null}
      </div>
    </section>
  );
};

export default ReadingText;
