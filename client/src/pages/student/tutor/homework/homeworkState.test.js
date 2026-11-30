import assert from 'node:assert/strict';
import test from 'node:test';
import {
  initialHomeworkState,
  homeworkReducer,
  homeworkErrorKey,
  allowedModesOf,
  modeOptionsOf,
  explainOffCopy,
  sourceChipOf,
  formatSourceDate,
  messagesForProblem,
  problemStatusCounts
} from './homeworkState.js';

const session = (overrides = {}) => ({
  id: 'session-1',
  status: 'open',
  problems: [
    { index: 0, label: '1', text: 'What is 2 + 2?', status: 'open' },
    { index: 1, label: '2', text: 'What is 3 + 5?', status: 'open' }
  ],
  messages: [],
  ...overrides
});

const readData = (overrides = {}) => ({
  session: session(),
  allowedModes: ['guide'],
  explainBlockedUntil: null,
  readCost: 2,
  balance: { credits: 8 },
  ...overrides
});

test('the helper starts on the photo step', () => {
  assert.equal(initialHomeworkState.step, 'start');
  assert.equal(initialHomeworkState.file, null);
});

test('picking a photo moves to the mandatory crop step', () => {
  const file = { name: 'page.jpg' };
  const next = homeworkReducer(initialHomeworkState, { type: 'PICK_IMAGE', file });
  assert.equal(next.step, 'crop');
  assert.equal(next.file, file);
});

test('going back from the crop clears the chosen photo', () => {
  const cropped = homeworkReducer(initialHomeworkState, { type: 'PICK_IMAGE', file: { name: 'a.jpg' } });
  const next = homeworkReducer(cropped, { type: 'CROP_BACK' });
  assert.equal(next.step, 'start');
  assert.equal(next.file, null);
});

test('reading can be cancelled back to the crop', () => {
  const reading = homeworkReducer(initialHomeworkState, { type: 'START_READING' });
  assert.equal(reading.step, 'reading');
  const next = homeworkReducer(reading, { type: 'CANCEL_READING' });
  assert.equal(next.step, 'crop');
});

test('a read page opens the problem list and picks guide when allowed', () => {
  const next = homeworkReducer(initialHomeworkState, { type: 'READ_OK', data: readData() });
  assert.equal(next.step, 'problems');
  assert.equal(next.mode, 'guide');
  assert.equal(next.problemIndex, null);
  assert.deepEqual(next.messages, []);
});

test('the first allowed mode wins when guide is not offered', () => {
  const next = homeworkReducer(initialHomeworkState, {
    type: 'READ_OK',
    data: readData({ allowedModes: ['explain'] })
  });
  assert.equal(next.mode, 'explain');
});

test('a failed read returns to the start with the error', () => {
  const next = homeworkReducer(initialHomeworkState, {
    type: 'READ_FAILED',
    error: { key: 'homework.errors.unreadable' }
  });
  assert.equal(next.step, 'start');
  assert.deepEqual(next.error, { key: 'homework.errors.unreadable' });
});

test('opening a problem shows only that problem’s messages', () => {
  const data = readData({
    session: session({
      messages: [
        { role: 'student', problemIndex: 0, text: 'two plus two' },
        { role: 'tutor', problemIndex: 1, text: 'try counting on' }
      ]
    })
  });
  const onProblems = homeworkReducer(initialHomeworkState, { type: 'READ_OK', data });
  const next = homeworkReducer(onProblems, { type: 'OPEN_PROBLEM', problemIndex: 0 });
  assert.equal(next.step, 'chat');
  assert.equal(next.problemIndex, 0);
  assert.equal(next.messages.length, 1);
  assert.equal(next.messages[0].text, 'two plus two');
});

test('a tutor turn is appended and moves the session forward', () => {
  const chat = { ...initialHomeworkState, step: 'chat', problemIndex: 0, mode: 'guide', data: readData() };
  const next = homeworkReducer(chat, {
    type: 'TURN_OK',
    turn: {
      requestId: 'r1',
      problemIndex: 0,
      reply: 'Try drawing four dots.',
      stage: 'hint',
      balance: { credits: 7 },
      allowedModes: ['guide'],
      sessionClosed: false
    }
  });
  assert.equal(next.messages.length, 1);
  assert.equal(next.messages[0].stage, 'hint');
  assert.equal(next.messages[0].safetyFlag, null);
  assert.equal(next.data.balance.credits, 7);
  assert.equal(next.data.session.status, 'open');
});

test('a safeguarding turn is marked so the page can show its own wording', () => {
  const chat = { ...initialHomeworkState, step: 'chat', problemIndex: 0, mode: 'guide', data: readData() };
  const next = homeworkReducer(chat, {
    type: 'TURN_OK',
    turn: { requestId: 'r2', problemIndex: 0, reply: 'Ask a grown-up.', safety: true }
  });
  assert.equal(next.messages[0].safetyFlag, 'safeguarding');
});

