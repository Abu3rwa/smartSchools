// An old question often holds the instruction and the sentence in one line:
// "Choose the noun. The dog ran home." They are split only when shown, and
// only when it is clear where the instruction ends. The saved words never
// change.
import { withLineBreaks } from "../../../../components/student/question/markedText.js";

const EN = "choose|find|read|which|what|pick|select|write|complete|fill in|fill|look at|correct|fix|rewrite|combine|join|decide|circle|underline|identify|match|put|use|true or false";
const AR = "اختر|اختاري|اقرأ|جد|أي|اكتب|أكمل|املأ|انظر|صحح|حدد|ضع|رتب|صل|اجمع|صح أم خطأ|صواب أم خطأ";
const STARTS = new RegExp(`^(?:${EN}|${AR})(?![\\p{L}\\p{M}])`, "iu");
// Words for language itself: a question with one of these is about the words
// that follow it, even when those are a question or are not finished.
const ABOUT_WORDS = /(?<![\p{L}\p{M}])(?:sentences?|words?|commas?|marks?|punctuation|letters?|titles?|parts?|answers?|(?:ال)?(?:جملة|جمل|كلمة|كلمات|فاصلة|علامة|حرف|عنوان|جزء|إجابة))(?![\p{L}\p{M}])/iu;
const ASKS_MORE = /^(?:who|whose|whom|which|what|where|when|why|how|من|ما|ماذا|أي|أين|متى|لماذا|كيف|كم)(?![\p{L}\p{M}])/iu;
// What may follow a sentence with a blank: "She ___ home. Use go or went."
const LAST_LINE = /^((?:\([^()]*\)\s*)?)((?:use|write|choose|add|type|pick|اكتب|اكتبي|استخدم|استخدمي|اختر|اختاري|أضف)(?![\p{L}\p{M}]).*)$/isu;
const ORDER_WORD = new RegExp(`^(?:which|what|أي)(?![\\p{L}\\p{M}])`, "iu");
const ABBREVIATION = /(?:^|[\s(])(?:mr|mrs|ms|dr|st|vs|etc|no|e\.g|i\.e|[A-Z])\.$/i;
const BLANK = /_{2,}|\{\{[^}]*\}\}/;
const QUOTES = "\"'“”‘’«»";

const bare = (value) => value.replace(/<\/?(?:b|strong|i|em|u)>|\*\*/gi, "").trim();
const unquoted = (value) => bare(value).replace(new RegExp(`^[${QUOTES}(]+`), "");
const endsWithQuestion = (value) => /[?؟]$/.test(bare(value));
const isInstruction = (value) => endsWithQuestion(value) || STARTS.test(unquoted(value));

// Cutting through a bold or underlined part would break it.
const isWhole = (value) => (value.match(/\*\*/g) || []).length % 2 === 0
  && ["b", "strong", "i", "em", "u"].every((tag) => (
    (value.match(new RegExp(`<${tag}>`, "gi")) || []).length === (value.match(new RegExp(`</${tag}>`, "gi")) || []).length
  ));

const sentencesOf = (value) => {
  const found = [];
  let start = 0;
  for (const match of value.matchAll(new RegExp(`[.?!؟:](?:[${QUOTES})]|</(?:b|strong|i|em|u)>|\\*\\*)*\\s+`, "gi"))) {
    const end = match.index + match[0].length;
    const piece = value.slice(start, end).trim();
    // "Mr. Hill" and "Tom said: come" are not the end of a sentence.
    if (ABBREVIATION.test(bare(piece)) || (bare(piece).endsWith(":") && !STARTS.test(unquoted(piece)))) continue;
    found.push({ text: piece, end });
    start = end;
  }
  found.push({ text: value.slice(start).trim(), end: value.length });
  return found.filter((sentence) => sentence.text);
};

