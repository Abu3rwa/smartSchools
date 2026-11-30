/**
 * The homework helper is one screen at a time. Every step change and every
 * server error goes through this pure reducer so the page stays a view and the
 * transitions stay testable without a browser.
 */

export const HOMEWORK_STEPS = ['start', 'crop', 'reading', 'problems', 'lesson', 'chat'];

export const initialHomeworkState = {
  step: 'start',
  file: null,
  lesson: null,
  data: null,
  problemIndex: null,
  mode: 'guide',
  messages: [],
  error: null
};

const ERROR_KEYS = {
  HOMEWORK_DISABLED_PLATFORM: 'platformOff',
  HOMEWORK_OFF: 'off',
  HOMEWORK_SCHOOL_LIMIT: 'schoolLimit',
  HOMEWORK_DAILY_LIMIT: 'dailyLimit',
  TUTOR_NO_CREDIT: 'noCredit',
  HOMEWORK_UNREADABLE: 'unreadable',
  HOMEWORK_SUBJECT_UNSUPPORTED: 'subjectUnsupported',
  HOMEWORK_AI_FAILED: 'aiFailed',
  HOMEWORK_AI_EMPTY: 'aiFailed',
  HOMEWORK_SESSION_FULL: 'sessionFull',
  HOMEWORK_TURN_IN_PROGRESS: 'turnInProgress',
  HOMEWORK_MODE_NOT_ALLOWED: 'modeNotAllowed',
  HOMEWORK_EXPLAIN_BLOCKED: 'explainBlocked',
  HOMEWORK_BAD_IMAGE: 'badImage',
  HOMEWORK_NOT_FOUND: 'notFound',
  HOMEWORK_LESSON_NOT_FOUND: 'lessonNotFound',
  TUTOR_SCHOOL_OFF: 'off',
  TUTOR_AI_FAILED: 'aiFailed',
  TUTOR_AI_EMPTY: 'aiFailed',
  TUTOR_UNAVAILABLE: 'platformOff',
  TUTOR_CLASS_LOCKED: 'classLocked',
  TUTOR_CLASS_PAUSED: 'classPaused',
  TUTOR_STUDENT_PAUSED: 'studentPaused'
};

/** The server's stable code picks the sentence; a reason can sharpen it. */
export const homeworkErrorKey = (error = {}) => {
  const code = String(error?.code || '');
  if (code === 'HOMEWORK_BAD_IMAGE' && error?.reason === 'exif') return 'homework.errors.useCrop';
  const key = ERROR_KEYS[code];
  return key ? `homework.errors.${key}` : 'homework.errors.generic';
};

export const allowedModesOf = (data) => (Array.isArray(data?.allowedModes) ? data.allowedModes : ['guide']);

export const modeOptionsOf = (data) => {
  const allowed = allowedModesOf(data);
  return {
    guide: true,
    explain: allowed.includes('explain'),
    blockedUntil: data?.explainBlockedUntil || null,
    reason: data?.explainReason || null
  };
};

/** The one line that says why "Show me the steps" is not available right now. */
export const explainOffCopy = (modes = {}) => {
  // Keep the server's gate order: school, then parent, then a class pause.
  if (modes.reason === 'class' || (!modes.reason && modes.blockedUntil)) {
    return { key: 'homework.mode.whyClass', dated: true };
  }
  if (modes.reason === 'school') return { key: 'homework.mode.whySchool' };
  if (modes.reason === 'parent') return { key: 'homework.mode.whyParent' };
  return { key: 'homework.mode.explainLocked' };
};

export const formatBlockDate = (value, language) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short' }).format(date);
};

export const formatSourceDate = (value, language) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
};

/** The attached source, once it has been read, is shown as one small chip. */
export const sourceChipOf = (state) => {
  if (!['problems', 'chat'].includes(state?.step)) return null;
  const session = state?.data?.session;
  if (!session) return null;
  if (session.source?.kind === 'lesson') {
    return { kind: 'lesson', title: session.source.title || '' };
  }
  return { problemCount: (session.problems || []).length };
};

export const messagesForProblem = (session, problemIndex) => (
  (session?.messages || []).filter((message) => Number(message.problemIndex) === Number(problemIndex))
);

const firstMode = (data) => (allowedModesOf(data).includes('guide') ? 'guide' : allowedModesOf(data)[0] || 'guide');