test('a closing turn closes the session without losing the balance', () => {
  const chat = { ...initialHomeworkState, step: 'chat', problemIndex: 0, mode: 'guide', data: readData() };
  const next = homeworkReducer(chat, {
    type: 'TURN_OK',
    turn: { requestId: 'r3', problemIndex: 0, reply: 'Done.', sessionClosed: true, balance: { credits: 3 } }
  });
  assert.equal(next.data.session.status, 'closed');
  assert.equal(next.data.balance.credits, 3);
});

test('an undefined explain block leaves the current one alone', () => {
  const chat = {
    ...initialHomeworkState,
    step: 'chat',
    problemIndex: 0,
    data: readData({ explainBlockedUntil: '2026-12-01T00:00:00.000Z' })
  };
  const next = homeworkReducer(chat, {
    type: 'TURN_OK',
    turn: { requestId: 'r4', problemIndex: 0, reply: 'Hint.' }
  });
  assert.equal(next.data.explainBlockedUntil, '2026-12-01T00:00:00.000Z');
});

test('a failed turn removes the student’s optimistic message', () => {
  const chat = {
    ...initialHomeworkState,
    step: 'chat',
    problemIndex: 0,
    messages: [{ id: 'old', role: 'tutor', text: 'First hint' }, { id: 'new', role: 'student', text: 'my try' }]
  };
  const next = homeworkReducer(chat, { type: 'TURN_FAILED', error: { key: 'homework.errors.aiFailed' } });
  assert.deepEqual(next.messages.map((message) => message.id), ['old']);
  assert.equal(next.error.key, 'homework.errors.aiFailed');
});

test('a problem status change replaces only that problem', () => {
  const onProblems = homeworkReducer(initialHomeworkState, { type: 'READ_OK', data: readData() });
  const next = homeworkReducer(onProblems, {
    type: 'TURN_PROBLEM_STATUS',
    problem: { index: 1, status: 'solved' }
  });
  assert.equal(next.data.session.problems[0].status, 'open');
  assert.equal(next.data.session.problems[1].status, 'solved');
});

test('going back to the problems empties the thread', () => {
  const chat = {
    ...initialHomeworkState,
    step: 'chat',
    problemIndex: 0,
    messages: [{ id: 'a', role: 'tutor', text: 'Hi' }],
    data: readData()
  };
  const next = homeworkReducer(chat, { type: 'BACK_TO_PROBLEMS' });
  assert.equal(next.step, 'problems');
  assert.equal(next.problemIndex, null);
  assert.deepEqual(next.messages, []);
});

test('the server’s code picks the sentence and a known reason sharpens it', () => {
  assert.equal(homeworkErrorKey({ code: 'HOMEWORK_BAD_IMAGE', reason: 'exif' }), 'homework.errors.useCrop');
  assert.equal(homeworkErrorKey({ code: 'HOMEWORK_DAILY_LIMIT' }), 'homework.errors.dailyLimit');
  assert.equal(homeworkErrorKey({ code: 'TUTOR_SCHOOL_OFF' }), 'homework.errors.off');
  assert.equal(homeworkErrorKey({ code: 'HOMEWORK_EXPLAIN_BLOCKED' }), 'homework.errors.explainBlocked');
  assert.equal(homeworkErrorKey({ code: 'SOMETHING_NEW' }), 'homework.errors.generic');
  assert.equal(homeworkErrorKey({}), 'homework.errors.generic');
});

test('allowed modes default to guide and are read defensively', () => {
  assert.deepEqual(allowedModesOf(null), ['guide']);
  assert.deepEqual(allowedModesOf({ allowedModes: 'explain' }), ['guide']);
  assert.deepEqual(allowedModesOf({ allowedModes: ['explain'] }), ['explain']);
});

test('the mode picker offers straight answers only when the gate allows them', () => {
  assert.deepEqual(modeOptionsOf({ allowedModes: ['guide'] }), {
    guide: true,
    explain: false,
    blockedUntil: null,
    reason: null
  });
  assert.deepEqual(modeOptionsOf({
    allowedModes: ['guide', 'explain'],
    explainBlockedUntil: '2026-12-12T00:00:00.000Z'
  }), {
    guide: true,
    explain: true,
    blockedUntil: '2026-12-12T00:00:00.000Z',
    reason: null
  });
});

test('the locked line names the real gate, not the class by default', () => {
  assert.deepEqual(explainOffCopy({ reason: 'parent' }), { key: 'homework.mode.whyParent' });
  assert.deepEqual(explainOffCopy({ reason: 'school' }), { key: 'homework.mode.whySchool' });
  assert.deepEqual(
    explainOffCopy({ reason: 'class', blockedUntil: '2026-12-12T00:00:00.000Z' }),
    { key: 'homework.mode.whyClass', dated: true }
  );
  assert.deepEqual(
    explainOffCopy({ reason: 'parent', blockedUntil: '2026-12-12T00:00:00.000Z' }),
    { key: 'homework.mode.whyParent' }
  );
  assert.deepEqual(
    explainOffCopy({ blockedUntil: '2026-12-12T00:00:00.000Z' }),
    { key: 'homework.mode.whyClass', dated: true }
  );
  assert.deepEqual(explainOffCopy({}), { key: 'homework.mode.explainLocked' });
});

