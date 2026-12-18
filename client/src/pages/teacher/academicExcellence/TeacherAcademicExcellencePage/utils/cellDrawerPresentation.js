// Small pure helpers for the student evidence panel: moving between the
// students and standards the grid shows, and the numbers behind the score bar.

export const neighbourId = (order, currentId, step) => {
  const list = Array.isArray(order) ? order.map(String) : [];
  const index = list.indexOf(String(currentId));
  if (index < 0) return null;
  const target = index + step;
  return target >= 0 && target < list.length ? list[target] : null;
};

export const positionIn = (order, currentId) => {
  const list = Array.isArray(order) ? order.map(String) : [];
  const index = list.indexOf(String(currentId));
  return index < 0 ? null : { index: index + 1, total: list.length };
};

// ↑ ↓ move between students, ← → between standards. In a right-to-left page
// "next" is on the left, so the horizontal keys swap.
export const arrowMove = (key, { rtl = false } = {}) => {
  if (key === 'ArrowUp') return { axis: 'student', step: -1 };
  if (key === 'ArrowDown') return { axis: 'student', step: 1 };
  if (key === 'ArrowLeft') return { axis: 'standard', step: rtl ? 1 : -1 };
  if (key === 'ArrowRight') return { axis: 'standard', step: rtl ? -1 : 1 };
  return null;
};

export const clampPercent = (value) => {
  const number = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(number)) return null;
  return Math.min(100, Math.max(0, number));
};

export const formatDrawerDate = (value, language = 'en') => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
  try {
    const locale = String(language).startsWith('en') ? 'en-GB' : language;
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
};

// Whole-class share that met, from the same counts the queue card uses.
export const classMetShare = (summary) => {
  const met = Number(summary?.met) || 0;
  const assessed = met + (Number(summary?.notYet) || 0) + (Number(summary?.approaching) || 0);
  return {
    met,
    assessed,
    percent: assessed > 0 ? Math.round((met / assessed) * 100) : null
  };
};

// The 0–4 teacher check stores score × 25 percent.
export const teacherCheckScoreOf = (entry) => (
  entry && Number.isFinite(Number(entry.percent)) ? Math.round(Number(entry.percent) / 25) : null
);
