import history from '../../../../assets/reading-covers/history.svg';
import technology from '../../../../assets/reading-covers/technology.svg';
import nature from '../../../../assets/reading-covers/nature.svg';
import science from '../../../../assets/reading-covers/science.svg';
import people from '../../../../assets/reading-covers/people.svg';
import story from '../../../../assets/reading-covers/story.svg';
import locked from '../../../../assets/reading-covers/locked.svg';
import { coverName } from './coverName.js';

const FILES = { history, technology, nature, science, people, story, locked };

const ChapterCover = ({ chapter, className }) => (
  <div className={className}>
    <img src={FILES[coverName(chapter)]} alt="" width="180" height="170" />
  </div>
);

export default ChapterCover;
