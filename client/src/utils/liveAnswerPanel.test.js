import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAnswerPanel,
  formatSeconds,
  readConsoleSettings,
  saveConsoleSettings,
  secondsLeft,
} from './liveAnswerPanel.js';

const roster = [
  { studentId: 's1', name: 'Omar', presence: 'in_lesson' },
  { studentId: 's2', name: 'Adam', presence: 'away' },
  { studentId: 's3', name: 'Lina', presence: 'disconnected' },
];

test('the answer panel puts names on options and lists who has not answered', () => {
  const panel = buildAnswerPanel({
    answered: 2,
    total: 3,
    correct: 1,
    wrong: 1,
    changed: 1,
    options: [
      { id: 'a', text: 'She has finish.', correct: false, count: 1, studentIds: ['s1'] },
      { id: 'b', text: 'They have visited.', correct: true, count: 1, studentIds: ['s2'] },
    ],
    students: [{ studentId: 's1', status: 'wrong', answer: 'She has finish.' }, { studentId: 's2', status: 'correct', answer: 'They have visited.' }],
    notAnswered: ['s3'],
  }, roster);
  assert.equal(panel.progress, 67);
  assert.deepEqual(panel.options.map((option) => [option.letter, option.percent, option.names]), [
    ['A', 50, ['Omar']],
    ['B', 50, ['Adam']],
  ]);
  assert.deepEqual(panel.notAnswered.map((row) => [row.name, row.label]), [['Lina', 'Offline']]);
  assert.deepEqual(panel.students.map((row) => row.name), ['Adam', 'Omar']);
  assert.equal(panel.showOptions, true);
});

test('no summary means no panel, and unknown students read as Student', () => {
  assert.equal(buildAnswerPanel(null, roster), null);
  const panel = buildAnswerPanel({ answered: 0, total: 1, options: [], students: [], notAnswered: ['x'] }, []);
  assert.equal(panel.notAnswered[0].name, 'Student');
  assert.equal(panel.notAnswered[0].label, 'Not joined');
  assert.equal(panel.showOptions, false);
});

test('question countdown helpers', () => {
  assert.equal(secondsLeft(null), null);
  assert.equal(secondsLeft(new Date(10_500).toISOString(), 1_000), 10);
  assert.equal(secondsLeft(new Date(500).toISOString(), 1_000), 0);
  assert.equal(formatSeconds(75), '1:15');
  assert.equal(formatSeconds(5), '0:05');
});

test('console settings default on and survive a round trip', () => {
  const store = new Map();
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  assert.deepEqual(readConsoleSettings(storage), { showNames: true, allowAnswerChange: true });
  saveConsoleSettings({ showNames: false, allowAnswerChange: true }, storage);
  assert.deepEqual(readConsoleSettings(storage), { showNames: false, allowAnswerChange: true });
  assert.deepEqual(readConsoleSettings({ getItem: () => '{bad json' }), { showNames: true, allowAnswerChange: true });
});

test("signal list turns ids into sorted names", async () => {
  const { buildSignalList } = await import("./liveAnswerPanel.js");
  const list = buildSignalList({ stuck: ["b", "a"], tooFast: [] }, [
    { studentId: "a", name: "Amal" },
    { studentId: "b", name: "Badr" },
  ]);
  assert.deepEqual(list.stuck, ["Amal", "Badr"]);
  assert.equal(list.any, true);
  assert.equal(buildSignalList(null, []).any, false);
});
