import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { paginateStory } from '../ReadingViewPage/book/bookPagination.js';
import { sliceSegments } from './storyText.js';

const PARAGRAPH_GAP = 14;

/** The same elements StoryPage draws, so a measured page and a shown page always agree. */
const fillSheet = (sheet, slice) => {
  const nodes = [];
  if (slice.start === 0 && slice.paragraph.title) {
    const title = document.createElement('h2');
    title.textContent = slice.paragraph.title;
    nodes.push(title);
  }
  const body = document.createElement('p');
  const number = document.createElement('span');
  number.className = 'rs-number';
  number.textContent = slice.paragraph.number;
  body.append(number);
  sliceSegments(slice).forEach(({ text, word }) => {
    if (!word) {
      body.append(text);
      return;
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'rs-word';
    button.textContent = text;
    body.append(button);
  });
  nodes.push(body);
  sheet.replaceChildren(...nodes);
};

/** Splits the story into pages that fit the space on screen, and again when that changes. */
export const useStoryPages = ({ paragraphs, textSize }) => {
  const [body, setBody] = useState(null);
  const sheetRef = useRef(null);
  const [space, setSpace] = useState({ width: 0, height: 0, fonts: 0 });
  const [pages, setPages] = useState([]);

  useLayoutEffect(() => {
    if (!body) return undefined;
    const update = () => {
      const style = getComputedStyle(body);
      const height = Math.floor(body.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom));
      const width = sheetRef.current?.clientWidth || 0;
      setSpace((previous) => (previous.width === width && previous.height === height
        ? previous
        : { ...previous, width, height }));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(body);
    return () => observer.disconnect();
  }, [body]);

  // A web font that arrives late changes the height of every line.
  useEffect(() => {
    let active = true;
    const again = () => { if (active) setSpace((previous) => ({ ...previous, fonts: previous.fonts + 1 })); };
    document.fonts?.addEventListener?.('loadingdone', again);
    return () => {
      active = false;
      document.fonts?.removeEventListener?.('loadingdone', again);
    };
  }, []);

  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet || !space.width || !space.height || !paragraphs.length) {
      setPages([]);
      return;
    }
    const measure = (slice) => {
      fillSheet(sheet, slice);
      return sheet.getBoundingClientRect().height;
    };
    setPages(paginateStory(paragraphs, measure, { pageHeight: space.height, gap: PARAGRAPH_GAP }));
    sheet.replaceChildren();
  }, [paragraphs, textSize, space]);

  return { bodyRef: setBody, sheetRef, pages };
};
