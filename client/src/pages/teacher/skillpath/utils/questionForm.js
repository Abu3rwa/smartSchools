// A question between the server's fields and what a teacher fills in on the
// page. An answer may be written as the choice itself, its letter or its number.

const clean = (value) => String(value ?? "").trim();
const same = (left, right) => clean(left).toLowerCase() === clean(right).toLowerCase();

export const LETTERS = "ABCDEFGHIJ";
export const CHOICE_TYPES = ["multiple_choice", "multiple_select"];

const choiceIndex = (options, wanted) => {
  const byText = options.findIndex((option) => clean(wanted) && same(option, wanted));
  if (byText !== -1) return byText;
  const word = clean(wanted).toUpperCase();
  if (/^[A-J]$/.test(word)) return LETTERS.indexOf(word) < options.length ? LETTERS.indexOf(word) : -1;
  if (/^[1-9]$/.test(word)) return Number(word) <= options.length ? Number(word) - 1 : -1;
  return -1;
};

export const rightChoices = (type, options, answer) => {
  const parts = type === "multiple_select" ? clean(answer).split("|") : [answer];
  return [...new Set(parts.map((part) => choiceIndex(options, part)).filter((index) => index !== -1))];
};

// A choice that holds the sign between two answers is named by its letter.
const nameOf = (options, index) => (options[index].includes("|") ? LETTERS[index] : clean(options[index]));

// The first line of a question is its instruction, when there is more than one.
const instructionOf = (prompt) => {
  const text = clean(prompt);
  const end = text.indexOf("\n");
  return end === -1 ? { instruction: "", prompt: text } : { instruction: clean(text.slice(0, end)), prompt: clean(text.slice(end)) };
};
const withInstruction = ({ instruction, prompt }) => {
  const line = clean(instruction).replace(/\s+/g, " ");
  return line && clean(prompt) ? `${line}\n${clean(prompt)}` : clean(prompt);
};

export const openForm = (question) => {
  const options = (question.options || []).map(String);
  return {
    type: question.type || "",
    ...instructionOf(question.prompt),
    options,
    right: rightChoices(question.type, options, question.answer),
    answer: question.answer || "",
    passage: question.passage || "",
    hint: question.hint || "",
    explanation: question.explanation || "",
    standardId: question.standardId || question.suggestedStandardId || ""
  };
};

export const fieldsOf = (form) => {
  const base = {
    type: form.type,
    prompt: withInstruction(form),
    passage: clean(form.passage),
    hint: clean(form.hint),
    explanation: clean(form.explanation)
  };
  if (!CHOICE_TYPES.includes(form.type)) return { ...base, options: form.options, answer: clean(form.answer) };
  // An empty choice disappears, and the right ones keep pointing at their words.
  const kept = form.options.map((text, index) => ({ text: clean(text), index })).filter((option) => option.text);
  const options = kept.map((option) => option.text);
  const answer = kept
    .map((option, place) => (form.right.includes(option.index) ? nameOf(options, place) : ""))
    .filter(Boolean)
    .join("|");
  return { ...base, options, answer };
};

export const markRight = (form, index) => ({
  ...form,
  right: form.type === "multiple_select"
    ? (form.right.includes(index) ? form.right.filter((entry) => entry !== index) : [...form.right, index])
    : [index]
});

export const removeChoice = (form, index) => ({
  ...form,
  options: form.options.filter((_, place) => place !== index),
  right: form.right.filter((entry) => entry !== index).map((entry) => (entry > index ? entry - 1 : entry))
});

/** Which one-tap fix a waiting question gets. */
export const fixFor = (row) => {
  const [first] = row.problems || [];
  if (!first) return "none";
  if (first.kind === "answer" && row.type === "true_false") return "true_false";
  if (first.kind === "answer" && row.type === "multiple_choice" && (row.options || []).length > 1) return "choice";
  if (first.kind === "answer" && ["fill_in_blank", "numeric_response", ""].includes(row.type || "")) return "write";
  if (first.kind === "standard") return "standard";
  if (first.kind === "duplicate") return "duplicate";
  return "edit";
};

/** The two or three standards to offer first: the best match, then its neighbours. */
export const standardChoices = (row, standards) => {
  const best = standards.findIndex((standard) => standard._id === row.suggestedStandardId);
  if (best === -1) return { best: null, others: standards.slice(0, 2) };
  const others = [standards[best + 1], standards[best - 1], standards[best + 2], standards[best - 2]].filter(Boolean).slice(0, 1);
  return { best: standards[best], others };
};

export const groupByStandard = (rows, standards) => standards
  .map((standard) => ({ standard, rows: rows.filter((row) => row.standardId === standard._id) }))
  .filter((group) => group.rows.length > 0);

/** The right answer in words, for a line on the page. */
export const answerWords = (question, t) => {
  const { type, options = [], answer = "" } = question;
  if (type === "true_false") {
    const word = clean(answer).toLowerCase();
    return ["true", "false"].includes(word) ? t(`play.${word}`) : answer;
  }
  if (CHOICE_TYPES.includes(type)) {
    const right = rightChoices(type, options, answer);
    if (right.length > 0) return right.sort((a, b) => a - b).map((index) => options[index]).join(", ");
  }
  if (type === "matching") return answer.split("|").map((pair) => pair.split("::").map(clean).join(" = ")).join(", ");
  if (type === "fill_in_blank") return answer.split(/[~|]/).map(clean).join(" / ");
  return answer;
};
