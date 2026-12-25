export const vocabularyKey = (word) => String(word || "")
  .normalize("NFKC")
  .toLocaleLowerCase()
  .replace(/\s+/g, " ")
  .trim();

/**
 * One entry per word a student can tap. The meaning written for this story fits best;
 * the school's word list adds what the story does not have: the Arabic meaning, an
 * example sentence, or a definition the story left out.
 */
export const mergeVocabularyEntries = (listedWords = [], lessonVocabulary = []) => {
  const merged = new Map();
  for (const word of listedWords) {
    const key = vocabularyKey(word.normalizedWord || word.word);
    if (!key) continue;
    merged.set(key, {
      original: word.word,
      simple: "",
      definition: word.meaning || "",
      meaning: word.meaning || "",
      arabicMeaning: word.arabicMeaning || "",
      exampleSentence: word.exampleSentence || "",
      form: word.form || "",
      baseWord: word.baseWord || "",
    });
  }
  const fromLesson = new Set();
  for (const item of lessonVocabulary) {
    const key = vocabularyKey(item.original);
    if (!key || fromLesson.has(key)) continue;
    fromLesson.add(key);
    const listed = merged.get(key);
    merged.set(key, {
      ...listed,
      original: item.original,
      simple: item.simple || "",
      definition: item.definition || listed?.definition || "",
    });
  }
  return [...merged.values()];
};
