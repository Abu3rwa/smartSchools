export function localizedGameText(value, language) {
  if (!value) return "";
  if (typeof value === "string") return value;
  const lang = language === "ar" ? "ar" : "en";
  return value[lang] || value.en || value.ar || "";
}

export function gradeRangeLabel(grades = []) {
  if (!Array.isArray(grades) || grades.length === 0) return "";
  const sorted = [...grades].sort((a, b) => a - b);
  return sorted.length === 1
    ? `${sorted[0]}`
    : `${sorted[0]}–${sorted[sorted.length - 1]}`;
}

export const subjectKey = (subject) => `learningGames:subjects.${subject}`;
