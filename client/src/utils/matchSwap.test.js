import assert from 'node:assert/strict';
import test from 'node:test';
import { movedRows, pickMatch, rowUsing } from './matchSwap.js';

const full = () => new Map([['run', 'runs'], ['enjoy', 'jumps'], ['jump', 'enjoys']]);

test('a used match swaps with the row that has it, with nothing doubled and nothing empty', () => {
  const before = full();
  const after = pickMatch(before, 'jump', 'jumps');
  assert.deepEqual([...after], [['run', 'runs'], ['enjoy', 'enjoys'], ['jump', 'jumps']]);
  assert.equal(new Set(after.values()).size, 3);
  assert.deepEqual(movedRows(before, after, 'jump'), [{ row: 'enjoy', choice: 'enjoys' }]);
  assert.deepEqual([...before], [...full()], 'the old answer is left alone');
});

test('an empty row takes a used match and the old row becomes empty', () => {
  const before = new Map([['enjoy', 'jumps']]);
  const after = pickMatch(before, 'jump', 'jumps');
  assert.deepEqual([...after], [['jump', 'jumps']]);
  assert.deepEqual(movedRows(before, after, 'jump'), [{ row: 'enjoy', choice: '' }]);
});

test('a free match, the same match again and "Choose..." touch only their own row', () => {
  const before = new Map([['enjoy', 'jumps'], ['jump', 'enjoys']]);
  for (const choice of ['runs', 'jumps', '']) {
    const after = pickMatch(before, 'enjoy', choice);
    assert.equal(after.get('enjoy') ?? '', choice);
    assert.deepEqual(movedRows(before, after, 'enjoy'), []);
  }
});

test('a match that fits several rows is shared, never swapped', () => {
  const before = new Map([['cat', 'mammal'], ['frog', 'amphibian']]);
  const after = pickMatch(before, 'frog', 'mammal', { canRepeat: true });
  assert.deepEqual([...after], [['cat', 'mammal'], ['frog', 'mammal']]);
});

test('an old answer with a doubled match comes out with every match used once', () => {
  const after = pickMatch(new Map([['a', 'x'], ['b', 'x'], ['c', 'y']]), 'c', 'x');
  assert.deepEqual([...after], [['a', 'y'], ['c', 'x']]);
});

test('number ids and the text a select gives back are the same match', () => {
  const before = new Map([[0, '2'], [1, '0']]);
  assert.equal(rowUsing(before, 0, 0), 1);
  assert.equal(rowUsing(before, 2, 0), undefined);
  assert.deepEqual([...pickMatch(before, 0, '0')], [[0, '0'], [1, '2']]);
});

test('any run of picks never doubles a match', () => {
  const rows = ['a', 'b', 'c', 'd'];
  const choices = ['1', '2', '3', '4', ''];
  let state = new Map();
  let seed = 7;
  const next = (size) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % size; };
  for (let step = 0; step < 2000; step += 1) {
    const row = rows[next(4)];
    const choice = choices[next(5)];
    const after = pickMatch(state, row, choice);
    assert.equal(after.get(row) ?? '', choice);
    assert.equal(new Set(after.values()).size, after.size);
    if (state.size === 4 && choice) assert.equal(after.size, 4);
    state = after;
  }
});
