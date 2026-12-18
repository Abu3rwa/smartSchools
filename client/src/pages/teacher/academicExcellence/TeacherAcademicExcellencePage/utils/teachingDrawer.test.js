import test from 'node:test';
import assert from 'node:assert/strict';
import {
  numberRuns,
  DEFAULT_BANDS,
  actionSetFor,
  bandSegments,
  bandsOf,
  buildEvidenceRows,
  chartLayout,
  groupEvidenceRows,
  heroStateOf,
  percentToScale4,
  promptGroupFor,
  rowHasDetail,
  trendSeries
} from './teachingDrawer.js';

test('percent maps to the 0-4 score on the real band cut-offs', () => {
  assert.equal(percentToScale4(0), 0);
  assert.equal(percentToScale4(30), 1.2);
  assert.equal(percentToScale4(50), 2);
  assert.equal(percentToScale4(60), 2.4);
  assert.equal(percentToScale4(75), 3);
  assert.equal(percentToScale4(80), 3.33);
  assert.equal(percentToScale4(90), 4);
  assert.equal(percentToScale4(120), 4);
  assert.equal(percentToScale4(-5), 0);
  // A school with its own cut-offs moves the scale with them.
  assert.equal(percentToScale4(60, { notYetPercent: 60, meetsPercent: 80, exceedsPercent: 95 }), 2);
});

test('bands fall back to 50/75/90 when missing or out of order', () => {
  assert.deepEqual(bandsOf(null), DEFAULT_BANDS);
  assert.deepEqual(bandsOf({ bands: { notYetPercent: 80, meetsPercent: 70, exceedsPercent: 90 } }), DEFAULT_BANDS);
  assert.deepEqual(
    bandsOf({ bands: { notYetPercent: 60, meetsPercent: 80, exceedsPercent: 95 } }),
    { notYetPercent: 60, meetsPercent: 80, exceedsPercent: 95 }
  );
  assert.deepEqual(bandSegments().map((segment) => segment.width), [50, 25, 15, 10]);
});

test('hero state and action set follow the new scoring view', () => {
  assert.equal(heroStateOf(null), 'none');
  assert.equal(heroStateOf({ state: 'not_counted' }), 'none');
  assert.equal(heroStateOf({ state: 'early_read', leaning: 'approaching' }), 'early');
  assert.equal(heroStateOf({ state: 'scored', status: 'meets', stale: true }), 'meets');
  assert.equal(actionSetFor('not_yet'), 'support');
  assert.equal(actionSetFor('approaching'), 'group');
  assert.equal(actionSetFor('meets'), 'practice');
  assert.equal(actionSetFor('exceeds'), 'practice');
  assert.equal(actionSetFor('early'), 'early');
  assert.equal(actionSetFor('none'), 'empty');
});

test('the prompt group is the student\'s own group, else the first group with students', () => {
  const both = { notYetStudentIds: ['a'], approachingStudentIds: ['b'] };
  assert.equal(promptGroupFor('not_yet', both), 'not_yet');
  assert.equal(promptGroupFor('approaching', both), 'approaching');
  assert.equal(promptGroupFor('meets', both), 'not_yet');
  assert.equal(promptGroupFor('exceeds', { approachingStudentIds: ['b'] }), 'approaching');
  assert.equal(promptGroupFor('meets', {}), null);
  // A student whose own group is empty on the summary gets no menu.
  assert.equal(promptGroupFor('approaching', { notYetStudentIds: ['a'] }), null);
});

const history = [
  {
    id: 'google_form:f1:2026-12-10T09:00:00.000Z',
    date: '2026-12-10T09:00:00.000Z',
    sourceType: 'google_form',
    sourceId: 'f1',
    sourceTitle: 'Theme exit quiz',
    percent: 78,
    missedQuestions: [{ questionKey: 'q2' }],
    correctQuestions: [{ questionKey: 'q1' }]
  },
  {
    id: 'google_form:f1:2026-12-10T08:00:00.000Z',
    date: '2026-12-10T08:00:00.000Z',
    sourceType: 'google_form',
    sourceId: 'f1',
    sourceTitle: 'Theme exit quiz',
    percent: 80,
    missedQuestions: [],
    correctQuestions: [{ questionKey: 'q3' }]
  },
  {
    id: 'in_app_quiz:a1:2026-11-20T09:00:00.000Z',
    date: '2026-11-20T09:00:00.000Z',
    sourceType: 'in_app_quiz',
    sourceId: 'a1',
    sourceTitle: 'Story details',
    percent: 40,
    missedQuestions: [],
    correctQuestions: []
  },
  {
    id: 'set_aside:s1',
    date: '2026-11-25T09:00:00.000Z',
    sourceType: 'google_form',
    sourceId: 'f9',
    sourceTitle: 'Absent quiz',
    percent: 10,
    setAside: { id: 's1', reason: 'Absent', byName: 'Ms Reem', at: '2026-12-01T00:00:00.000Z' }
  }
];

