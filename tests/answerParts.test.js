import test from 'node:test';
import assert from 'node:assert/strict';
import { describeAnswerParts } from '../services/assessment/answerFormat.js';
import { gradeFillInBlank, gradeMatching, gradeMultipleSelect, gradeOrdering } from '../services/assessment/objectiveGrading.js';

test('every blank has its own mark, by the same rules as the grading', () => {
  const blanks = [{ id: 'b1', accepts: ['tries', 'does try'] }, { id: 'b2', accepts: ['are cheering'] }, { id: 'b3', accepts: ['now'] }];
  const studentAnswer = [{ id: 'b1', text: 'is trying' }, { id: 'b2', text: 'Are cheering.' }];
  assert.deepEqual(describeAnswerParts(gradeFillInBlank({ studentAnswer, blanks })), [
    { name: 'b1', given: 'is trying', answer: 'tries', right: false },
    { name: 'b2', given: 'Are cheering.', answer: 'are cheering', right: true },
    { name: 'b3', given: '', answer: 'now', right: false }
  ]);
});

test('matching and ordering have a part for each pair and place', () => {
  const matchingPairs = [{ left: 'enjoy', right: 'enjoys' }, { left: 'jump', right: 'jumps' }];
  assert.deepEqual(describeAnswerParts(gradeMatching({ matchingPairs, studentAnswer: [{ left: 'enjoy', right: 'enjoys' }] })), [
    { name: 'enjoy', given: 'enjoys', answer: 'enjoys', right: true },
    { name: 'jump', given: '', answer: 'jumps', right: false }
  ]);
  const orderingItems = [{ id: 'x', text: 'Wake' }, { id: 'y', text: 'Eat' }, { id: 'z', text: 'Go' }];
  assert.deepEqual(describeAnswerParts(gradeOrdering({ orderingItems, studentAnswer: ['y', 'x', 'z'] })), [
    { name: '1', given: 'Eat', answer: 'Wake', right: false },
    { name: '2', given: 'Wake', answer: 'Eat', right: false },
    { name: '3', given: 'Go', answer: 'Go', right: true }
  ]);
});

test('other answers, and answers for the teacher, have no parts', () => {
  assert.deepEqual(describeAnswerParts(gradeMultipleSelect({ studentAnswer: 'A', correctAnswer: 'A|C' })), []);
  assert.deepEqual(describeAnswerParts(gradeFillInBlank({ studentAnswer: '', blanks: [{ id: 'b1', accepts: ['x'] }] })), []);
  assert.deepEqual(describeAnswerParts(null), []);
});
