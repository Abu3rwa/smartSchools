// Turns the server's answer summary into what the teacher's live answer panel draws:
// names instead of ids, a share per option and who still has to answer.

export const PRESENCE_LABELS = {
  in_lesson: "In the lesson",
  away: "Away from the tab",
  disconnected: "Offline",
  not_joined: "Not joined",
};

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export const buildAnswerPanel = (summary, roster = []) => {
  if (!summary) return null;
  const byId = new Map(roster.map((student) => [String(student.studentId), student]));
  const nameOf = (studentId) => byId.get(String(studentId))?.name || "Student";
  const answered = Number(summary.answered) || 0;
  const total = Number(summary.total) || 0;
  const options = (summary.options || []).map((option, index) => ({
    id: option.id,
    letter: LETTERS[index] || String(index + 1),
    text: option.text,
    correct: Boolean(option.correct),
    count: Number(option.count) || 0,
    percent: answered ? Math.round(((Number(option.count) || 0) / answered) * 100) : 0,
    names: (option.studentIds || []).map(nameOf).sort((a, b) => a.localeCompare(b)),
  }));
  const students = (summary.students || [])
    .map((row) => ({ ...row, name: nameOf(row.studentId) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const notAnswered = (summary.notAnswered || [])
    .map((studentId) => {
      const presence = byId.get(String(studentId))?.presence || "not_joined";
      return { studentId, name: nameOf(studentId), presence, label: PRESENCE_LABELS[presence] || PRESENCE_LABELS.not_joined };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    answered,
    total,
    progress: total ? Math.min(100, Math.round((answered / total) * 100)) : 0,
    correct: Number(summary.correct) || 0,
    wrong: Number(summary.wrong) || 0,
    pending: Number(summary.pending) || 0,
    changed: Number(summary.changed) || 0,
    levelled: Boolean(summary.levelled),
    showOptions: options.length > 0,
    options,
    students,
    notAnswered,
  };
};

/** Seconds left on a question countdown, or null when none runs. */
export const secondsLeft = (endsAt, now = Date.now()) => {
  if (!endsAt) return null;
  const end = new Date(endsAt).getTime();
  if (!Number.isFinite(end)) return null;
  return Math.max(0, Math.ceil((end - now) / 1000));
};

export const formatSeconds = (seconds) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

const SETTINGS_KEY = "liveLessons.consoleSettings";
export const DEFAULT_CONSOLE_SETTINGS = { showNames: true, allowAnswerChange: true };

export const readConsoleSettings = (storage = globalThis.localStorage) => {
  try {
    const saved = JSON.parse(storage?.getItem(SETTINGS_KEY) || "{}");
    return {
      showNames: typeof saved.showNames === "boolean" ? saved.showNames : DEFAULT_CONSOLE_SETTINGS.showNames,
      allowAnswerChange: typeof saved.allowAnswerChange === "boolean"
        ? saved.allowAnswerChange
        : DEFAULT_CONSOLE_SETTINGS.allowAnswerChange,
    };
  } catch {
    return { ...DEFAULT_CONSOLE_SETTINGS };
  }
};

export const saveConsoleSettings = (settings, storage = globalThis.localStorage) => {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Private browsing can refuse storage; the setting still applies for this lesson.
  }
};

/** Who pressed "I'm stuck" or "Too fast", as names, for the signals strip on the teacher panel. */
export const buildSignalList = (signals, roster = []) => {
  const byId = new Map(roster.map((student) => [String(student.studentId), student]));
  const names = (ids) => (Array.isArray(ids) ? ids : [])
    .map((studentId) => byId.get(String(studentId))?.name || "Student")
    .sort((a, b) => a.localeCompare(b));
  const stuck = names(signals?.stuck);
  const tooFast = names(signals?.tooFast);
  return { stuck, tooFast, any: stuck.length + tooFast.length > 0 };
};
