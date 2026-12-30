import assert from 'node:assert/strict';
import test from 'node:test';

import { classLevels } from './improvementModel.js';
import { RING_LEVELS, ringArcs, ringLevelsOf } from './levelRing.js';

const levelsOf = (beginning, developing, meets, exceeds) => ({ beginning, developing, meets, exceeds });

const entryWith = (levels) => ({
    report: { levels, scored: Object.values(levels).reduce((sum, count) => sum + count, 0) }
});

const names = (arcs) => arcs.map((arc) => arc.level);

const close = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9, message || `${actual} is not ${expected}`);

/** Every ring with several levels is full: its arcs and the gaps between them. */
const assertFull = (arcs) => {
    close(arcs.reduce((sum, arc) => sum + arc.length, 0) + arcs.length * 4, 360);
    arcs.slice(1).forEach((arc, index) => close(arc.start, arcs[index].start + arcs[index].length + 4));
};

test('a class with results: its levels go round in order, each by its share', () => {
    const { levels, scored, therePercent } = classLevels(entryWith(levelsOf(4, 22, 24, 2)));
    const arcs = ringArcs(levels);
    assert.deepEqual([scored, therePercent], [52, 50]);
    assert.deepEqual(names(arcs), ['beginning', 'developing', 'meets', 'exceeds']);
    assertFull(arcs);
    for (const arc of arcs) close(arc.length, (levels[arc.level] / scored) * (360 - 16));
});

test('a class with no results has an empty ring', () => {
    const { levels, scored, therePercent } = classLevels({ report: { levels: levelsOf(0, 0, 0, 0), scored: 0 } });
    assert.deepEqual([scored, therePercent], [0, 0]);
    assert.deepEqual(ringArcs(levels), []);
    assert.deepEqual(ringArcs(classLevels({}).levels), []);
});

test('a level with 0 students has no arc, and the others keep their order', () => {
    const arcs = ringArcs(levelsOf(5, 0, 10, 5));
    assert.deepEqual(names(arcs), ['beginning', 'meets', 'exceeds']);
    assertFull(arcs);
    close(arcs[1].length, arcs[0].length * 2);
});

test('when every student is on one level the ring closes without a gap', () => {
    assert.deepEqual(ringArcs(levelsOf(0, 0, 12, 0)), [{ level: 'meets', start: 0, length: 360 }]);
});

test('one result among very many can still be seen, and the ring stays full', () => {
    const arcs = ringArcs(levelsOf(1, 150, 300, 1));
    assert.deepEqual(names(arcs), RING_LEVELS);
    assertFull(arcs);
    assert.equal(arcs[0].length, 6);
    assert.equal(arcs[3].length, 6);
    close(arcs[2].length, arcs[1].length * 2);
});

test('a school with three levels has no Exceeds in the ring', () => {
    assert.deepEqual(ringLevelsOf({ levelCount: 3 }), ['beginning', 'developing', 'meets']);
    assert.deepEqual(ringLevelsOf({ levelCount: 4 }), RING_LEVELS);
    assert.deepEqual(ringLevelsOf({ levelCount: null }), RING_LEVELS);
});