const NUMBER = "\\((\\d{1,2})\\)|\\[(\\d{1,2})\\]";
const isFullSentence = (value) => {
  const text = bare(value).replace(new RegExp(`(?:${NUMBER})$`), "").trim();
  if (BLANK.test(text)) return true;
  return /^["'“«([\d\p{Lu}\p{Script=Arabic}]/u.test(text)
    && /[.!?؟…]["'”»)]*$/.test(text)
    && text.split(/\s+/).length >= 2;
};

// "Which mark is missing? Where is the library" and "What does predict mean?
// Look at the sky and predict the weather." are about the words that follow.
const isAbout = (question, body) => {
  if (!endsWithQuestion(question) || bare(body).split(/\s+/).length < 2) return false;
  const asked = bare(question).match(/^what does (?:the word )?["'“‘]?([\p{L}-]+)["'”’]? mean\?$/iu);
  if (asked) return new RegExp(`(?<!\\p{L})${asked[1]}(?!\\p{L})`, "iu").test(bare(body));
  if (!ABOUT_WORDS.test(bare(question))) return false;
  const isOpen = !/[.!?؟…:]["'”»)]*$/.test(bare(body));
  if (endsWithQuestion(body)) return !ASKS_MORE.test(unquoted(body));
  return isOpen || !STARTS.test(unquoted(body));
};

const splitOneLine = (prompt) => {
  const sentences = sentencesOf(prompt);
  let count = 0;
  // "Omar types this sentence. Which words are the title? I like Night Train."
  if (sentences.length > 2 && !isInstruction(sentences[0].text) && ABOUT_WORDS.test(bare(sentences[0].text))
    && !BLANK.test(prompt) && isInstruction(sentences[1].text)) count = 1;
  // "Read the sentence. Which word is a noun?" can both be instructions.
  while (count < sentences.length - 1 && isInstruction(sentences[count].text)) count += 1;
  if (count === 0) return null;
  const cut = sentences[count - 1];
  const instruction = prompt.slice(0, cut.end).trim();
  const body = prompt.slice(cut.end).trim();
  if (!isWhole(instruction) || !isWhole(body)) return null;
  const afterColon = bare(cut.text).endsWith(":") && !ORDER_WORD.test(unquoted(cut.text)) && body.split(/\s+/).length >= 3;
  // What follows is one more question to answer, not a sentence to work on.
  if (isAbout(cut.text, body)) return { instruction, body };
  const quoted = new RegExp(`^[${QUOTES}]`).test(bare(body));
  if (isInstruction(body) && !BLANK.test(body) && !quoted) return null;
  return afterColon || isFullSentence(body) ? { instruction, body } : null;
};

// "She ___ home. Use go or went." says what to do at the end.
const splitLastLine = (prompt) => {
  const sentences = sentencesOf(prompt);
  if (sentences.length < 2 || !isWhole(prompt)) return null;
  const last = sentences.at(-1).text.match(LAST_LINE);
  const before = prompt.slice(0, sentences.at(-2).end).trim();
  if (!last || BLANK.test(last[2]) || !BLANK.test(before)) return null;
  return { instruction: last[2].trim(), body: `${before} ${last[1]}`.trim() };
};

/** { instruction, body }: body is empty when the question is one piece. */
export const splitPrompt = (value) => {
  // The app adds a blank after "What is the past of go?". It says nothing here.
  const prompt = withLineBreaks(value).trim().replace(/([?؟])\s*_{2,}$/, "$1");
  const line = prompt.indexOf("\n");
  if (line !== -1) return { instruction: prompt.slice(0, line).trim(), body: prompt.slice(line).trim() };
  return splitLastLine(prompt) || splitOneLine(prompt) || { instruction: prompt, body: "" };
};

/**
 * The numbered sentences of a text, or null when it has none. "The dog ran.
 * (1) It was fast. (2)" and "(1) The dog ran. (2) It was fast." read the same.
 */
export const numberedLines = (value) => {
  const text = String(value ?? "").trim();
  const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const listed = lines.map((line) => line.match(/^(\d{1,2})[.)]\s+(.+)$/));
  let found = null;
  if (lines.length > 1 && listed.every(Boolean)) {
    found = listed.map((match) => ({ number: Number(match[1]), text: match[2] }));
  } else {
    const marks = [...text.matchAll(new RegExp(NUMBER, "g"))].map((match) => ({
      number: Number(match[1] || match[2]), from: match.index, to: match.index + match[0].length
    }));
    if (marks.length < 2) return null;
    if (marks[0].from === 0) {
      found = marks.map((mark, index) => ({ number: mark.number, text: text.slice(mark.to, marks[index + 1]?.from).trim() }));
    } else if (marks.at(-1).to === text.length) {
      found = marks.map((mark, index) => ({ number: mark.number, text: text.slice(marks[index - 1]?.to || 0, mark.from).trim() }));
    }
  }
  const inOrder = found?.every((line, index) => line.text && isWhole(line.text) && line.number === found[0].number + index);
  return inOrder ? found : null;
};

/** The same reading text, with every number in front of its sentence. */
export const numbersFirst = (value) => String(value ?? "").split("\n").map((paragraph) => {
  const lines = /[)\]]\s*$/.test(paragraph) ? numberedLines(paragraph) : null;
  return lines ? lines.map((line) => `(${line.number}) ${line.text}`).join(" ") : paragraph;
}).join("\n");

/**
 * What the question page shows: one bold instruction, and the sentence under
 * it. `ask` names the words to use when the question has no instruction.
 */
export const questionParts = ({ prompt, type }) => {
  const { instruction, body } = splitPrompt(prompt);
  if (body) return { instruction, ask: "", body, lines: numberedLines(body) };
  // "This sentence needs a comma: Mei where is your coat?" is a statement.
  const statement = type === "true_false" && /^[^?؟]*:\s/.test(bare(instruction)) && !STARTS.test(unquoted(instruction));
  const plain = statement || !isInstruction(instruction.replace(/[\s_]+$/, ""));
  let ask = "";
  if (plain && type === "true_false") ask = "trueFalse";
  if (plain && type === "fill_in_blank" && BLANK.test(instruction)) ask = "missingWord";
  return ask ? { instruction: "", ask, body: instruction, lines: null } : { instruction, ask: "", body: "", lines: null };
};