const replaceProblem = (data, nextProblem) => {
  if (!data?.session || !nextProblem) return data;
  const problems = (data.session.problems || []).map((problem) => (
    Number(problem.index) === Number(nextProblem.index) ? { ...problem, ...nextProblem } : problem
  ));
  return { ...data, session: { ...data.session, problems } };
};

export const homeworkReducer = (state, action) => {
  switch (action.type) {
    case 'PICK_IMAGE':
      return { ...initialHomeworkState, step: 'crop', file: action.file };
    case 'PICK_LESSON':
      return { ...initialHomeworkState, step: 'lesson', lesson: action.lesson || null };
    case 'CROP_BACK':
      return { ...initialHomeworkState, step: 'start' };
    case 'START_READING':
      return { ...state, step: 'reading', error: null };
    case 'CANCEL_READING':
      return { ...state, step: 'crop', error: null };
    case 'READ_OK':
      return {
        ...state,
        step: 'problems',
        data: action.data,
        problemIndex: null,
        mode: firstMode(action.data),
        messages: [],
        error: null
      };
    case 'READ_FAILED':
      return { ...initialHomeworkState, step: 'start', error: action.error || {} };
    case 'LESSON_READY':
      return {
        ...state,
        step: 'chat',
        data: action.data,
        problemIndex: 0,
        mode: firstMode(action.data),
        messages: messagesForProblem(action.data?.session, 0),
        error: null
      };
    case 'LESSON_FAILED':
      return { ...initialHomeworkState, step: 'start', error: action.error || {} };
    case 'OPEN_PROBLEM':
      return {
        ...state,
        step: 'chat',
        problemIndex: action.problemIndex,
        messages: messagesForProblem(state.data?.session, action.problemIndex),
        error: null
      };
    case 'BACK_TO_PROBLEMS':
      return { ...state, step: 'problems', problemIndex: null, messages: [], error: null };
    case 'SET_MODE':
      return { ...state, mode: action.mode, error: null };
    case 'ADD_MESSAGE':
      return { ...state, messages: [...state.messages, action.message], error: null };
    case 'DROP_LAST_STUDENT':
      return {
        ...state,
        messages: state.messages.filter((message, index) => !(
          index === state.messages.length - 1 && message.role === 'student'
        ))
      };
    case 'TURN_OK': {
      const { turn } = action;
      return {
        ...state,
        messages: [
          ...state.messages,
          {
            id: `answer-${turn.requestId}`,
            role: 'tutor',
            problemIndex: turn.problemIndex,
            mode: state.mode,
            text: turn.reply,
            stage: turn.stage || null,
            verdict: turn.verdict || null,
            safetyFlag: turn.safety ? 'safeguarding' : null
          }
        ],
        data: {
          ...state.data,
          session: {
            ...state.data.session,
            status: turn.sessionClosed ? 'closed' : state.data.session.status
          },
          balance: turn.balance || state.data?.balance,
          allowedModes: turn.allowedModes || state.data?.allowedModes,
          explainBlockedUntil: turn.explainBlockedUntil === undefined
            ? state.data?.explainBlockedUntil
            : turn.explainBlockedUntil,
          explainReason: turn.explainReason === undefined
            ? state.data?.explainReason
            : turn.explainReason
        },
        error: null
      };
    }
    case 'TURN_PROBLEM_STATUS':
      return { ...state, data: replaceProblem(state.data, action.problem) };
    case 'TURN_FAILED':
      return {
        ...state,
        messages: state.messages.filter((message, index) => !(
          index === state.messages.length - 1 && message.role === 'student'
        )),
        error: action.error || {}
      };
    case 'SET_ERROR':
      return { ...state, error: action.error || {} };
    case 'CLEAR_ERROR':
      return { ...state, error: null };
    case 'SET_BALANCE':
      return { ...state, data: state.data ? { ...state.data, balance: action.balance } : state.data };
    default:
      return state;
  }
};

/** The problem list doubles as the progress view after each turn. */
export const problemStatusCounts = (session) => {
  const problems = session?.problems || [];
  return {
    open: problems.filter((problem) => problem.status === 'open').length,
    solved: problems.filter((problem) => problem.status === 'solved').length,
    explained: problems.filter((problem) => problem.status === 'explained').length,
    total: problems.length
  };
};