test('the source chip appears only after a photo has been read', () => {
  assert.equal(sourceChipOf(initialHomeworkState), null);
  const cropping = homeworkReducer(initialHomeworkState, { type: 'PICK_IMAGE', file: { name: 'a.jpg' } });
  assert.equal(sourceChipOf(cropping), null);
  const read = homeworkReducer(initialHomeworkState, { type: 'READ_OK', data: readData() });
  assert.deepEqual(sourceChipOf(read), { problemCount: 2 });
  assert.deepEqual(sourceChipOf({ ...read, step: 'chat', problemIndex: 0 }), { problemCount: 2 });
});

test('the photo path runs crop, reading, then the attached source', () => {
  const file = { name: 'page.jpg' };
  const cropped = homeworkReducer(initialHomeworkState, { type: 'PICK_IMAGE', file });
  const reading = homeworkReducer(cropped, { type: 'START_READING' });
  const read = homeworkReducer(reading, { type: 'READ_OK', data: readData() });
  assert.equal(reading.step, 'reading');
  assert.equal(read.step, 'problems');
  assert.deepEqual(sourceChipOf(read), { problemCount: 2 });
});

const lesson = { id: 'live-1', title: 'The Water Cycle' };
const lessonData = (overrides = {}) => readData({
  session: session({
    source: { kind: 'lesson', title: 'The Water Cycle', subjectName: 'Science' },
    problems: [{ index: 0, label: '', text: 'The Water Cycle', status: 'open' }],
    messages: [],
    ...overrides
  })
});

test('picking a lesson opens its own start step, not the crop', () => {
  const next = homeworkReducer(initialHomeworkState, { type: 'PICK_LESSON', lesson });
  assert.equal(next.step, 'lesson');
  assert.equal(next.lesson, lesson);
  assert.equal(next.file, null);
});

test('a ready lesson review lands in the chat with its one problem open', () => {
  const picked = homeworkReducer(initialHomeworkState, { type: 'PICK_LESSON', lesson });
  const next = homeworkReducer(picked, { type: 'LESSON_READY', data: lessonData() });
  assert.equal(next.step, 'chat');
  assert.equal(next.problemIndex, 0);
  assert.equal(next.mode, 'guide');
  assert.deepEqual(next.messages, []);
  assert.deepEqual(sourceChipOf(next), { kind: 'lesson', title: 'The Water Cycle' });
});

test('reopening a lesson review keeps the words already on its board', () => {
  const picked = homeworkReducer(initialHomeworkState, { type: 'PICK_LESSON', lesson });
  const next = homeworkReducer(picked, {
    type: 'LESSON_READY',
    data: lessonData({
      messages: [
        { id: 'm1', role: 'student', problemIndex: 0, text: 'what is evaporation?' },
        { id: 'm2', role: 'tutor', problemIndex: 0, text: 'Water rising as vapour.', stage: 'hint' }
      ]
    })
  });
  assert.equal(next.messages.length, 2);
  assert.equal(next.messages[1].stage, 'hint');
});

test('a lesson that cannot open returns to the start with its own sentence', () => {
  const picked = homeworkReducer(initialHomeworkState, { type: 'PICK_LESSON', lesson });
  const next = homeworkReducer(picked, {
    type: 'LESSON_FAILED',
    error: { key: homeworkErrorKey({ code: 'HOMEWORK_LESSON_NOT_FOUND' }) }
  });
  assert.equal(next.step, 'start');
  assert.equal(next.lesson, null);
  assert.equal(next.error.key, 'homework.errors.lessonNotFound');
});

test('a photo chip is unchanged by the lesson source', () => {
  const read = homeworkReducer(initialHomeworkState, { type: 'READ_OK', data: readData() });
  assert.deepEqual(sourceChipOf(read), { problemCount: 2 });
  assert.equal(homeworkErrorKey({ code: 'HOMEWORK_LESSON_NOT_FOUND' }), 'homework.errors.lessonNotFound');
});

test('a lesson date reads with its year and never invents one', () => {
  assert.equal(formatSourceDate('', 'en'), '');
  assert.equal(formatSourceDate('not a date', 'en'), '');
  assert.equal(formatSourceDate('2026-11-20T09:00:00.000Z', 'en').includes('2026'), true);
});

test('problem filtering matches indexes as numbers', () => {
  const rows = messagesForProblem({
    messages: [{ problemIndex: '1', text: 'a' }, { problemIndex: 0, text: 'b' }]
  }, 1);
  assert.deepEqual(rows.map((row) => row.text), ['a']);
});

test('the progress counts separate solved from explained', () => {
  const counts = problemStatusCounts({
    problems: [{ status: 'open' }, { status: 'solved' }, { status: 'explained' }, { status: 'solved' }]
  });
  assert.deepEqual(counts, { open: 1, solved: 2, explained: 1, total: 4 });
});