import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { HiStop, HiVolumeUp } from 'react-icons/hi';
import { levelChoices, sliceSegments } from './storyText.js';
import { TEXT_SIZES } from './storySteps.js';

const Slice = ({ slice, picked, onWord }) => (
  <div>
    {slice.start === 0 && slice.paragraph.title ? <h2>{slice.paragraph.title}</h2> : null}
    <p>
      <span className="rs-number">{slice.paragraph.number}</span>
      {sliceSegments(slice).map(({ start, text, word }) => (word ? (
        <button
          key={start}
          type="button"
          className="rs-word"
          aria-pressed={picked === word}
          onClick={() => onWord(word)}
        >
          {text}
        </button>
      ) : text))}
    </p>
  </div>
);

/** The story: always on screen, whatever the panel beside it shows. */
const StoryPage = memo(({
  page,
  pageIndex,
  pageCount,
  bodyRef,
  sheetRef,
  textSize,
  onTextSize,
  levels,
  levelIndex,
  recommendedIndex,
  onLevel,
  listening,
  onListen,
  slow,
  onSlow,
  onPrepareListen,
  canListen,
  picked,
  onWord,
  onPage,
  onPointerDown,
  onPointerUp,
  direction,
  textDirection,
  languageCode,
}) => {
  const { t } = useTranslation(['reading']);
  const choices = levelChoices(levels, recommendedIndex);

  return (
    <article className="rs-story">
      <div className="rs-tools">
        {canListen ? (
          <>
            <button
              type="button"
              className="rs-button rs-button--main"
              onClick={onListen}
              onPointerEnter={onPrepareListen}
              onFocus={onPrepareListen}
            >
              {listening ? <HiStop aria-hidden="true" /> : <HiVolumeUp aria-hidden="true" />}
              {t(listening ? 'reading:view.stop' : 'reading:view.listen')}
            </button>
            <button type="button" className="rs-button rs-button--toggle" aria-pressed={slow} onClick={onSlow}>
              {t('reading:story.slow')}
            </button>
          </>
        ) : null}
        {choices.length ? (
          <select
            className="rs-level"
            aria-label={t('reading:view.levelsLabel')}
            value={levelIndex}
            onChange={(event) => onLevel(Number(event.target.value))}
          >
            {choices.map(({ index, grade, forYou }) => (
              <option key={index} value={index}>
                {t('reading:view.gradeLevel', { level: grade })}{forYou ? ` · ${t('reading:view.forYou')}` : ''}
              </option>
            ))}
          </select>
        ) : null}
        <div className="rs-sizes" role="group" aria-label={t('reading:story.textSize')}>
          <button
            type="button"
            className="rs-button is-small"
            aria-label={t('reading:story.smaller')}
            disabled={textSize <= TEXT_SIZES.min}
            onClick={() => onTextSize(-TEXT_SIZES.step)}
          >
            <span aria-hidden="true">A</span>
          </button>
          <button
            type="button"
            className="rs-button is-big"
            aria-label={t('reading:story.bigger')}
            disabled={textSize >= TEXT_SIZES.max}
            onClick={() => onTextSize(TEXT_SIZES.step)}
          >
            <span aria-hidden="true">A</span>
          </button>
        </div>
      </div>

      <div
        className="rs-body"
        ref={bodyRef}
        dir={textDirection}
        lang={languageCode || undefined}
        style={{ fontSize: `${textSize}px` }}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
      >
        <div className="rs-column">
          <div className="rs-sheet" ref={sheetRef} aria-hidden="true" />
          {(page || []).map((slice) => (
            <Slice key={`${slice.paragraph.key}-${slice.start}`} slice={slice} picked={picked} onWord={onWord} />
          ))}
        </div>
      </div>

      <div className="rs-turn" dir={direction}>
        <button type="button" className="rs-button" disabled={pageIndex <= 0} onClick={() => onPage(-1)}>
          {t('reading:story.back')}
        </button>
        <span role="status">{t('reading:book.pageProgress', { page: pageIndex + 1, total: Math.max(1, pageCount) })}</span>
        <button
          type="button"
          className="rs-button rs-button--main"
          disabled={pageIndex >= pageCount - 1}
          onClick={() => onPage(1)}
        >
          {t('reading:book.nextPage')}
        </button>
      </div>
    </article>
  );
});

StoryPage.displayName = 'StoryPage';

export default StoryPage;