const evidence = [
  {
    sourceType: 'google_form',
    sourceTitle: 'Theme exit quiz',
    date: '2026-12-10T09:00:00.000Z',
    correct: 7,
    possible: 9,
    percent: 77.78,
    counted: true,
    reason: null
  },
  {
    sourceType: 'in_app_quiz',
    sourceTitle: 'Story details',
    date: '2026-11-20T09:00:00.000Z',
    correct: 2,
    possible: 5,
    percent: 40,
    counted: false,
    reason: 'beyond_sources'
  }
];

test('evidence joins the scoring list to the history and keeps set-aside work for Undo', () => {
  const rows = buildEvidenceRows(evidence, history);
  assert.deepEqual(rows.map((row) => row.sourceTitle), ['Theme exit quiz', 'Absent quiz', 'Story details']);
  const [quiz, aside, story] = rows;
  assert.equal(quiz.counted, true);
  assert.equal(quiz.correct, 7);
  assert.equal(quiz.possible, 9);
  assert.deepEqual(quiz.missedQuestions.map((q) => q.questionKey), ['q2']);
  assert.deepEqual(quiz.correctQuestions.map((q) => q.questionKey), ['q1', 'q3']);
  assert.equal(quiz.entry.sourceId, 'f1');
  assert.equal(aside.counted, false);
  assert.equal(aside.reason, 'set_aside');
  assert.equal(aside.setAside.id, 's1');
  assert.equal(story.reason, 'beyond_sources');
  assert.equal(rowHasDetail(story), false);
  assert.equal(rowHasDetail(aside), true);
  assert.equal(rowHasDetail(quiz), true);

  const grouped = groupEvidenceRows(rows);
  assert.equal(grouped.counted.length, 1);
  assert.equal(grouped.notCounted.length, 2);
});

test('a set-aside answer the scoring still lists shows once, with its Undo record', () => {
  const listed = [...evidence, {
    sourceType: 'google_form',
    sourceTitle: 'Absent quiz',
    date: '2026-11-25T09:00:00.000Z',
    correct: 1,
    possible: 10,
    percent: 10,
    counted: false,
    reason: 'set_aside'
  }];
  const rows = buildEvidenceRows(listed, history);
  const asides = rows.filter((row) => row.reason === 'set_aside');
  assert.equal(asides.length, 1);
  assert.equal(asides[0].setAside.id, 's1');
  assert.equal(asides[0].correct, 1);
  assert.equal(asides[0].possible, 10);
  assert.equal(rows.length, 3);
});

test('old work marks only counted rows; history the scoring did not list is not counted', () => {
  const rows = buildEvidenceRows(evidence.slice(0, 1), history, { stale: true });
  const story = rows.find((row) => row.sourceTitle === 'Story details');
  assert.equal(story.counted, false);
  assert.equal(story.reason, null);
  assert.equal(story.stale, false);
  assert.equal(story.percent, 40);
  assert.equal(rows.find((row) => row.counted).stale, true);
});

test('the trend is oldest first, one point per assessment, on the 0-4 scale', () => {
  const rows = buildEvidenceRows(evidence, history);
  const points = trendSeries(rows, { state: 'meets' });
  assert.deepEqual(points.map((point) => point.kind), ['not_counted', 'not_counted', 'counted']);
  assert.deepEqual(points.map((point) => point.score), [1.6, 0.4, 3.18]);
  assert.deepEqual(trendSeries(rows, { state: 'early' }).map((point) => point.kind).at(-1), 'early');
  assert.deepEqual(trendSeries(rows, { state: 'meets', stale: true }).map((point) => point.kind).at(-1), 'stale');
  assert.deepEqual(trendSeries([], {}), []);
  // Rows without a date or a percent are not plotted.
  assert.deepEqual(trendSeries([{ key: 'x', date: null, percent: 50, counted: true }]), []);
});

test('the chart runs oldest to newest along the reading direction', () => {
  const ltr = chartLayout({ count: 3 });
  const rtl = chartLayout({ count: 3, rtl: true });
  assert.ok(ltr.xOf(0) < ltr.xOf(2));
  assert.ok(rtl.xOf(0) > rtl.xOf(2));
  assert.equal(ltr.yOf(4), ltr.padT);
  assert.equal(ltr.yOf(0), ltr.padT + ltr.plotH);
  assert.equal(chartLayout({ count: 1 }).xOf(0), ltr.left + ltr.plotW / 2);
});

test('number runs keep ranges and percents together for right-to-left text', () => {
  assert.deepEqual(numberRuns('يقترب 50–74%'), [{ text: 'يقترب ', number: false }, { text: '50–74%', number: true }]);
  assert.deepEqual(numberRuns('83% of points'), [{ text: '83%', number: true }, { text: ' of points', number: false }]);
  assert.deepEqual(numberRuns('2 sources · 15 questions').filter((part) => part.number).map((part) => part.text), ['2', '15']);
  assert.deepEqual(numberRuns(''), []);
});
