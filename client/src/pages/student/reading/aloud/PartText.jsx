import { Fragment, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { issuesByIndex, markedTokens } from '../fluency/fluencyText.js';
import { textPieces } from './aloudView.js';

// A short part has room for larger words.
const textClass = (part) => `ra-text${part.wordCount <= 55 ? ' is-short' : ''}`;

const MARKS = { s: 'is-swapped', k: 'is-skipped', e: 'is-ending' };

/** The part to read. The yellow word follows the teacher's recording and stays in view. */
export const PartText = ({ part, currentWord, picked, onWord }) => {
  const box = useRef(null);
  const yellow = useRef(null);

  useEffect(() => {
    const frame = box.current;
    const word = yellow.current;
    if (!frame || !word || currentWord < 0) return;
    const [view, spot] = [frame.getBoundingClientRect(), word.getBoundingClientRect()];
    if (spot.top < view.top || spot.bottom > view.bottom - spot.height) {
      frame.scrollTop += spot.top - view.top - spot.height;
    }
  }, [currentWord]);

  return (
    // The box scrolls, so the keyboard has to be able to reach it.
    <div className={textClass(part)} ref={box} dir="ltr" lang="en" tabIndex={0}>
      <p>
        {textPieces(part.text, part.vocabulary, currentWord).map(({ start, text, word, current }) => {
          if (word) {
            return (
              <button
                key={start}
                type="button"
                ref={current ? yellow : undefined}
                className={`rs-word${current ? ' is-now' : ''}`}
                aria-pressed={picked === word}
                onClick={() => onWord(word)}
              >
                {text}
              </button>
            );
          }
          return current
            ? <mark key={start} ref={yellow}>{text}</mark>
            : <Fragment key={start}>{text}</Fragment>;
        })}
      </p>
    </div>
  );
};

/** The same text after a reading, with the words to look at again. */
export const MarkedText = ({ part, attempt, onHear }) => {
  const { t } = useTranslation(['reading']);
  const tokens = markedTokens(part.text, attempt.statusMap);
  const heard = issuesByIndex(attempt.issues);

  return (
    <div className={textClass(part)} dir="ltr" lang="en" tabIndex={0}>
      <p>
        {tokens.map((token, index) => {
          const before = index ? part.text.slice(tokens[index - 1].end, token.start) : '';
          const mark = MARKS[token.status];
          if (!mark) return <Fragment key={token.start}>{before}{token.word}</Fragment>;
          const label = heard.get(index)
            ? t('reading:fluency.heardAs', { word: heard.get(index) })
            : t('reading:fluency.markedWord', { word: token.word });
          return (
            <Fragment key={token.start}>
              {before}
              <button type="button" className={`ra-mark ${mark}`} title={label} aria-label={label} onClick={() => onHear(token.word)}>
                {token.word}
              </button>
            </Fragment>
          );
        })}
        {tokens.length ? part.text.slice(tokens[tokens.length - 1].end) : null}
      </p>
      {attempt.issues?.length ? (
        <ul className="ra-legend" dir="auto" lang={undefined}>
          <li className="ra-mark is-swapped">{t('reading:fluency.legendDifferent')}</li>
          <li className="ra-mark is-skipped">{t('reading:fluency.legendSkipped')}</li>
          <li className="ra-mark is-ending">{t('reading:fluency.legendEnding')}</li>
        </ul>
      ) : null}
    </div>
  );
};
