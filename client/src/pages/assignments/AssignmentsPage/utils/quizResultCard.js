/**
 * Pure data for the downloadable quiz result card. The card is drawn in the
 * browser and never uploaded, so everything it shows comes from here.
 */

const ARABIC_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export const hasArabicScript = (text) => ARABIC_SCRIPT.test(String(text || ""));

const toFiniteNumber = (value) => {
  if (value === "" || value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const formatScore = (value) =>
  Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);

const formatDate = (date, locale) =>
  new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);

/** A score can go on a card only when it is final: a number within 0..max. */
export const canBuildQuizResultCard = ({ marks, maxMarks } = {}) => {
  const score = toFiniteNumber(marks);
  const max = toFiniteNumber(maxMarks);
  return score !== null && max !== null && max > 0 && score >= 0 && score <= max;
};

const fileNamePart = (text) =>
  String(text || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .slice(0, 40)
    .replace(/^-+|-+$/g, "");

export const quizResultCardFileName = ({ studentName, quizTitle }) => {
  const parts = [fileNamePart(studentName), fileNamePart(quizTitle)].filter(Boolean);
  return `${parts.length ? parts.join("-") : "quiz-result"}.png`;
};

export const buildQuizResultCard = ({
  student,
  assignment,
  marks,
  maxMarks,
  date,
}) => {
  if (!canBuildQuizResultCard({ marks, maxMarks })) {
    throw new Error("quiz_result_card_needs_final_score");
  }
  const score = Number(marks);
  const max = Number(maxMarks);
  const parsedDate = date ? new Date(date) : new Date();
  const cardDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const studentName =
    student?.fullName ||
    `${student?.firstName || ""} ${student?.lastName || ""}`.trim();
  const quizTitle = String(assignment?.title || "").trim();

  return {
    studentName,
    arabicName: String(student?.arabicName || "").trim(),
    className: assignment?.class?.name || "",
    subjectName: assignment?.subject?.name || "",
    quizTitle,
    score: formatScore(score),
    maxScore: formatScore(max),
    progress: score / max,
    percent: `${Math.round((score / max) * 100)}%`,
    dateEn: formatDate(cardDate, "en-GB"),
    dateAr: formatDate(cardDate, "ar"),
    fileName: quizResultCardFileName({ studentName, quizTitle }),
  };
};

/**
 * Split text into at most maxLines lines that each fit maxWidth, using the
 * caller's measure function (canvas measureText in the browser). The last
 * line is shortened with an ellipsis when the text does not fit.
 */
export const wrapTextLines = ({ text, maxWidth, maxLines, measure }) => {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  let index = 0;

  for (; index < words.length; index += 1) {
    const candidate = current ? `${current} ${words[index]}` : words[index];
    if (!current || measure(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }
    lines.push(current);
    current = words[index];
    if (lines.length === maxLines) break;
  }

  if (lines.length < maxLines) {
    if (current) lines.push(current);
    return lines.map((line) => fitWithEllipsis(line, maxWidth, measure));
  }

  // More text remains than fits: shorten the last allowed line.
  const last = `${lines[maxLines - 1]} ${words.slice(index).join(" ")}`;
  lines[maxLines - 1] = fitWithEllipsis(last, maxWidth, measure, true);
  return lines;
};

const fitWithEllipsis = (line, maxWidth, measure, forceEllipsis = false) => {
  if (!forceEllipsis && measure(line) <= maxWidth) return line;
  let shortened = line;
  while (shortened.length > 1 && measure(`${shortened}…`) > maxWidth) {
    shortened = shortened.slice(0, -1);
  }
  return `${shortened.trimEnd()}…`;
};
